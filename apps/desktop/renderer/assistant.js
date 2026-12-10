const api = window.petAI;
const $ = selector => document.querySelector(selector);

let current = null;
let lastMode = null;
let lastTranslateDraft = null;
let lastFocusSeq = -1;
let lastOutput = null;
let connectionBusy = false;

const CHAT_STARTERS = [
  { label: '润色表达', prompt: '请帮我把下面这段话润色得更自然清晰：\n' },
  { label: '总结重点', prompt: '请帮我用 3 条要点总结下面这段内容：\n' },
  { label: '解释概念', prompt: '请用通俗易懂的话解释一下：' },
];

function errorMessage(error) {
  return String(error?.message || '操作未完成，请重试。')
    .replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '');
}

function showError(error) {
  $('#status-line').textContent = errorMessage(error);
  $('#status-line').dataset.error = 'true';
}

function flashCopied(button, label) {
  button.textContent = '已复制 ✓';
  clearTimeout(button._copyTimer);
  button._copyTimer = setTimeout(() => { button.textContent = label; }, 1500);
}

function updateCount() {
  const len = $('#prompt').value.length;
  $('#count').textContent = len > 0 ? `${len} / 12000` : '';
}

function copyButton(text) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'text-button';
  button.textContent = '复制';
  button.onclick = () => api.copy(text).then(() => flashCopied(button, '复制')).catch(showError);
  return button;
}

function renderEmptyActions(translation, state) {
  const host = $('#empty-actions');
  const fragment = document.createDocumentFragment();
  if (translation) {
    const pasteBtn = document.createElement('button');
    pasteBtn.type = 'button';
    pasteBtn.className = 'chip-btn';
    pasteBtn.textContent = '一键翻译剪贴板 ↗';
    pasteBtn.disabled = state.busy;
    pasteBtn.onclick = () => api.pasteAndTranslate().catch(showError);
    fragment.append(pasteBtn);
  } else {
    for (const starter of CHAT_STARTERS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip-btn';
      btn.textContent = starter.label;
      btn.disabled = state.busy;
      btn.onclick = () => {
        const input = $('#prompt');
        input.value = starter.prompt;
        updateCount();
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      };
      fragment.append(btn);
    }
  }
  host.replaceChildren(fragment);
}

