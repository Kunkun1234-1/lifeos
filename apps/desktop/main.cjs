const { createEnergy, connectionCode } = require('./energy.cjs');
const { app, safeStorage, dialog, BrowserWindow, ipcMain, Menu, Tray, nativeImage, screen, shell, powerMonitor } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createDesktopAI } = require('./ai-controller.cjs');
const { createAssistantBridge } = require('./assistant-bridge.cjs');
const { setPanelWorkspaces } = require('./panel-workspaces.cjs');
const {
  DEFAULT_WEB_URL,
  PROD_WEB_URL,
  cleanConfig,
  parseLink,
  cleanTimer,
  fitBounds,
  fitMainBounds,
  settingsBounds,
  bubbleBounds,
  cleanWebUrl,
  localDayKey,
  webCompanionToPetTimer,
  petTimerToWebCompanion,
  cleanTodaySummary,
} = require('./config.cjs');

app.setName('LifeOS');
// Override only for isolated automated tests; normal profiles use Electron's userData path.
if (process.env.LIFEOS_PET_TEST_DATA) app.setPath('userData', process.env.LIFEOS_PET_TEST_DATA);

const userDataDir = app.getPath('userData');
const statePath = path.join(userDataDir, 'companion-v1.json');

// Migrate legacy standalone "LifeOS Pet" data once if the unified profile is brand new.
if (!process.env.LIFEOS_PET_TEST_DATA && !fs.existsSync(statePath)) {
  const legacyDir = path.join(path.dirname(userDataDir), 'LifeOS Pet');
  try {
    fs.mkdirSync(userDataDir, { recursive: true });
    for (const file of ['companion-v1.json', 'deepseek-connection-v1.json']) {
      const src = path.join(legacyDir, file);
      const dst = path.join(userDataDir, file);
      if (fs.existsSync(src) && !fs.existsSync(dst)) fs.copyFileSync(src, dst);
    }
  } catch {
    /* Best-effort migration only. */
  }
}

let stored = {};
try { stored = JSON.parse(fs.readFileSync(statePath, 'utf8')); } catch { /* First launch or damaged state: use safe defaults. */ }

let config = cleanConfig(stored.config);
let timer = cleanTimer(stored.timer);
const defaultServerUrl = app.isPackaged ? PROD_WEB_URL : DEFAULT_WEB_URL;
let customWebUrl = cleanWebUrl(stored.customWebUrl);
let webUrl = cleanWebUrl(process.env.LIFEOS_WEB_URL) || customWebUrl || defaultServerUrl;
let companionMeta = {
  round: Number.isInteger(stored.companionMeta?.round) && stored.companionMeta.round >= 0 ? stored.companionMeta.round : 0,
  roundDay: typeof stored.companionMeta?.roundDay === 'string' ? stored.companionMeta.roundDay : localDayKey(),
  updatedAt: Number.isFinite(stored.companionMeta?.updatedAt) ? stored.companionMeta.updatedAt : 0,
  prevStatus: timer?.status || 'idle',
};
let todaySummary = { pendingCount: 0, topTasks: [] };

let mainWin, win, settingsWin, tray, ai, quitting = false, drag = null, saveHandle;
let petShouldShow = true;
const energy = createEnergy({ app, safeStorage, dialog, getTimer: () => timer, send: notice => {
  if (!win || win.isDestroyed() || !win.isVisible() || win.webContents.isLoadingMainFrame()) return false;
  win.webContents.send('pet:energy', notice);
  return true;
} });
let pendingOAuth = null;
let pendingLink = process.argv.find(arg => arg.startsWith('lifeos-pet:') || arg.startsWith('lifeos:'));

const settingsURL = pathToFileURL(path.join(__dirname, 'renderer/settings.html')).href;
const rendererURL = pathToFileURL(path.join(__dirname, 'renderer/index.html')).href;

function persist() {
  try {
    fs.mkdirSync(path.dirname(statePath), { recursive: true });
    const data = {
      version: 1,
      config,
      timer,
      customWebUrl,
      companionMeta,
      bounds: win && !win.isDestroyed() ? win.getBounds() : stored.bounds,
      mainBounds: mainWin && !mainWin.isDestroyed() ? mainWin.getNormalBounds() : stored.mainBounds,
    };
    fs.writeFileSync(statePath + '.tmp', JSON.stringify(data));
    fs.renameSync(statePath + '.tmp', statePath);
  } catch (error) {
    console.error('Could not save LifeOS desktop state:', error.message);
  }
}

