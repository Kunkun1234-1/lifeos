const { BrowserWindow, ipcMain, globalShortcut, clipboard, shell, systemPreferences, safeStorage, app } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { createVault } = require('./ai-vault.cjs');
const { requestCompletion, cleanRequest, DIRECTIONS } = require('./ai-client.cjs');

const runFile = promisify(execFile);
const TRANSLATE_SHORTCUT = 'CommandOrControl+Alt+T';
const CHAT_SHORTCUT = 'CommandOrControl+Alt+A';

function createDesktopAI({ bounds, onActivity }) {
  const vault = createVault(app.getPath('userData'), safeStorage);
  const ready = vault.load();
  const url = pathToFileURL(path.join(__dirname, 'renderer/assistant.html')).href;
  let panel = null;
  let controller = null;
  let generation = 0;
  let publishHandle = null;
  let translateShortcutRegistered = false;
  let chatShortcutRegistered = false;
  let pinned = true;
  let customBounds = null;

  const state = {
    mode: 'translate',
    direction: 'auto',
    draft: '',
    translateDraft: '',
    chatDraft: '',
    source: '',
    output: '',
    messages: [],
    busy: false,
    error: '',
    hint: '选中任意文字按 ⌘⌥T 即刻互译，或点击「粘贴并翻译」。',
    focusSeq: 0,
  };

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
      draft: state.mode === 'translate' ? state.translateDraft : state.chatDraft,
      pinned,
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
    if (!publishHandle) publishHandle = setTimeout(publish, 35);
  }

  function applyPanelFlags() {
    if (!panel || panel.isDestroyed()) return;
    if (process.platform === 'darwin') {
      panel.setAlwaysOnTop(pinned, pinned ? 'floating' : 'normal');
      panel.setVisibleOnAllWorkspaces(pinned, {
        visibleOnFullScreen: pinned,
        skipTransformProcessType: true,
      });
    } else {
      panel.setAlwaysOnTop(pinned, 'floating');
    }
  }

  function open(mode) {
    if (['translate', 'chat'].includes(mode) && !state.busy) {
      state.mode = mode;
      state.error = '';
    }
    state.focusSeq += 1;
    if (panel && !panel.isDestroyed()) {
      if (!customBounds) panel.setBounds(bounds());
      applyPanelFlags();
      panel.show();
      panel.focus();
      publish();
      return;
    }
    const initialBounds = customBounds || bounds();
    panel = new BrowserWindow({
      ...initialBounds,
      minWidth: 340,
      minHeight: 380,
      title: 'LifeOS 翻译与问答',
      backgroundColor: '#fff7eb',
      resizable: true,
      maximizable: false,
      fullscreenable: false,
      alwaysOnTop: pinned,
      show: false,
      autoHideMenuBar: true,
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
      panel.show();
      panel.focus();
      publish();
    });
    panel.on('resize', () => {
      if (panel && !panel.isDestroyed()) customBounds = panel.getBounds();
    });
    panel.on('move', () => {
      if (panel && !panel.isDestroyed()) customBounds = panel.getBounds();
    });
    panel.on('closed', () => {
      panel = null;
      cancel();
    });
    panel.on('focus', () => publish());
    panel.loadFile(path.join(__dirname, 'renderer/assistant.html'));
  }

  function toggleChat() {
    if (panel && !panel.isDestroyed() && panel.isVisible() && panel.isFocused() && state.mode === 'chat') {
      panel.hide();
      return;
    }
    open('chat');
  }

  function cancel() {
    if (controller) {
      controller.abort();
      controller = null;
      generation++;
      state.busy = false;
      state.error = '已停止生成。';
      onActivity?.('idle');
      publish();
    }
  }

  async function send(input) {
    if (state.busy) throw new Error('正在生成，请先停止当前请求。');
    await ready;
    const completedMessages = state.messages.filter(
      (m, index, all) => !m.pending && !(m.role === 'user' && all[index + 1]?.pending),
    );
    const mode = input?.mode || state.mode;
    const direction = DIRECTIONS.includes(input?.direction) ? input.direction : state.direction;
    const request = cleanRequest({
      ...input,
      mode,
      direction,
      history: mode === 'chat' ? completedMessages.map(({ role, content }) => ({ role, content })) : [],
    });
    if (!vault.status().configured) throw new Error('请先在右上角「设置」中保存 DeepSeek 密钥。');

    state.mode = request.mode;
    state.direction = request.direction;
    state.error = '';
    state.busy = true;
    if (request.mode === 'translate') {
      state.translateDraft = request.text;
      state.source = request.text;
      state.output = '';
    } else {
      state.chatDraft = '';
      state.messages = completedMessages.slice(-10);
      state.messages.push({ role: 'user', content: request.text }, { role: 'assistant', content: '', pending: true });
    }
    const id = ++generation;
    controller = new AbortController();
    const activeController = controller;
    onActivity?.('thinking');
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
          if (request.mode === 'translate') state.output = text;
          else state.messages[state.messages.length - 1].content = text;
          schedulePublish();
        },
      });
      if (id !== generation) return;
      if (request.mode === 'chat') state.messages[state.messages.length - 1].pending = false;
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

  async function translateSelection() {
    if (state.busy) {
      open('translate');
      return;
    }
    let selection;
    if (process.platform === 'darwin') {
      const helper = app.isPackaged
        ? path.join(process.resourcesPath, 'selection-reader')
        : path.join(__dirname, 'native/bin/selection-reader');
      try {
        const { stdout } = await runFile(helper, [], { timeout: 3000, maxBuffer: 100000, encoding: 'utf8' });
        selection = JSON.parse(stdout);
      } catch {
        selection = { status: 'unavailable' };
      }
    } else {
      selection = { status: 'unsupported' };
    }

    if (selection.status === 'ok' && typeof selection.text === 'string') {
      state.mode = 'translate';
      state.translateDraft = selection.text;
      state.hint = '已自动读取选中文字。';
      state.error = '';
      open('translate');
      try {
        await send({ mode: 'translate', direction: state.direction, text: selection.text });
      } catch (error) {
        state.error = error.message;
        publish();
      }
      return;
    }

    // Friendly fallback: if clipboard already has text and selection wasn't read (e.g. PDF / Electron / no AX permission),
    // prefill or immediately translate when permission isn't granted, without a scary red error wall.
    const clip = clipboard.readText().trim();
    state.mode = 'translate';
    if (selection.status === 'too-long') {
      state.hint = '选中的文字超过 12,000 字符，请分段选择。';
      state.error = state.hint;
      open('translate');
      return;
    }
    if (selection.status === 'protected-field') {
      state.hint = '不会读取密码输入框，请在普通文本中选择。';
      state.error = state.hint;
      open('translate');
      return;
    }
    if (clip && clip.length <= 12000 && (selection.status === 'permission-required' || selection.status === 'no-selection' || selection.status === 'unavailable')) {
      state.translateDraft = clip;
      state.hint = selection.status === 'permission-required'
        ? '未开划词权限，已自动读取剪贴板内容并开始翻译。'
        : '未检测到选中文本，已自动读取剪贴板并开始翻译。';
      state.error = '';
      open('translate');
      try {
        await send({ mode: 'translate', direction: state.direction, text: clip });
      } catch (error) {
        state.error = error.message;
        publish();
      }
      return;
    }
    state.hint = selection.status === 'permission-required'
      ? '划词需要辅助功能授权；也可以先复制文字，再点「粘贴并翻译」。'
      : '请先选中文字再按快捷键，或复制后点击「粘贴并翻译」。';
    state.error = '';
    open('translate');
  }

  ipcMain.handle('ai:read', async event => {
    requirePanel(event);
    await ready;
    return snapshot();
  });
  ipcMain.handle('ai:save', async (event, input) => {
    requirePanel(event);
    if (state.busy) throw new Error('请先停止当前请求。');
    await ready;
    await vault.save({ key: input?.key, model: input?.model });
    state.error = '';
    publish();
    return vault.status();
  });
  ipcMain.handle('ai:forget', async event => {
    requirePanel(event);
    cancel();
    await ready;
    await vault.clear();
    publish();
    return vault.status();
  });
  ipcMain.handle('ai:send', async (event, input) => {
    requirePanel(event);
    return send(input);
  });
  ipcMain.handle('ai:cancel', event => {
    requirePanel(event);
    cancel();
  });
  ipcMain.handle('ai:hide', event => {
    requirePanel(event);
    if (panel && !panel.isDestroyed()) panel.hide();
  });
  ipcMain.handle('ai:pin', (event, value) => {
    requirePanel(event);
    pinned = Boolean(value);
    applyPanelFlags();
    publish();
    return pinned;
  });
  ipcMain.handle('ai:direction', (event, dir) => {
    requirePanel(event);
    if (state.busy) throw new Error('请先停止当前请求。');
    if (!DIRECTIONS.includes(dir)) throw new Error('Invalid direction');
    state.direction = dir;
    state.error = '';
    publish();
    return dir;
  });
  ipcMain.handle('ai:clear', event => {
    requirePanel(event);
    cancel();
    if (state.mode === 'translate') {
      state.output = '';
      state.source = '';
      state.translateDraft = '';
    } else {
      state.messages = [];
      state.chatDraft = '';
    }
    state.error = '';
    state.focusSeq += 1;
    publish();
  });
  ipcMain.handle('ai:mode', (event, mode, currentDraft) => {
    requirePanel(event);
    if (state.busy) throw new Error('请先停止当前请求。');
    if (!['translate', 'chat'].includes(mode)) throw new Error('Invalid mode');
    if (typeof currentDraft === 'string') {
      if (state.mode === 'translate') state.translateDraft = currentDraft.slice(0, 12000);
      else state.chatDraft = currentDraft.slice(0, 12000);
    }
    state.mode = mode;
    state.error = '';
    state.focusSeq += 1;
    publish();
  });
  ipcMain.handle('ai:clipboard', event => {
    requirePanel(event);
    const text = clipboard.readText();
    if (!text.trim()) throw new Error('剪贴板里还没有文字，请先复制内容。');
    if (text.length > 12000) throw new Error('剪贴板文字过长，请分段复制。');
    return text;
  });
  ipcMain.handle('ai:paste-translate', async event => {
    requirePanel(event);
    const text = clipboard.readText();
    if (!text.trim()) throw new Error('剪贴板里还没有文字，请先复制内容。');
    if (text.length > 12000) throw new Error('剪贴板文字过长，请分段复制。');
    state.mode = 'translate';
    state.translateDraft = text.trim();
    publish();
    return send({ mode: 'translate', direction: state.direction, text: text.trim() });
  });
  ipcMain.handle('ai:ask-about-translation', event => {
    requirePanel(event);
    if (state.busy) throw new Error('请先停止当前请求。');
    if (!state.source && !state.output) throw new Error('当前没有可追问的译文。');
    const contextText = `原文：\n${state.source}\n\n译文：\n${state.output}`;
    state.mode = 'chat';
    state.error = '';
    state.messages = [
      { role: 'user', content: contextText },
      { role: 'assistant', content: '已载入上面的原文与译文，想让我解释哪部分语法、术语，还是帮你换一种更自然的表达？' },
    ];
    state.chatDraft = '';
    state.focusSeq += 1;
    publish();
  });
  ipcMain.handle('ai:copy', (event, text) => {
    requirePanel(event);
    if (typeof text !== 'string' || text.length > 40000) throw new Error('内容格式错误。');
    clipboard.writeText(text);
  });
  ipcMain.handle('ai:permission', async event => {
    requirePanel(event);
    if (process.platform !== 'darwin') return;
    systemPreferences.isTrustedAccessibilityClient(true);
    await shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility');
    publish();
  });
  ipcMain.handle('ai:test', async event => {
    requirePanel(event);
    if (state.busy) throw new Error('请先停止当前请求。');
    await ready;
    const id = ++generation;
    controller = new AbortController();
    const activeController = controller;
    state.busy = true;
    state.error = '';
    publish();
    try {
      const key = await vault.getKey();
      if (id !== generation) throw new Error('已停止生成。');
      await requestCompletion({
        key,
        model: vault.status().model,
        signal: activeController.signal,
        request: { mode: 'chat', text: '请只回复 OK。' },
      });
      return { ok: true, message: '连接成功，可以开始翻译和问答。' };
    } finally {
      if (id === generation) {
        state.busy = false;
        controller = null;
        publish();
      }
    }
  });

  translateShortcutRegistered = globalShortcut.register(TRANSLATE_SHORTCUT, () => {
    translateSelection().catch(() => {
      state.error = '无法读取所选文字，请复制后点击「粘贴并翻译」。';
      open('translate');
    });
  });
  chatShortcutRegistered = globalShortcut.register(CHAT_SHORTCUT, () => {
    toggleChat();
  });

  return {
    open,
    translateSelection,
    menuItems: () => [
      { label: '智能划词翻译', accelerator: TRANSLATE_SHORTCUT, registerAccelerator: false, click: () => translateSelection().catch(() => {}) },
      { label: 'AI 快捷问答…', accelerator: CHAT_SHORTCUT, registerAccelerator: false, click: () => open('chat') },
      { type: 'separator' },
    ],
    reposition: () => {
      if (panel && !panel.isDestroyed() && !customBounds) panel.setBounds(bounds());
    },
    dispose: () => {
      cancel();
      clearTimeout(publishHandle);
      globalShortcut.unregister(TRANSLATE_SHORTCUT);
      globalShortcut.unregister(CHAT_SHORTCUT);
    },
  };
}

module.exports = { createDesktopAI };