function render(state) {
  current = state;
  const translation = state.mode === 'translate';
  const modeChanged = lastMode !== state.mode;
  if (modeChanged) {
    $('#prompt').value = state.draft || '';
    lastMode = state.mode;
    lastTranslateDraft = translation ? state.translateDraft : lastTranslateDraft;
    lastOutput = null;
  } else if (translation && lastTranslateDraft !== state.translateDraft) {
    $('#prompt').value = state.translateDraft || '';
    lastTranslateDraft = state.translateDraft;
  }

  $('#translate-tab').setAttribute('aria-pressed', String(translation));
  $('#chat-tab').setAttribute('aria-pressed', String(!translation));
  $('#pin-toggle').setAttribute('aria-pressed', String(!!state.pinned));
  $('#pin-toggle').textContent = state.pinned ? '已置顶' : '置顶';

  $('#translate-bar').hidden = !translation;
  for (const btn of document.querySelectorAll('[data-dir]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.dir === (state.direction || 'auto')));
    btn.disabled = state.busy;
  }

  $('#input-label').textContent = translation ? '待翻译原文' : '想问小伴什么？';
  $('#prompt').placeholder = translation
    ? '输入或粘贴文字，按 Enter 立即翻译（Shift+Enter 换行）'
    : '输入问题，按 Enter 发送（Shift+Enter 换行）';
  $('#paste').textContent = translation ? '粘贴并翻译' : '粘贴';
  $('#clear').textContent = translation ? '清空' : '新对话';
  $('#submit').textContent = translation ? '翻译 ↵' : '发送 ↵';

  $('#permission').hidden = !translation || !state.selectionSupported || state.accessibility;
  const shortcutNotice = [];
  if (!state.shortcutRegistered) shortcutNotice.push(`划词快捷键 ${state.shortcut} 被占用，可直接使用「粘贴并翻译」`);
  if (!state.chatShortcutRegistered) shortcutNotice.push(`问答快捷键 ${state.chatShortcut} 被占用`);
  $('#shortcut-status').textContent = shortcutNotice.join(' · ');
  $('#shortcut-status').hidden = shortcutNotice.length === 0;

  $('#connection-dot').dataset.ready = String(state.connection.configured);
  $('#connection-status').textContent = state.connection.configured ? '已连接' : '未配置';
  if (!connectionBusy) $('#model').value = state.connection.model;
  if (!state.connection.configured) $('#connection').open = true;
  $('#api-key').placeholder = state.connection.configured
    ? '已加密保存；留空保留现有密钥'
    : '粘贴 DeepSeek API Key（sk-...）';

  $('#translation').hidden = !translation || !state.output;
  $('#chat-messages').hidden = translation;
  $('#empty').hidden = translation ? !!state.output : state.messages.length > 0;
  if (translation) {
    $('#empty-title').textContent = `选中文字按 ${state.shortcut} 即刻互译`;
    $('#empty-description').textContent = state.hint || '支持中英自动双向互译，也可直接一键翻译剪贴板。';
    const dirLabel = state.direction === 'zh2en' ? '英文译文' : state.direction === 'en2zh' ? '中文译文' : '译文结果';
    $('#translation-label').textContent = dirLabel;
    $('#translation-text').textContent = state.output;
  } else {
    $('#empty-title').textContent = `随时按 ${state.chatShortcut || '⌘⌥A'} 唤起小伴问答`;
    $('#empty-description').textContent = '支持多轮追问、解释概念、润色与总结 · 按 Esc 快速收起。';
    const fragment = document.createDocumentFragment();
    for (const message of state.messages) {
      const item = document.createElement('article');
      item.className = 'chat-message';
      item.dataset.role = message.role;
      const heading = document.createElement('header');
      heading.textContent = message.role === 'user' ? '你' : '小伴';
      if (message.role === 'assistant' && message.content) heading.append(copyButton(message.content));
      const prose = document.createElement('div');
      prose.className = 'prose';
      prose.textContent = message.content || (message.pending ? '正在想一想…' : '');
      item.append(heading, prose);
      fragment.append(item);
    }
    $('#chat-messages').replaceChildren(fragment);
  }
  renderEmptyActions(translation, state);

  const output = translation ? state.output : state.messages.at(-1)?.content;
  if (lastOutput !== output) {
    $('#answers').scrollTop = $('#answers').scrollHeight;
    lastOutput = output;
  }

  $('#status-line').textContent = state.error || (state.busy ? '小伴正在思考生成中…（按 Esc 可停止）' : '');
  $('#status-line').dataset.error = String(!!state.error);

  for (const selector of ['#translate-tab', '#chat-tab', '#submit', '#paste', '#clear', '#ask-translation']) {
    const el = $(selector);
    if (el) el.disabled = state.busy;
  }
  $('#cancel').hidden = !state.busy;
  $('#submit').hidden = state.busy;
  if (!connectionBusy) {
    for (const selector of ['#save-key', '#test-key', '#forget-key']) {
      $(selector).disabled = state.busy;
    }
  }
  updateCount();

  if (state.focusSeq !== lastFocusSeq) {
    lastFocusSeq = state.focusSeq;
    if (state.connection.configured && !$('#connection').open) {
      requestAnimationFrame(() => $('#prompt')?.focus());
    }
  }
}

api.onState(render);
api.read().then(render).catch(showError);

$('#prompt').oninput = updateCount;

$('#composer').onsubmit = async event => {
  event.preventDefault();
  if (!current || current.busy) return;
  const text = $('#prompt').value.trim();
  if (!text) {
    $('#prompt').focus();
    return;
  }
  const activeMode = current.mode;
  const previousValue = $('#prompt').value;
  if (activeMode === 'chat') {
    $('#prompt').value = '';
    updateCount();
  }
  try {
    await api.send({ mode: activeMode, direction: current.direction, text });
    if (activeMode === 'chat' && current?.error) {
      $('#prompt').value = previousValue;
      updateCount();
    }
  } catch (error) {
    if (activeMode === 'chat') {
      $('#prompt').value = previousValue;
      updateCount();
    }
    showError(error);
  }
};

// Enter submits immediately (safe with Chinese IME composition); Shift+Enter inserts a newline.
$('#prompt').onkeydown = event => {
  if (event.isComposing || event.keyCode === 229) return;
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    $('#composer').requestSubmit();
  }
};