function queueSave() {
  clearTimeout(saveHandle);
  saveHandle = setTimeout(persist, 250);
}

function trustedPet(event) {
  return win && !win.isDestroyed() && event.sender === win.webContents && event.senderFrame?.url === rendererURL;
}

function trusted(event) {
  return trustedPet(event) || (settingsWin && !settingsWin.isDestroyed() && event.sender === settingsWin.webContents && event.senderFrame?.url === settingsURL);
}

function trustedMain(event) {
  if (!mainWin || mainWin.isDestroyed() || event.sender !== mainWin.webContents) return false;
  try {
    const senderOrigin = new URL(event.senderFrame?.url || '').origin;
    const expectedOrigin = new URL(webUrl).origin;
    return senderOrigin === expectedOrigin;
  } catch {
    return false;
  }
}

function sendSettingsState() {
  if (settingsWin && !settingsWin.isDestroyed()) settingsWin.webContents.send('pet:state', { config, timer });
}

function sendCompanionActionToMain(action) {
  if (mainWin && !mainWin.isDestroyed()) {
    mainWin.webContents.send('app:companion-action', action);
  }
}

function placeSettings() {
  ai?.reposition();
  if (settingsWin && !settingsWin.isDestroyed() && win && !win.isDestroyed()) {
    settingsWin.setBounds(settingsBounds(win.getBounds(), currentArea()));
  }
}

function openSettings() {
  if (settingsWin && !settingsWin.isDestroyed()) {
    placeSettings();
    settingsWin.show();
    settingsWin.focus();
    return;
  }
  settingsWin = new BrowserWindow({
    ...settingsBounds(win.getBounds(), currentArea()),
    title: 'LifeOS 陪伴设置',
    type: process.platform === 'darwin' ? 'panel' : undefined,
    backgroundColor: '#fff5e6',
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: !app.isPackaged,
    },
  });
  if (process.platform === 'darwin') {
    settingsWin.setAlwaysOnTop(true, 'screen-saver', 2);
    setPanelWorkspaces(settingsWin, true);
  }
  settingsWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  settingsWin.webContents.on('will-navigate', event => event.preventDefault());
  settingsWin.once('ready-to-show', () => { settingsWin.show(); settingsWin.focus(); });
  settingsWin.on('closed', () => { settingsWin = null; });
  settingsWin.loadFile(path.join(__dirname, 'renderer/settings.html'));
}

function currentArea() {
  return screen.getDisplayMatching(win?.getBounds() || stored.bounds || screen.getPrimaryDisplay().workArea).workArea;
}

function currentMainArea() {
  return screen.getDisplayMatching(mainWin?.getBounds() || stored.mainBounds || screen.getPrimaryDisplay().workArea).workArea;
}

function ignoreMouse(value) {
  if (win && !win.isDestroyed()) win.setIgnoreMouseEvents(value && config.clickThrough && !drag, { forward: true });
}

function createPetWindow() {
  const previous = win;
  const bounds = fitBounds(previous?.getBounds() ?? stored.bounds, currentArea(), config.size);
  win = new BrowserWindow({
    ...bounds,
    title: 'LifeOS 桌宠',
    // Electron's macOS panels always join all Spaces. Use a plain floating
    // window when the user limits the pet to the current desktop.
    type: process.platform === 'darwin' && config.allWorkspaces ? 'panel' : undefined,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: config.alwaysOnTop,
    show: false,
    skipTaskbar: true,
    acceptFirstMouse: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      devTools: !app.isPackaged,
    },
  });
  if (previous) {
    clearTimeout(drag?.interval);
    drag = null;
    previous.destroy();
  }
  applyPetWindowFlags();
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.webContents.session.setPermissionRequestHandler((_, __, callback) => callback(false));
  win.on('close', event => { if (!quitting) { event.preventDefault(); hidePet(); } });
  win.on('move', queueSave);
  win.webContents.on('did-finish-load', () => {
    if (petShouldShow) showPet();
    if (pendingLink) {
      const link = pendingLink;
      pendingLink = null;
      handleLink(link);
    }
  });
  win.loadFile(path.join(__dirname, 'renderer/index.html'));
}

function applyPetWindowFlags() {
  if (!win || win.isDestroyed()) return;
  if (process.platform === 'darwin') {
    win.setAlwaysOnTop(config.alwaysOnTop, config.alwaysOnTop ? 'screen-saver' : 'normal', 1);
  } else {
    win.setAlwaysOnTop(config.alwaysOnTop, 'screen-saver');
  }
  setPanelWorkspaces(win, config.allWorkspaces);
}

