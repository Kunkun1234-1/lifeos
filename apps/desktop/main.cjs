const { app, BrowserWindow, ipcMain, Menu, Tray, nativeImage, screen, shell, powerMonitor } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createDesktopAI } = require('./ai-controller.cjs');
const { cleanConfig, parseLink, cleanTimer, fitBounds, settingsBounds } = require('./config.cjs');
app.setName('LifeOS Pet');
// Override only for isolated automated tests; normal profiles use Electron's userData path.
if (process.env.LIFEOS_PET_TEST_DATA) app.setPath('userData', process.env.LIFEOS_PET_TEST_DATA);
const statePath = path.join(app.getPath('userData'), 'companion-v1.json');
let stored = {};
try { stored = JSON.parse(fs.readFileSync(statePath, 'utf8')); } catch { /* First launch or damaged state: use safe defaults. */ }
let config = cleanConfig(stored.config), timer = cleanTimer(stored.timer), win, settingsWin, tray, ai, quitting = false, drag = null, saveHandle;
let pendingLink = process.argv.find(arg => arg.startsWith('lifeos-pet:'));
const settingsURL = pathToFileURL(path.join(__dirname, 'renderer/settings.html')).href;
const rendererURL = pathToFileURL(path.join(__dirname, 'renderer/index.html')).href;
function persist() {
  try {
    fs.mkdirSync(path.dirname(statePath), { recursive: true });
    fs.writeFileSync(statePath + '.tmp', JSON.stringify({ version: 1, config, timer, bounds: win && !win.isDestroyed() ? win.getBounds() : stored.bounds }));
    fs.renameSync(statePath + '.tmp', statePath);
  } catch (error) { console.error('Could not save companion settings:', error.message); }
}
function queueSave() { clearTimeout(saveHandle); saveHandle = setTimeout(persist, 250); }
function trustedPet(event) { return win && event.sender === win.webContents && event.senderFrame?.url === rendererURL; }
function trusted(event) { return trustedPet(event) || (settingsWin && !settingsWin.isDestroyed() && event.sender === settingsWin.webContents && event.senderFrame?.url === settingsURL); }
function sendSettingsState() {
  if (settingsWin && !settingsWin.isDestroyed()) settingsWin.webContents.send('pet:state', { config, timer });
}
function placeSettings() {
  ai?.reposition();
  if (settingsWin && !settingsWin.isDestroyed()) settingsWin.setBounds(settingsBounds(win.getBounds(), currentArea()));
}
function openSettings() {
  if (settingsWin && !settingsWin.isDestroyed()) { placeSettings(); settingsWin.show(); settingsWin.focus(); return; }
  settingsWin = new BrowserWindow({
    ...settingsBounds(win.getBounds(), currentArea()), title: 'LifeOS 陪伴设置',
    backgroundColor: '#fff5e6', resizable: false, minimizable: false, maximizable: false,
    fullscreenable: false, show: false, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, devTools: !app.isPackaged },
  });
  settingsWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  settingsWin.webContents.on('will-navigate', event => event.preventDefault());
  settingsWin.once('ready-to-show', () => { settingsWin.show(); settingsWin.focus(); });
  settingsWin.on('closed', () => { settingsWin = null; });
  settingsWin.loadFile(path.join(__dirname, 'renderer/settings.html'));
}
function currentArea() { return screen.getDisplayMatching(win?.getBounds() || stored.bounds || screen.getPrimaryDisplay().workArea).workArea; }
function ignoreMouse(value) { if (win && !win.isDestroyed()) win.setIgnoreMouseEvents(value && config.clickThrough && !drag, { forward: true }); }
function show() { win.show(); ignoreMouse(false); }
function command(name) { if (name === 'settings') { openSettings(); return; } show(); win.webContents.send('pet:command', name); }
function resetPosition() {
  win.setBounds(fitBounds(null, screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea, config.size));
  persist(); show(); placeSettings();
}
function applyConfig(patch, notify = true) {
  const previous = config;
  const next = cleanConfig(patch, config);
  if (next.launchAtLogin !== previous.launchAtLogin) {
    if (!app.isPackaged && next.launchAtLogin) throw new Error('开机启动需要使用已打包的 LifeOS Pet 应用。');
    app.setLoginItemSettings({ openAtLogin: next.launchAtLogin });
  }
  config = next;
  win.setAlwaysOnTop(config.alwaysOnTop, 'floating');
  win.setVisibleOnAllWorkspaces(config.allWorkspaces, { visibleOnFullScreen: true });
  if (next.size !== previous.size) { win.setBounds(fitBounds(win.getBounds(), currentArea(), config.size)); placeSettings(); }
  ignoreMouse(false);
  if (notify) win.webContents.send('pet:config', config);
  persist(); refreshMenus(); sendSettingsState();
  return config;
}
function menuTemplate() {
  return [
    { label: '显示桌宠', click: show },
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
    { label: '隐藏桌宠', click: () => win.hide() },
    { type: 'separator' },
    { label: '返回 LifeOS', click: openProject },
    { label: '退出桌宠', accelerator: 'CmdOrCtrl+Q', click: () => app.quit() },
  ];
}
function refreshMenus() {
  tray?.setContextMenu(Menu.buildFromTemplate(menuTemplate()));
  Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: 'LifeOS Pet', submenu: menuTemplate() }, { role: 'editMenu' }]));
}
function openProject() {
  // Only a developer-supplied localhost URL or the project's known production origin.
  const target = process.env.LIFEOS_WEB_URL || 'https://lifeos-topaz-chi.vercel.app/settings#settings-desktop-pet';
  const url = new URL(target);
  if ((url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)) || (url.protocol === 'https:' && url.hostname === 'lifeos-topaz-chi.vercel.app')) return shell.openExternal(url.href);
  throw new Error('Unsupported project URL');
}
function handleLink(raw) {
  const parsed = parseLink(raw);
  if (!parsed) return;
  if (!win || win.webContents.isLoading()) { pendingLink = raw; return; }
  if (parsed.config) {
    // A website can configure the pet, but cannot silently add a login item.
    applyConfig({ ...parsed.config, launchAtLogin: config.launchAtLogin });
  }
  show();
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('open-url', (event, url) => { event.preventDefault(); handleLink(url); });
  app.on('second-instance', (_, argv) => { const url = argv.find(a => a.startsWith('lifeos-pet:')); if (url) handleLink(url); else if (win) show(); });
  app.on('before-quit', () => { quitting = true; ai?.dispose(); clearInterval(drag?.interval); persist(); });
  app.on('activate', () => { if (win) show(); });
  app.whenReady().then(() => {
    const bounds = fitBounds(stored.bounds, currentArea(), config.size);
    win = new BrowserWindow({ ...bounds, title: 'LifeOS 桌宠', frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false, resizable: false, maximizable: false, fullscreenable: false, alwaysOnTop: config.alwaysOnTop, show: false, skipTaskbar: true, acceptFirstMouse: true, webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, devTools: !app.isPackaged } });
    win.setVisibleOnAllWorkspaces(config.allWorkspaces, { visibleOnFullScreen: true });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', event => event.preventDefault());
    win.webContents.session.setPermissionRequestHandler((_, __, callback) => callback(false));
    win.on('close', event => { if (!quitting) { event.preventDefault(); win.hide(); } });
    win.on('move', queueSave);
    win.webContents.on('did-finish-load', () => { show(); if (pendingLink) { const link = pendingLink; pendingLink = null; handleLink(link); } });
    // A monochrome template icon remains visible in light and dark macOS menu bars.
    const icon = nativeImage.createFromPath(path.join(__dirname, 'tray.png'));
    ai = createDesktopAI({ bounds: () => settingsBounds(win.getBounds(), currentArea(), { width: 340, height: 400 }) });
    icon.setTemplateImage(true); tray = new Tray(icon); tray.setToolTip('LifeOS 桌宠'); tray.on('double-click', show); refreshMenus();
    ipcMain.handle('pet:read', event => { if (!trusted(event)) throw new Error('Untrusted renderer'); return { config, timer, packaged: app.isPackaged }; });
    ipcMain.handle('pet:configure', (event, patch) => { if (!trusted(event)) throw new Error('Untrusted renderer'); return applyConfig(patch); });
    ipcMain.handle('pet:timer', (event, value) => {
      if (!trustedPet(event)) throw new Error('Untrusted renderer');
      const next = cleanTimer(value); if (!next) throw new Error('Invalid timer');
      timer = next;
      config = { ...config, workMinutes: next.durations.work, restMinutes: next.durations.rest };
      queueSave(); sendSettingsState(); return true;
    });
    ipcMain.handle('pet:ai', (event, mode) => { if (trusted(event)) ai.open(mode); });
    ipcMain.handle('pet:settings', event => { if (trusted(event)) openSettings(); });
    ipcMain.handle('pet:control', (event, name) => {
      if (!trusted(event)) throw new Error('Untrusted renderer');
      const allowed = ['work', 'rest', 'toggle-timer', 'reset-timer', 'toggle-animation', 'idle', 'typing', 'music', 'sleep', 'wave', 'reward', 'dog', 'gaming', 'stroll', 'stretching'];
      if (!allowed.includes(name)) throw new Error('Invalid control');
      win.webContents.send('pet:command', name);
    });
    ipcMain.handle('pet:position', event => { if (trusted(event)) resetPosition(); });
    ipcMain.handle('pet:project', event => { if (trusted(event)) return openProject(); });
    ipcMain.on('pet:ignore', (event, value) => { if (trustedPet(event)) ignoreMouse(value === true); });
    ipcMain.on('pet:menu', event => { if (trusted(event)) Menu.buildFromTemplate(menuTemplate()).popup({ window: win }); });
    ipcMain.on('pet:drag', (event, phase, delta) => {
      if (!trustedPet(event)) return;
      if (phase === 'start' && !drag) {
        drag = { bounds: win.getBounds() };
        ignoreMouse(false);
        drag.interval = setTimeout(() => { drag = null; }, 30000);
      } else if (phase === 'move' && drag && Number.isFinite(delta?.x) && Number.isFinite(delta?.y) && Math.abs(delta.x) < 20000 && Math.abs(delta.y) < 20000) {
        win.setPosition(Math.round(drag.bounds.x + delta.x), Math.round(drag.bounds.y + delta.y));
      } else if (phase === 'end' && drag) {
        clearInterval(drag.interval); drag = null;
        win.setBounds(fitBounds(win.getBounds(), currentArea(), config.size)); persist(); placeSettings();
      }
    });
    const recover = () => { win.setBounds(fitBounds(win.getBounds(), currentArea(), config.size)); placeSettings(); win.webContents.send('pet:command', 'resume'); };
    screen.on('display-removed', recover); screen.on('display-metrics-changed', recover); powerMonitor.on('resume', recover);
    if (app.isPackaged) app.setAsDefaultProtocolClient('lifeos-pet');
    win.loadFile(path.join(__dirname, 'renderer/index.html'));
  }).catch(error => { console.error(error); app.quit(); });
}