window.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    if ($('#connection').open) {
      $('#connection').open = false;
      return;
    }
    if (current?.busy) {
      api.cancel().catch(showError);
    } else {
      api.hide().catch(() => {});
    }
  }
});

$('#cancel').onclick = () => api.cancel().catch(showError);
$('#clear').onclick = () => api.clear().then(() => { $('#prompt').value = ''; updateCount(); $('#prompt').focus(); }).catch(showError);

$('#paste').onclick = () => {
  if (current?.mode === 'translate') {
    api.pasteAndTranslate().catch(showError);
  } else {
    api.paste().then(text => {
      const input = $('#prompt');
      input.value = input.value ? `${input.value}\n${text}` : text;
      updateCount();
      input.focus();
    }).catch(showError);
  }
};

$('#copy-translation').onclick = () => {
  if (!current?.output) return;
  api.copy(current.output).then(() => flashCopied($('#copy-translation'), '复制译文')).catch(showError);
};

$('#ask-translation').onclick = () => api.askAboutTranslation().catch(showError);
$('#pin-toggle').onclick = () => api.setPinned(!current?.pinned).catch(showError);

for (const button of document.querySelectorAll('[data-mode]')) {
  button.onclick = () => api.mode(button.dataset.mode, $('#prompt').value).catch(showError);
}

for (const button of document.querySelectorAll('[data-dir]')) {
  button.onclick = () => {
    const dir = button.dataset.dir;
    api.setDirection(dir).then(() => {
      // If user already has source text in translate mode, re-translate immediately in the new direction!
      const text = $('#prompt').value.trim();
      if (current?.mode === 'translate' && text && current.output && !current.busy) {
        return api.send({ mode: 'translate', direction: dir, text });
      }
    }).catch(showError);
  };
}

$('#permission').onclick = () => api.permission().catch(showError);

function lockConnection(value) {
  connectionBusy = value;
  for (const selector of ['#save-key', '#test-key', '#forget-key']) $(selector).disabled = value;
}

$('#connection-form').onsubmit = async event => {
  event.preventDefault();
  lockConnection(true);
  $('#connection-message').textContent = '正在加密保存…';
  const key = $('#api-key').value;
  $('#api-key').value = '';
  try {
    await api.saveConnection({ key, model: $('#model').value });
    $('#connection-message').textContent = '已加密保存，可以立即开始翻译或问答。';
    $('#connection').open = false;
    $('#prompt').focus();
  } catch (error) {
    $('#connection-message').textContent = errorMessage(error);
  } finally {
    lockConnection(false);
  }
};

$('#test-key').onclick = async () => {
  lockConnection(true);
  $('#connection-message').textContent = '正在测试连接…';
  try {
    const result = await api.testConnection();
    $('#connection-message').textContent = result.message;
  } catch (error) {
    $('#connection-message').textContent = errorMessage(error);
  } finally {
    lockConnection(false);
  }
};

$('#forget-key').onclick = async () => {
  if (!confirm('移除这台电脑保存的 DeepSeek 密钥？')) return;
  lockConnection(true);
  try {
    await api.forgetKey();
    $('#connection-message').textContent = '本机密钥已移除。';
  } catch (error) {
    $('#connection-message').textContent = errorMessage(error);
  } finally {
    lockConnection(false);
  }
};