function showPet() {
  petShouldShow = true;
  if (!win || win.isDestroyed()) return;
  applyPetWindowFlags();
  if (process.platform === 'darwin' && typeof win.showInactive === 'function') {
    win.showInactive();
  } else {
    win.show();
  }
  if (config.alwaysOnTop && typeof win.moveTop === 'function') win.moveTop();
  ignoreMouse(false);
  refreshMenus();
}

function hidePet() {
  petShouldShow = false;
  if (!win || win.isDestroyed()) return;
  win.hide();
  refreshMenus();
}

function togglePet() {
  if (!win || win.isDestroyed()) return false;
  if (win.isVisible()) {
    hidePet();
    return false;
  }
  showPet();
  return true;
}

function command(name) {
  if (name === 'settings') { openSettings(); return; }
  showPet();
  win.webContents.send('pet:command', name);
}

function resetPosition() {
  win.setBounds(fitBounds(null, screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea, config.size));
  persist();
  showPet();
  placeSettings();
}

function applyConfig(patch, notify = true) {
  const previous = config;
  const next = cleanConfig(patch, config);
  if (next.launchAtLogin !== previous.launchAtLogin) {
    if (!app.isPackaged && next.launchAtLogin) throw new Error('开机启动需要使用已打包的 LifeOS 应用。');
    app.setLoginItemSettings({ openAtLogin: next.launchAtLogin });
  }
  config = next;
  if (win && !win.isDestroyed()) {
    if (process.platform === 'darwin' && next.allWorkspaces !== previous.allWorkspaces) {
      createPetWindow();
    } else {
      applyPetWindowFlags();
      if (next.size !== previous.size) win.setBounds(fitBounds(win.getBounds(), currentArea(), config.size));
      if (notify) win.webContents.send('pet:config', config);
    }
    if (next.size !== previous.size) placeSettings();
    ignoreMouse(false);
  }
  persist();
  refreshMenus();
  sendSettingsState();
  return config;
}

