const api = window.petAI;
const $ = selector => document.querySelector(selector);

let current = null;
let showSetup = false;
let lastFocusSeq = -1;
let resizeQueued = false;

function errorMessage(error) {
  return String(error?.message || '请求未完成，请重试')
    .replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '');
}

function syncHeight() {
  if (resizeQueued) return;
  resizeQueued = true;
  requestAnimationFrame(() => {
    resizeQueued = false;
    const wrap = $('#bubble-wrap');
    if (!wrap) return;
    const h = Math.ceil(wrap.getBoundingClientRect().height);
    if (h > 40) api.resize(h).catch(() => {});
  });
}

function autoSizeTextarea() {
  const el = $('#prompt');
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${Math.min(92, Math.max(34, el.scrollHeight))}px`;
  updateAssistantButton();
  syncHeight();
}

function updateAssistantButton() {
  const draft = !$('#chat-view').hidden && $('#prompt').value.trim();
  $('#assistant-label').textContent = draft ? '知识库与应用操作 · 带入草稿' : '知识库与应用操作';
  $('#lifeos-assistant').title = draft ? '将当前问题填入 LifeOS，核对后手动发送' : '在 LifeOS 主窗口打开猫猫问答';
}

function flashCopied(btn) {
  btn.textContent = '已复制';
  clearTimeout(btn._t);
  btn._t = setTimeout(() => { btn.textContent = '复制'; }, 1300);
}

function render(state) {
  current = state;
  const isTranslate = state.mode === 'translate';
  const configured = !!state.connection?.configured;
  const setupVisible = showSetup || (!configured && isTranslate);
  const appOnly = !configured && !isTranslate;

  $('#bubble-wrap').dataset.placement = state.placement || 'above';
  $('#bubble-tag').textContent = setupVisible
    ? '连接 DeepSeek'
    : isTranslate
      ? (state.busy ? '翻译中…' : '译文')
      : (appOnly ? 'LifeOS 助手' : state.busy ? '思考中…' : '小伴问答');

  $('#setup-form').hidden = !setupVisible;
  $('#translate-view').hidden = setupVisible || !isTranslate;
  $('#chat-view').hidden = setupVisible || isTranslate;
  $('#lifeos-assistant').hidden = isTranslate || state.busy;
  $('#prompt').placeholder = appOnly ? '查笔记、建任务、安排日程…' : '普通问答 · Enter 发送';
  $('#prompt').setAttribute('aria-label', appOnly ? '应用助手问题' : '普通问答');
  $('#send-btn').textContent = appOnly ? '↗' : '↵';
  $('#send-btn').title = appOnly ? '在主窗口核对草稿 (Enter)' : '发送普通问答 (Enter)';
  updateAssistantButton();

  if (!setupVisible && state.connection?.model) {
    $('#model').value = ['deepseek-chat', 'deepseek-v4-flash'].includes(state.connection.model)
      ? 'deepseek-flash' : state.connection.model;
  }

  const copyText = isTranslate ? state.output : state.answer;
  $('#copy-btn').hidden = setupVisible || !copyText;
  $('#clear-btn').hidden = setupVisible || isTranslate || !state.answer;

  if (isTranslate) {
    const outEl = $('#translate-output');
    if (state.output) {
      outEl.textContent = state.output;
      outEl.classList.remove('muted');
      $('#translate-actions').hidden = true;
    } else if (state.busy) {
      outEl.textContent = '正在翻译…';
      outEl.classList.add('muted');
      $('#translate-actions').hidden = true;
    } else {
      outEl.textContent = state.hint || '用鼠标拖选文字即可自动翻译，或点下方翻译剪贴板。';
      outEl.classList.add('muted');
      $('#translate-actions').hidden = false;
      $('#perm-btn').hidden = !state.selectionSupported || state.accessibility;
    }
    outEl.scrollTop = outEl.scrollHeight;
  } else {
    const hasAnswer = Boolean(state.answer || state.busy);
    $('#chat-answer-wrap').hidden = !hasAnswer;
    if (hasAnswer) {
      const ansEl = $('#chat-answer');
      ansEl.textContent = state.answer || '小伴正在想一想…';
      ansEl.classList.toggle('muted', !state.answer);
      ansEl.scrollTop = ansEl.scrollHeight;
    }
    $('#cancel-btn').hidden = !state.busy;
    $('#send-btn').hidden = state.busy;
  }

  $('#error-line').hidden = !state.error;
  $('#error-line').textContent = state.error || '';

  if (state.focusSeq !== lastFocusSeq) {
    lastFocusSeq = state.focusSeq;
    if (!setupVisible && !isTranslate) {
      requestAnimationFrame(() => $('#prompt')?.focus());
    } else if (setupVisible) {
      requestAnimationFrame(() => $('#api-key')?.focus());
    }
  }

  syncHeight();
}

const observer = new ResizeObserver(syncHeight);
observer.observe($('#bubble-wrap'));

api.onState(render);
api.read().then(render).catch(err => {
  $('#error-line').hidden = false;
  $('#error-line').textContent = errorMessage(err);
  syncHeight();
});

$('#prompt').oninput = autoSizeTextarea;

$('#lifeos-assistant').onclick = async () => {
  const button = $('#lifeos-assistant');
  const draft = $('#chat-view').hidden ? '' : $('#prompt').value.trim();
  button.disabled = true;
  try {
    const result = await api.openAssistant(draft);
    if (!result?.ok) throw new Error(result?.error || '未能打开 LifeOS，请重试。');
    if (draft && $('#prompt').value.trim() === draft) {
      $('#prompt').value = '';
      autoSizeTextarea();
    }
  } catch (err) {
    $('#error-line').hidden = false;
    $('#error-line').textContent = errorMessage(err);
    syncHeight();
  } finally {
    button.disabled = false;
  }
};

$('#ask-form').onsubmit = async event => {
  event.preventDefault();
  if (!current || current.busy) return;
  if (!current.connection?.configured) {
    $('#lifeos-assistant').click();
    return;
  }
  const text = $('#prompt').value.trim();
  if (!text) {
    $('#prompt').focus();
    return;
  }
  $('#prompt').value = '';
  autoSizeTextarea();
  try {
    await api.send({ mode: 'chat', text });
  } catch (err) {
    $('#error-line').hidden = false;
    $('#error-line').textContent = errorMessage(err);
    syncHeight();
  }
};

$('#prompt').onkeydown = event => {
  if (event.isComposing || event.keyCode === 229) return;
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    $('#ask-form').requestSubmit();
  }
};

window.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    if (showSetup && (current?.connection?.configured || current?.mode === 'chat')) {
      showSetup = false;
      render(current);
      return;
    }
    if (current?.busy) {
      api.cancel().catch(() => {});
    } else {
      api.hide().catch(() => {});
    }
  }
});

$('#close-btn').onclick = () => api.hide().catch(() => {});
$('#cancel-btn').onclick = () => api.cancel().catch(() => {});
$('#clear-btn').onclick = () => api.clear().then(() => { $('#prompt').value = ''; autoSizeTextarea(); $('#prompt').focus(); }).catch(() => {});

$('#copy-btn').onclick = () => {
  const text = current?.mode === 'translate' ? current.output : current?.answer;
  if (!text) return;
  api.copy(text).then(() => flashCopied($('#copy-btn'))).catch(() => {});
};

$('#config-btn').onclick = () => {
  showSetup = !showSetup;
  if (current) render(current);
  if (!$('#setup-form').hidden) $('#api-key').focus();
  else if (!$('#chat-view').hidden) $('#prompt').focus();
};

$('#paste-translate').onclick = () => {
  api.pasteAndTranslate().catch(err => {
    $('#error-line').hidden = false;
    $('#error-line').textContent = errorMessage(err);
    syncHeight();
  });
};

$('#perm-btn').onclick = () => api.permission().catch(() => {});

$('#setup-form').onsubmit = async event => {
  event.preventDefault();
  const key = $('#api-key').value.trim();
  $('#setup-msg').textContent = '保存中…';
  try {
    await api.saveConnection({ key, model: $('#model').value });
    $('#api-key').value = '';
    $('#setup-msg').textContent = '';
    showSetup = false;
    const fresh = await api.read();
    render(fresh);
  } catch (err) {
    $('#setup-msg').textContent = errorMessage(err);
    syncHeight();
  }
};
