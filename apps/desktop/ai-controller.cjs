const { BrowserWindow, ipcMain, globalShortcut, clipboard, shell, systemPreferences, safeStorage, app } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { execFile, spawn } = require('node:child_process');
const { promisify } = require('node:util');
const { createVault } = require('./ai-vault.cjs');
const { registerAssistantModel } = require('./assistant-model.cjs');
const { createLocalModel } = require('./local-model.cjs');
const { setPanelWorkspaces } = require('./panel-workspaces.cjs');
const { requestCompletion, cleanRequest } = require('./ai-client.cjs');

const runFile = promisify(execFile);
const TRANSLATE_SHORTCUT = 'CommandOrControl+Alt+T';
const CHAT_SHORTCUT = 'CommandOrControl+Alt+A';
const BUBBLE_WIDTH = 344;

function createDesktopAI({ bounds, onActivity, onMenuRefresh, openAssistant, trustedMain, confirmModel }) {
  const vault = createVault(app.getPath('userData'), safeStorage);
  const ready = vault.load();
  const local = app.isPackaged ? createLocalModel(process.resourcesPath, app.getPath('userData')) : null;
  const revokeModel = registerAssistantModel({ ipcMain, vault, ready, trustedMain, local, confirm: confirmModel });
  const url = pathToFileURL(path.join(__dirname, 'renderer/assistant.html')).href;

  let panel = null;
  let controller = null;
  let generation = 0;
  let publishHandle = null;
  let translateShortcutRegistered = false;
  let chatShortcutRegistered = false;
  let autoSelectEnabled = process.platform === 'darwin';
  let watcher = null;
  let watcherTimer = null;
  let bubbleHeight = 140;

  const state = {
    mode: 'translate', // 'translate' | 'chat'
    source: '',
    output: '',
    question: '',
    answer: '',
    messages: [],
    busy: false,
    error: '',
    hint: '',
    placement: 'above',
    focusSeq: 0,
  };

  function helperBinaryPath() {
    return app.isPackaged
      ? path.join(process.resourcesPath, 'selection-reader')
      : path.join(__dirname, 'native/bin/selection-reader');
  }

  function trusted(event) {
    return (
      panel &&
      !panel.isDestroyed() &&
      event.sender === panel.webContents &&
      event.senderFrame === panel.webContents.mainFrame &&
      event.senderFrame.url === url
    );
  }
  function requirePanel(event) {
    if (!trusted(event)) throw new Error('Untrusted AI window');
  }

  function snapshot() {
    const isMac = process.platform === 'darwin';
    return {
      ...state,
      autoSelectEnabled,
      connection: vault.status(),
      shortcutRegistered: translateShortcutRegistered,
      shortcut: isMac ? '⌘⌥T' : 'Ctrl+Alt+T',
      chatShortcutRegistered,
      chatShortcut: isMac ? '⌘⌥A' : 'Ctrl+Alt+A',
      selectionSupported: isMac,
      accessibility: isMac && systemPreferences.isTrustedAccessibilityClient(false),
    };
  }

  function publish() {
    clearTimeout(publishHandle);
    publishHandle = null;
    if (panel && !panel.isDestroyed()) {
      panel.webContents.send('ai:state', snapshot());
    }
  }

  function schedulePublish() {
    if (!publishHandle) publishHandle = setTimeout(publish, 32);
  }

  function computeBounds(height = bubbleHeight) {
    const b = bounds(BUBBLE_WIDTH, height);
    state.placement = b.placement || 'above';
    return { x: b.x, y: b.y, width: b.width, height: b.height };
  }

  function applyPanelFlags() {
    if (!panel || panel.isDestroyed()) return;
    if (process.platform === 'darwin') {
      panel.setAlwaysOnTop(true, 'screen-saver', 2);
    } else {
      panel.setAlwaysOnTop(true, 'screen-saver');
    }
    setPanelWorkspaces(panel, true);
  }

  function ensurePanel(shouldFocus) {
    const rect = computeBounds(bubbleHeight);
    if (panel && !panel.isDestroyed()) {
      panel.setBounds(rect);
      applyPanelFlags();
      if (shouldFocus) {
        panel.show();
        panel.focus();
      } else if (process.platform === 'darwin' && typeof panel.showInactive === 'function') {
        panel.showInactive();
      } else {
        panel.show();
      }
      if (typeof panel.moveTop === 'function') panel.moveTop();
      publish();
      return;
    }

    panel = new BrowserWindow({
      ...rect,
      title: 'LifeOS 桌宠气泡',
      type: process.platform === 'darwin' ? 'panel' : undefined,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      hasShadow: false,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      acceptFirstMouse: true,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        devTools: !app.isPackaged,
      },
    });
    applyPanelFlags();
    panel.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    panel.webContents.on('will-navigate', event => event.preventDefault());
    panel.once('ready-to-show', () => {
      if (!panel || panel.isDestroyed()) return;
      applyPanelFlags();
      if (shouldFocus) {
        panel.show();
        panel.focus();
      } else if (process.platform === 'darwin' && typeof panel.showInactive === 'function') {
        panel.showInactive();
      } else {
        panel.show();
      }
      if (typeof panel.moveTop === 'function') panel.moveTop();
      publish();
    });
    panel.on('closed', () => {
      panel = null;
      cancel(false);
    });
    panel.loadFile(path.join(__dirname, 'renderer/assistant.html'));
  }

  function open(mode = 'chat', { focus = mode === 'chat' } = {}) {
    if (['translate', 'chat'].includes(mode)) {
      state.mode = mode;
      state.error = '';
    }
    if (focus) state.focusSeq += 1;
    ensurePanel(focus);
  }

  function hide() {
    cancel(false);
    if (panel && !panel.isDestroyed()) panel.hide();
  }

  function toggleChat() {
    if (panel && !panel.isDestroyed() && panel.isVisible() && state.mode === 'chat') {
      hide();
      return;
    }
    open('chat', { focus: true });
  }

  function cancel(notifyError = true) {
    if (controller) {
      controller.abort();
      controller = null;
      generation++;
      state.busy = false;
      if (notifyError) state.error = '已停止';
      onActivity?.('idle');
      publish();
    }
  }

  async function send(input, { silentFocus = false } = {}) {
    // Seamlessly supersede any in-flight request instead of blocking with an error.
    if (controller) cancel(false);
    await ready;
    const completedMessages = state.messages.filter(
      (m, index, all) => !m.pending && !(m.role === 'user' && all[index + 1]?.pending),
    );
    const mode = input?.mode || state.mode;
    const request = cleanRequest({
      ...input,
      mode,
      direction: 'auto',
      history: mode === 'chat' ? completedMessages.slice(-6).map(({ role, content }) => ({ role, content })) : [],
    });

    state.mode = request.mode;
    state.error = '';
    if (!vault.status().configured) {
      state.hint = '先填入 DeepSeek API Key 即可开始';
      ensurePanel(true);
      publish();
      return;
    }

    state.busy = true;
    state.hint = '';
    if (request.mode === 'translate') {
      state.source = request.text;
      state.output = '';
    } else {
      state.question = request.text;
      state.answer = '';
      state.messages = completedMessages.slice(-6);
      state.messages.push({ role: 'user', content: request.text }, { role: 'assistant', content: '', pending: true });
    }

    const id = ++generation;
    controller = new AbortController();
    const activeController = controller;
    onActivity?.('thinking');
    ensurePanel(!silentFocus && request.mode === 'chat');
    publish();

    try {
      const key = await vault.getKey();
      if (id !== generation) return;
      await requestCompletion({
        key,
        model: vault.status().model,
        request,
        signal: activeController.signal,
        onText: text => {
          if (id !== generation) return;
          if (request.mode === 'translate') {
            state.output = text;
          } else {
            state.answer = text;
            state.messages[state.messages.length - 1].content = text;
          }
          schedulePublish();
        },
      });
      if (id !== generation) return;
      if (request.mode === 'chat') {
        state.messages[state.messages.length - 1].pending = false;
      }
      onActivity?.('done');
    } catch (error) {
      if (id === generation) {
        state.error = error.message;
        onActivity?.('idle');
      }
    } finally {
      if (id === generation) {
        state.busy = false;
        controller = null;
        publish();
      }
    }
  }

  async function translateText(text) {
    if (!text || !text.trim()) return;
    await send({ mode: 'translate', text: text.trim() }, { silentFocus: true });
  }

  async function translateSelection() {
    let selection;
    if (process.platform === 'darwin') {
      try {
        const { stdout } = await runFile(helperBinaryPath(), [], { timeout: 2500, maxBuffer: 100000, encoding: 'utf8' });
        selection = JSON.parse(stdout);
      } catch {
        selection = { status: 'unavailable' };
      }
    } else {
      selection = { status: 'unsupported' };
    }

    if (selection.status === 'ok' && typeof selection.text === 'string') {
      await translateText(selection.text);
      return;
    }

    const clip = clipboard.readText().trim();
    if (selection.status === 'too-long') {
      state.mode = 'translate';
      state.output = '';
      state.error = '选中的文字超过 12,000 字，请分段选择。';
      ensurePanel(false);
      return;
    }
    if (selection.status === 'protected-field') {
      return;
    }
    if (clip && clip.length <= 12000) {
      await translateText(clip);
      return;
    }

    state.mode = 'translate';
    state.output = '';
    state.error = '';
    state.hint = selection.status === 'permission-required'
      ? '开启辅助功能权限后，鼠标拖选文字即可自动冒泡翻译。'
      : '用鼠标拖选文字，或复制后按 ⌘⌥T 翻译。';
    ensurePanel(false);
  }

  // Background mouse-drag selection watcher (macOS)
  function stopSelectionWatcher() {
    clearTimeout(watcherTimer);
    watcherTimer = null;
    if (watcher) {
      try { watcher.kill(); } catch { /* ignore */ }
      watcher = null;
    }
  }

  function startSelectionWatcher() {
    stopSelectionWatcher();
    if (process.platform !== 'darwin' || !autoSelectEnabled) return;
    if (!systemPreferences.isTrustedAccessibilityClient(false)) {
      // Check lightly every 5s in case user grants Accessibility permission while app is running.
      watcherTimer = setTimeout(startSelectionWatcher, 5000);
      return;
    }
    try {
      const child = spawn(helperBinaryPath(), ['--watch'], { stdio: ['pipe', 'pipe', 'ignore'] });
      watcher = child;
      let buf = '';
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', chunk => {
        buf += chunk;
        let idx;
        while ((idx = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, idx).trim();
          buf = buf.slice(idx + 1);
          if (!line) continue;
          try {
            const msg = JSON.parse(line);
            if (msg.event === 'selection' && typeof msg.text === 'string' && autoSelectEnabled) {
              translateText(msg.text).catch(() => {});
            }
          } catch { /* ignore malformed line */ }
        }
      });
      child.on('exit', () => {
        if (watcher === child) {
          watcher = null;
          if (autoSelectEnabled) {
            watcherTimer = setTimeout(startSelectionWatcher, 4000);
          }
        }
      });
    } catch {
      watcher = null;
    }
  }

  function setAutoSelect(enabled) {
    autoSelectEnabled = Boolean(enabled) && process.platform === 'darwin';
    if (autoSelectEnabled) startSelectionWatcher();
    else stopSelectionWatcher();
    publish();
    onMenuRefresh?.();
  }

  // IPC handlers
  ipcMain.handle('ai:read', async event => {
    requirePanel(event);
    await ready;
    return snapshot();
  });
  ipcMain.handle('ai:resize', (event, rawHeight) => {
    requirePanel(event);
    const next = Math.max(68, Math.min(420, Math.round(Number(rawHeight) || 140)));
    if (Math.abs(next - bubbleHeight) < 2) return;
    bubbleHeight = next;
    if (panel && !panel.isDestroyed()) {
      panel.setBounds(computeBounds(bubbleHeight));
    }
  });
  ipcMain.handle('ai:save', async (event, input) => {
    requirePanel(event);
    await ready;
    await vault.save({ key: input?.key, model: input?.model || vault.status().model });
    revokeModel();
    state.error = '';
    state.hint = '';
    publish();
    return vault.status();
  });
  ipcMain.handle('ai:forget', async event => {
    requirePanel(event);
    cancel(false);
    await ready;
    revokeModel();
    await vault.clear();
    publish();
    return vault.status();
  });
  ipcMain.handle('ai:send', async (event, input) => {
    requirePanel(event);
    return send(input);
  });
  ipcMain.handle('ai:open-assistant', (event, draft) => {
    requirePanel(event);
    if (state.mode !== 'chat' || state.busy) return { error: '请先结束当前问答。' };
    try {
      openAssistant(draft);
    } catch (error) {
      return { error: error.message || '无法打开主窗口，请稍后重试。' };
    }
    hide();
    return { ok: true };
  });
  ipcMain.handle('ai:cancel', event => {
    requirePanel(event);
    cancel(true);
  });
  ipcMain.handle('ai:hide', event => {
    requirePanel(event);
    hide();
  });
  ipcMain.handle('ai:clear', event => {
    requirePanel(event);
    cancel(false);
    state.messages = [];
    state.question = '';
    state.answer = '';
    state.output = '';
    state.source = '';
    state.error = '';
    state.focusSeq += 1;
    publish();
  });
  ipcMain.handle('ai:mode', (event, mode) => {
    requirePanel(event);
    if (!['translate', 'chat'].includes(mode)) throw new Error('Invalid mode');
    state.mode = mode;
    state.error = '';
    if (mode === 'chat') state.focusSeq += 1;
    publish();
  });
  ipcMain.handle('ai:paste-translate', async event => {
    requirePanel(event);
    const text = clipboard.readText().trim();
    if (!text) throw new Error('剪贴板里还没有文字');
    if (text.length > 12000) throw new Error('剪贴板文字过长，请分段复制');
    return translateText(text);
  });
  ipcMain.handle('ai:copy', (event, text) => {
    requirePanel(event);
    if (typeof text !== 'string' || text.length > 40000) throw new Error('内容格式错误');
    clipboard.writeText(text);
  });
  ipcMain.handle('ai:permission', async event => {
    requirePanel(event);
    if (process.platform !== 'darwin') return;
    systemPreferences.isTrustedAccessibilityClient(true);
    await shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility');
    startSelectionWatcher();
    publish();
  });

  translateShortcutRegistered = globalShortcut.register(TRANSLATE_SHORTCUT, () => {
    translateSelection().catch(() => {});
  });
  chatShortcutRegistered = globalShortcut.register(CHAT_SHORTCUT, () => {
    toggleChat();
  });

  if (autoSelectEnabled) {
    startSelectionWatcher();
  }

  return {
    open,
    hide,
    translateSelection,
    menuItems: () => [
      { label: '划词翻译气泡', accelerator: TRANSLATE_SHORTCUT, registerAccelerator: false, click: () => translateSelection().catch(() => {}) },
      { label: '气泡快捷问答', accelerator: CHAT_SHORTCUT, registerAccelerator: false, click: () => open('chat', { focus: true }) },
      { label: '知识库与应用操作', click: () => openAssistant() },
      ...(process.platform === 'darwin'
        ? [{ label: '鼠标划词自动翻译', type: 'checkbox', checked: autoSelectEnabled, click: item => setAutoSelect(item.checked) }]
        : []),
      { type: 'separator' },
    ],
    reposition: () => {
      if (panel && !panel.isDestroyed()) {
        panel.setBounds(computeBounds(bubbleHeight));
      }
    },
    dispose: () => {
      revokeModel();
      stopSelectionWatcher();
      cancel(false);
      clearTimeout(publishHandle);
      globalShortcut.unregister(TRANSLATE_SHORTCUT);
      globalShortcut.unregister(CHAT_SHORTCUT);
    },
  };
}

module.exports = { createDesktopAI };