function offlineDataURL(target, reason) {
  const esc = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>LifeOS · 等待本地服务</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f5f6ee;color:#13201a;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif}
.card{width:min(460px,88vw);padding:28px 30px;border-radius:16px;background:#fffffa;border:1px solid #dfe2cf;box-shadow:0 18px 40px -20px rgba(6,59,47,.25)}
h1{margin:0 0 10px;font-size:20px}p{margin:8px 0;font-size:14px;line-height:1.65;color:#5f6d66}
code{background:#eef0e4;color:#096149;padding:2px 6px;border-radius:6px;font-family:ui-monospace,monospace;font-size:12px}
.err{font-size:12px;color:#8a958f;margin-top:10px;word-break:break-all}
.btn{display:inline-flex;margin-top:16px;padding:9px 18px;border-radius:10px;text-decoration:none;font-size:14px;font-weight:600;background:#096149;color:#eef3dc}
.btn:hover{background:#249d6d}</style></head>
<body><div class="card"><h1>暂未连接到 LifeOS 服务</h1>
<p>当前地址：<code>${esc(target)}</code></p>
<p>请确认已在项目根目录启动服务（<code>npm run start</code> 或 <code>npm run dev</code>），或在菜单栏「LifeOS → 服务地址」切换线上站点。</p>
<p class="err">${esc(reason)}</p>
<a class="btn" href="${esc(target)}">重新连接</a></div></body></html>`;
  return 'data:text/html;charset=utf-8,' + encodeURIComponent(html);
}

function createMainWindow() {
  if (mainWin && !mainWin.isDestroyed()) return mainWin;
  const bounds = fitMainBounds(stored.mainBounds, currentMainArea());
  mainWin = new BrowserWindow({
    ...bounds,
    title: 'LifeOS',
    frame: true,
    titleBarStyle: 'default',
    backgroundColor: '#f5f6ee',
    minWidth: 420,
    minHeight: 560,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload-main.cjs'),
      // A temporary login for desktop integration tests never reads or
      // overwrites an existing browser session.
      ...(process.env.LIFEOS_TEMPORARY_WEB_SESSION === '1' ? { partition: 'lifeos-temporary' } : {}),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: !app.isPackaged || process.env.LIFEOS_DEVTOOLS === '1',
    },
  });

  if (process.platform === 'darwin') {
    const restoreWindowButtons = () => {
      if (!mainWin.isFullScreen()) mainWin.setWindowButtonVisibility(true);
    };
    mainWin.on('show', restoreWindowButtons);
    mainWin.on('leave-full-screen', restoreWindowButtons);
  }

  mainWin.once('ready-to-show', () => {
    if (!mainWin || mainWin.isDestroyed()) return;
    mainWin.show();
    mainWin.focus();
  });

  mainWin.on('close', event => {
    if (!quitting) {
      event.preventDefault();
      mainWin.hide();
    }
  });

  mainWin.on('move', queueSave);
  mainWin.on('resize', queueSave);

  mainWin.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('lifeos-pet:') || url.startsWith('lifeos:')) {
      handleLink(url);
      return { action: 'deny' };
    }
    try {
      const target = new URL(url);
      const current = new URL(webUrl);
      if (target.origin === current.origin) {
        mainWin.loadURL(url);
      } else if (['http:', 'https:'].includes(target.protocol)) {
        shell.openExternal(url);
      }
    } catch {
      /* Ignore malformed URLs. */
    }
    return { action: 'deny' };
  });

  mainWin.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith('lifeos-pet:') || url.startsWith('lifeos:')) {
      event.preventDefault();
      handleLink(url);
    }
  });

  mainWin.webContents.on('did-fail-load', (_, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return;
    if (!validatedURL || validatedURL.startsWith('data:')) return;
    mainWin.loadURL(offlineDataURL(webUrl, `${errorDescription} (${errorCode})`));
  });

  mainWin.webContents.setUserAgent(
    mainWin.webContents.getUserAgent().replace(/\s*Electron\/\S+/g, '').replace(/\s*LifeOS\/\S+/g, ''),
  );

  mainWin.loadURL(webUrl);
  return mainWin;
}

function openMainWindow(routePath) {
  const targetWin = createMainWindow();
  if (targetWin.isMinimized()) targetWin.restore();
  targetWin.show();
  targetWin.focus();
  if (typeof routePath === 'string' && routePath.startsWith('/')) {
    try {
      const currentUrl = targetWin.webContents.getURL();
      if (currentUrl && new URL(currentUrl).origin === new URL(webUrl).origin) {
        targetWin.webContents.send('app:navigate', routePath);
      } else {
        targetWin.loadURL(new URL(routePath, webUrl).href);
      }
    } catch {
      targetWin.loadURL(webUrl);
    }
  }
}

function setServerUrl(nextRaw) {
  const cleaned = cleanWebUrl(nextRaw);
  if (!cleaned) return;
  customWebUrl = cleaned === defaultServerUrl ? null : cleaned;
  webUrl = cleaned;
  persist();
  refreshMenus();
  const targetWin = createMainWindow();
  targetWin.loadURL(webUrl);
  targetWin.show();
  targetWin.focus();
}

function serverSubmenu() {
  return [
    {
      label: `线上云端 (${PROD_WEB_URL})`,
      type: 'radio',
      checked: webUrl === PROD_WEB_URL,
      click: () => setServerUrl(PROD_WEB_URL),
    },
    {
      label: `本地开发服 (${DEFAULT_WEB_URL})`,
      type: 'radio',
      checked: webUrl === DEFAULT_WEB_URL,
      click: () => setServerUrl(DEFAULT_WEB_URL),
    },
    { type: 'separator' },
    {
      label: '在浏览器中打开当前页',
      click: () => {
        const current = mainWin && !mainWin.isDestroyed() ? mainWin.webContents.getURL() : webUrl;
        const target = cleanWebUrl(current) || webUrl;
        shell.openExternal(target);
      },
    },
  ];
}

function todayTasksMenuItem() {
  const label = todaySummary.pendingCount > 0 ? `今日待办 (${todaySummary.pendingCount})` : '今日待办';
  const items = todaySummary.topTasks.length
    ? [
        ...todaySummary.topTasks.map(task => ({
          label: `• ${task.title}`,
          click: () => openMainWindow('/tasks'),
        })),
        { type: 'separator' },
        { label: '查看全部任务…', click: () => openMainWindow('/tasks') },
      ]
    : [{ label: '打开任务列表…', click: () => openMainWindow('/tasks') }];
  return { label, submenu: items };
}

function trayMenuTemplate() {
  const petVisible = !!(win && !win.isDestroyed() && win.isVisible());
  return [
    { label: '打开 LifeOS 主界面', click: () => openMainWindow() },
    todayTasksMenuItem(),
    { type: 'separator' },
    { label: petVisible ? '隐藏桌宠' : '显示桌宠', click: () => togglePet() },
    { label: '陪伴设置…', click: () => command('settings') },
    ...(ai?.menuItems() || []),
    { label: '工作倒计时', click: () => command('work') },
    { label: '休息倒计时', click: () => command('rest') },
    { label: '开始 / 暂停', click: () => command('toggle-timer') },
    { type: 'separator' },
    { label: '始终置顶', type: 'checkbox', checked: config.alwaysOnTop, click: item => applyConfig({ alwaysOnTop: item.checked }) },
    { label: '显示在所有桌面', type: 'checkbox', checked: config.allWorkspaces, click: item => applyConfig({ allWorkspaces: item.checked }) },
    { label: '透明区域点击穿透', type: 'checkbox', checked: config.clickThrough, click: item => applyConfig({ clickThrough: item.checked }) },
    { label: '找回桌宠（右下角）', click: resetPosition },
    { type: 'separator' },
    { label: '服务地址', submenu: serverSubmenu() },
    { label: '退出 LifeOS', accelerator: 'CmdOrCtrl+Q', click: () => app.quit() },
  ];
}

function appMenuTemplate() {
  const petVisible = !!(win && !win.isDestroyed() && win.isVisible());
  return [
    {
      label: 'LifeOS',
      submenu: [
        { role: 'about', label: '关于 LifeOS' },
        { type: 'separator' },
        { label: '打开主界面', click: () => openMainWindow() },
        { label: petVisible ? '隐藏桌宠' : '显示桌宠', accelerator: 'CmdOrCtrl+Shift+P', click: () => togglePet() },
        { label: '陪伴设置…', click: () => command('settings') },
        ...(ai?.menuItems() || []),
        { label: '服务地址', submenu: serverSubmenu() },
        { type: 'separator' },
        { role: 'hide', label: '隐藏 LifeOS' },
        { role: 'hideOthers', label: '隐藏其他' },
        { role: 'unhide', label: '全部显示' },
        { type: 'separator' },
        { label: '退出 LifeOS', accelerator: 'CmdOrCtrl+Q', click: () => app.quit() },
      ],
    },
    { role: 'editMenu', label: '编辑' },
    {
      label: '显示',
      submenu: [
        { label: '返回', accelerator: 'CmdOrCtrl+[', click: () => { if (mainWin && !mainWin.isDestroyed() && mainWin.webContents.canGoBack()) mainWin.webContents.goBack(); } },
        { label: '前进', accelerator: 'CmdOrCtrl+]', click: () => { if (mainWin && !mainWin.isDestroyed() && mainWin.webContents.canGoForward()) mainWin.webContents.goForward(); } },
        { type: 'separator' },
        { label: '刷新页面', accelerator: 'CmdOrCtrl+R', click: () => { if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.reload(); } },
        { label: '回到首页', accelerator: 'CmdOrCtrl+Shift+R', click: () => { if (mainWin && !mainWin.isDestroyed()) mainWin.loadURL(webUrl); } },
        { type: 'separator' },
        { role: 'zoomIn', label: '放大' },
        { role: 'zoomOut', label: '缩小' },
        { role: 'resetZoom', label: '实际大小' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: '进入全屏' },
        ...(!app.isPackaged || process.env.LIFEOS_DEVTOOLS === '1'
          ? [{ role: 'toggleDevTools', label: '开发者工具' }]
          : []),
      ],
    },
    {
      label: '窗口',
      submenu: [
        { role: 'minimize', label: '最小化' },
        { role: 'zoom', label: '缩放' },
        { role: 'close', label: '关闭窗口' },
        { type: 'separator' },
        { role: 'front', label: '前置全部窗口' },
      ],
    },
  ];
}

function refreshMenus() {
  tray?.setContextMenu(Menu.buildFromTemplate(trayMenuTemplate()));
  const suffix = todaySummary.pendingCount > 0 ? ` · 待办 ${todaySummary.pendingCount}` : '';
  tray?.setToolTip(`LifeOS${suffix}`);
  Menu.setApplicationMenu(Menu.buildFromTemplate(appMenuTemplate()));
}

function handleLink(raw) {
  if (typeof raw === 'string' && raw.startsWith('lifeos://auth-callback')) {
    openMainWindow();
    if (pendingOAuth) {
      const current = pendingOAuth;
      pendingOAuth = null;
      clearTimeout(current.timeout);
      current.resolve({ url: raw });
    }
    return;
  }
  if (typeof raw === 'string' && raw.startsWith('lifeos://companion')) {
    openMainWindow();
    sendCompanionActionToMain({ open: true });
    return;
  }
  const code = connectionCode(raw);
  if (code) {
    if (!win || win.webContents.isLoading()) { pendingLink = raw; return; }
    showPet();
    void energy.connect(code).catch(() => dialog.showErrorBox('连接失败', '请确认网络和本机钥匙串可用，再从设置页重新连接。'));
    return;
  }
  const parsed = parseLink(raw);
  if (!parsed) return;
  if (!win || win.webContents.isLoading()) { pendingLink = raw; return; }
  if (parsed.config) {
    // A website can configure the pet, but cannot silently add a login item.
    applyConfig({ ...parsed.config, launchAtLogin: config.launchAtLogin });
  }
  showPet();
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('open-url', (event, url) => { event.preventDefault(); handleLink(url); });
  app.on('second-instance', (_, argv) => {
    const url = argv.find(a => a.startsWith('lifeos-pet:') || a.startsWith('lifeos:'));
    if (url) handleLink(url);
    else openMainWindow();
  });
  app.on('before-quit', () => {
    quitting = true;
    ai?.dispose();
    energy.stop();
    clearInterval(drag?.interval);
    persist();
  });
  app.on('activate', () => {
    openMainWindow();
  });

  app.whenReady().then(() => {
    if (process.platform === 'darwin') app.setActivationPolicy('regular');
    app.setAboutPanelOptions({
      applicationName: 'LifeOS',
      applicationVersion: require('./package.json').version,
      version: '2',
      copyright: '© 2026 LifeOS · 人生游戏',
    });
    // A monochrome template icon remains visible in light and dark macOS menu bars.
    const icon = nativeImage.createFromPath(path.join(__dirname, 'tray.png'));
    ai = createDesktopAI({
      openAssistant: createAssistantBridge({ ipcMain, trustedMain, openMainWindow }),
      trustedMain,
      confirmModel: async model => {
        const result = await dialog.showMessageBox(mainWin, {
          type: 'question', buttons: ['允许本次使用', '取消'], defaultId: 1, cancelId: 1,
          message: '让猫猫问答使用桌宠的 DeepSeek 连接？',
          detail: '当前对话窗口的问题、上下文和按需查询的资料将由本机发给 ' + model +
            '。模型回答会返回 LifeOS 保存和校验。密钥留在本机，费用由此 DeepSeek 账号承担。\n\n关闭问答即停止授权，每次最多 30 分钟或 40 次模型调用。修改记录仍需确认。',
        });
        return result.response === 0;
      },
      bounds: (width, height) => bubbleBounds(win.getBounds(), currentArea(), width, height),
      onMenuRefresh: () => refreshMenus(),
      onActivity: phase => {
        if (!win || win.isDestroyed()) return;
        if (phase === 'thinking') win.webContents.send('pet:command', 'ai-thinking');
        else if (phase === 'done') win.webContents.send('pet:command', 'ai-done');
        else win.webContents.send('pet:command', 'ai-idle');
      },
    });
    icon.setTemplateImage(true);
    tray = new Tray(icon);
    tray.setToolTip('LifeOS');
    tray.on('double-click', () => openMainWindow());
    refreshMenus();

    // --- Pet & Settings IPC (strictly limited to local pet/settings windows) ---
    void energy.start();
    ipcMain.handle('pet:energy-feedback', (event, value) => {
      if (trustedPet(event)) return energy.feedback(value);
    });
    ipcMain.handle('pet:read', event => {
      if (!trusted(event)) throw new Error('Untrusted renderer');
      return { config, timer, packaged: app.isPackaged };
    });
    ipcMain.handle('pet:configure', (event, patch) => {
      if (!trusted(event)) throw new Error('Untrusted renderer');
      const next = applyConfig(patch);
      if (patch && (patch.workMinutes !== undefined || patch.restMinutes !== undefined)) {
        sendCompanionActionToMain({ config: { workMinutes: next.workMinutes, restMinutes: next.restMinutes } });
      }
      return next;
    });
    ipcMain.handle('pet:timer', (event, value) => {
      if (!trustedPet(event)) throw new Error('Untrusted renderer');
      const next = cleanTimer(value);
      if (!next) throw new Error('Invalid timer');
      const prevStatus = companionMeta.prevStatus;
      const beforeTimer = timer;
      timer = next;
      energy.transition(beforeTimer, timer);
      config = { ...config, workMinutes: next.durations.work, restMinutes: next.durations.rest };
      const now = Date.now();
      const converted = petTimerToWebCompanion(next, { ...companionMeta, prevStatus }, now);
      if (converted) {
        companionMeta = {
          round: converted.timer.round,
          roundDay: converted.timer.roundDay,
          updatedAt: converted.timer.updatedAt,
          prevStatus: next.status,
        };
        sendCompanionActionToMain(converted);
      }
      queueSave();
      sendSettingsState();
      return true;
    });
    ipcMain.handle('pet:ai', (event, mode) => {
      if (!trusted(event)) return;
      if (mode === 'translate') ai.translateSelection().catch(() => {});
      else ai.open('chat', { focus: true });
    });
    ipcMain.handle('pet:settings', event => { if (trusted(event)) openSettings(); });
    ipcMain.handle('pet:control', (event, name) => {
      if (!trusted(event)) throw new Error('Untrusted renderer');
      const allowed = ['work', 'rest', 'toggle-timer', 'reset-timer', 'toggle-animation', 'idle', 'typing', 'music', 'sleep', 'wave', 'reward', 'dog', 'gaming', 'stroll', 'stretching'];
      if (!allowed.includes(name)) throw new Error('Invalid control');
      win.webContents.send('pet:command', name);
    });
    ipcMain.handle('pet:position', event => { if (trusted(event)) resetPosition(); });
    ipcMain.handle('pet:project', event => { if (trusted(event)) openMainWindow(); });
    ipcMain.on('pet:ignore', (event, value) => { if (trustedPet(event)) ignoreMouse(value === true); });
    ipcMain.on('pet:menu', event => { if (trusted(event)) Menu.buildFromTemplate(trayMenuTemplate()).popup({ window: win }); });
    ipcMain.on('pet:drag', (event, phase, delta) => {
      if (!trustedPet(event)) return;
      try {
        if (phase === 'start' && !drag) {
          drag = { bounds: win.getBounds() };
          ignoreMouse(false);
          drag.interval = setTimeout(() => { drag = null; }, 30000);
        } else if (phase === 'move' && drag && Number.isFinite(delta?.x) && Number.isFinite(delta?.y) && Math.abs(delta.x) < 20000 && Math.abs(delta.y) < 20000) {
          // Bitwise | 0 normalizes IEEE-754 -0 (at top/left edge y=0) into strict V8 Int32 for Electron setPosition.
          const nextX = (Math.round(drag.bounds.x + delta.x) | 0);
          const nextY = (Math.round(drag.bounds.y + delta.y) | 0);
          if (Number.isInteger(nextX) && Number.isInteger(nextY)) {
            win.setPosition(nextX, nextY);
          }
        } else if (phase === 'end' && drag) {
          clearInterval(drag.interval);
          drag = null;
          win.setBounds(fitBounds(win.getBounds(), currentArea(), config.size));
          persist();
          placeSettings();
        }
      } catch (err) {
        console.error('pet:drag error:', err?.message || err);
      }
    });

    // --- Unified Main Window ↔ Desktop Pet shared data IPC ---
    ipcMain.handle('app:pet-toggle', event => {
      if (!trustedMain(event)) throw new Error('Untrusted main window');
      return { visible: togglePet() };
    });
    ipcMain.handle('app:pet-show', event => {
      if (!trustedMain(event)) throw new Error('Untrusted main window');
      showPet();
      return { visible: true };
    });
    ipcMain.handle('app:pet-hide', event => {
      if (!trustedMain(event)) throw new Error('Untrusted main window');
      hidePet();
      return { visible: false };
    });
    ipcMain.handle('app:pet-settings', event => {
      if (!trustedMain(event)) throw new Error('Untrusted main window');
      showPet();
      openSettings();
    });
    ipcMain.handle('app:ai-open', (event, mode) => {
      if (!trustedMain(event)) throw new Error('Untrusted main window');
      ai.open(mode === 'translate' ? 'translate' : 'chat');
    });
    ipcMain.handle('app:pet-configure', (event, patch) => {
      if (!trustedMain(event)) throw new Error('Untrusted main window');
      // Website cannot silently toggle launchAtLogin.
      const safePatch = patch && typeof patch === 'object' ? { ...patch, launchAtLogin: config.launchAtLogin } : {};
      const next = applyConfig(safePatch);
      showPet();
      return next;
    });
    ipcMain.handle('app:companion-sync', (event, payload) => {
      if (!trustedMain(event)) throw new Error('Untrusted main window');
      const now = Date.now();
      const nextTimer = webCompanionToPetTimer(payload, now);
      if (!nextTimer) return false;
      const beforeTimer = timer;
      timer = nextTimer;
      energy.transition(beforeTimer, timer);
      config = { ...config, workMinutes: nextTimer.durations.work, restMinutes: nextTimer.durations.rest };
      companionMeta = {
        round: Number.isInteger(payload?.round) && payload.round >= 0 ? payload.round : companionMeta.round,
        roundDay: localDayKey(now),
        updatedAt: now,
        prevStatus: nextTimer.status,
      };
      if (win && !win.isDestroyed()) win.webContents.send('pet:timer-sync', timer);
      sendSettingsState();
      queueSave();
      return true;
    });
    ipcMain.handle('app:companion-get', event => {
      if (!trustedMain(event)) throw new Error('Untrusted main window');
      if (!timer) return { timer: null, config: { workMinutes: config.workMinutes, restMinutes: config.restMinutes } };
      const converted = petTimerToWebCompanion(timer, companionMeta, companionMeta.updatedAt || Date.now());
      return converted || { timer: null, config: { workMinutes: config.workMinutes, restMinutes: config.restMinutes } };
    });
    ipcMain.on('app:reward', (event, info) => {
      if (!trustedMain(event)) return;
      if (win && !win.isDestroyed()) {
        const clean = {
          xp: Number.isFinite(info?.xp) ? Math.max(0, Math.min(99999, Math.round(info.xp))) : 0,
          gold: Number.isFinite(info?.gold) ? Math.max(0, Math.min(99999, Math.round(info.gold))) : 0,
          label: typeof info?.label === 'string' ? info.label.trim().slice(0, 32) : '',
        };
        win.webContents.send('pet:reward', clean);
      }
    });
    ipcMain.on('app:today-summary', (event, input) => {
      if (!trustedMain(event)) return;
      todaySummary = cleanTodaySummary(input);
      refreshMenus();
    });
    ipcMain.handle('app:oauth-start', (event, rawUrl) => {
      if (!trustedMain(event)) throw new Error('Untrusted main window');
      let parsed;
      try {
        parsed = new URL(String(rawUrl || ''));
        const expectedOrigin = new URL(webUrl).origin;
        if (parsed.origin !== expectedOrigin || parsed.pathname !== '/api/native-auth/start') {
          throw new Error('Invalid OAuth start URL');
        }
      } catch {
        throw new Error('Invalid OAuth start URL');
      }
      if (pendingOAuth) {
        clearTimeout(pendingOAuth.timeout);
        pendingOAuth.reject(Object.assign(new Error('canceled'), { code: 'CANCELED' }));
        pendingOAuth = null;
      }
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          if (pendingOAuth?.resolve === resolve) {
            pendingOAuth = null;
            reject(new Error('登录超时，请重试'));
          }
        }, 5 * 60 * 1000);
        pendingOAuth = { resolve, reject, timeout };
        shell.openExternal(parsed.href).catch(err => {
          clearTimeout(timeout);
          if (pendingOAuth?.resolve === resolve) pendingOAuth = null;
          reject(err);
        });
      });
    });

    const recover = () => {
      if (win && !win.isDestroyed()) {
        win.setBounds(fitBounds(win.getBounds(), currentArea(), config.size));
        placeSettings();
        win.webContents.send('pet:command', 'resume');
      }
      if (mainWin && !mainWin.isDestroyed() && !mainWin.isFullScreen() && !mainWin.isMinimized()) {
        mainWin.setBounds(fitMainBounds(mainWin.getBounds(), currentMainArea()));
      }
    };
    screen.on('display-removed', recover);
    screen.on('display-metrics-changed', recover);
    powerMonitor.on('resume', recover);

    if (app.isPackaged) {
      app.setAsDefaultProtocolClient('lifeos-pet');
      app.setAsDefaultProtocolClient('lifeos');
    }

    createPetWindow();
    if (!process.env.LIFEOS_PET_HEADLESS_MAIN) {
      createMainWindow();
    }
  }).catch(error => {
    console.error(error);
    app.quit();
  });
}
