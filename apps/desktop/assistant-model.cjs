const { ENDPOINT, statusError } = require('./ai-client.cjs');
const { PROD_WEB_URL } = require('./config.cjs');
const { modelId: localId } = require('./local-model.cjs');

function selection(model) {
  return {
    model: model === 'deepseek-v4-pro' ? model : 'deepseek-flash',
    thinkingMode: model === 'deepseek-reasoner' ? 'deep' : 'fast',
  };
}

function payload(input, config) {
  if (input?.model !== config.model || input.deep !== (config.thinkingMode === 'deep') ||
      typeof input.json !== 'boolean' || typeof input.tag !== 'string' || !/^[a-f0-9]{64}$/.test(input.tag) ||
      !Number.isInteger(input.limit) || input.limit < 1 || input.limit > 3200 ||
      !Array.isArray(input.messages) || input.messages.length < 2 || input.messages.length > 36 ||
      input.messages[0]?.role !== 'system' || input.messages.at(-1)?.role !== 'user') return null;
  let size = 0;
  const messages = [];
  for (const item of input.messages) {
    if (!['user', 'assistant', 'system'].includes(item?.role) || typeof item.content !== 'string' ||
        (messages.length && item.role === 'system')) return null;
    size += item.content.length;
    if (size > 160000) return null;
    messages.push({ role: item.role, content: item.content });
  }
  return {
    messages, model: config.model, max_tokens: input.deep ? 8192 : input.limit,
    thinking: { type: input.deep ? 'enabled' : 'disabled' },
    ...(input.deep ? { reasoning_effort: 'high' } : {}),
    ...(input.json ? { response_format: { type: 'json_object' } } : {}),
  };
}

// A trusted main frame can opt into the installed local worker or the saved
// pet connection. It never supplies a path, URL, credential or system command.
function registerAssistantModel({ ipcMain, trustedMain, confirm, vault, ready, local, fetchImpl = fetch }) {
  let grant, opening = false, active, version = 0;
  const trusted = event => {
    try {
      return event.senderFrame === event.sender.mainFrame && !event.sender.isDestroyed() && trustedMain(event) &&
        new URL(event.senderFrame.url).origin === PROD_WEB_URL;
    } catch { return false; }
  };
  const revoke = () => {
    version++;
    active?.abort();
    if (grant) grant.sender.removeListener('did-start-navigation', onNavigation);
    grant = undefined;
  };
  const onNavigation = (_event, _url, inPlace, main) => {
    if (main && !inPlace) revoke();
  };
  const expired = { error: '桌面端模型授权已结束，请重新选择。' };
  ipcMain.handle('app:assistant-local-available', async event => {
    if (!trusted(event) || !local) return false;
    return local.available();
  });
  ipcMain.handle('app:assistant-model', async (event, enable) => {
    if (!trusted(event)) return { error: '桌宠模型仅支持 LifeOS 线上主窗口。' };
    if (enable === false) { revoke(); return {}; }
    if ((enable !== true && enable !== 'local') || opening || active) return { error: '请先完成当前连接。' };
    revoke();
    const current = version;
    opening = true;
    try {
      let config;
      if (enable === 'local') {
        if (!local || !await local.available()) return { error: '没有找到可用的本机模型。' };
        config = { model: localId, thinkingMode: 'fast' };
      } else {
        await ready;
        if (!vault.status().configured) return { error: '请先在桌宠快捷问答的齿轮中设置 DeepSeek。' };
        config = selection(vault.status().model);
        if (!await confirm(config.model)) return {};
      }
      if (version !== current || !trusted(event)) return {};
      grant = { frame: event.senderFrame, sender: event.sender, config, remaining: 40, until: Date.now() + 1800000 };
      event.sender.on('did-start-navigation', onNavigation);
      return { config };
    } catch { return { error: '暂时不能启用桌面端模型。' }; }
    finally { opening = false; }
  });
  ipcMain.handle('app:assistant-complete', async (event, input) => {
    const permission = grant;
    if (!trusted(event) || !permission || permission.frame !== event.senderFrame ||
        Date.now() >= permission.until || permission.remaining <= 0) return expired;
    if (active) return { error: '模型正在处理问题，请稍后再试。' };
    const body = payload(input, permission.config);
    if (!body) return { error: '问题或资料过长，或模型配置已变化，请缩小范围后重新连接。' };
    const stop = new AbortController();
    active = stop;
    const onDevice = permission.config.model === localId;
    const timeout = setTimeout(() => stop.abort(), onDevice ? 125000 : input.deep ? 75000 : 30000);
    try {
      if (onDevice) {
        permission.remaining--;
        const result = await local.complete(body, stop.signal);
        if (grant !== permission || !trusted(event)) return expired;
        if (stop.signal.aborted) return { error: '本机模型超时，请缩短问题后重试。' };
        if (result.error) return { error: result.error };
        if (typeof result.content !== 'string' || !result.content.trim() || result.content.length > 24000) {
          return { error: '本机模型没有返回有效文字，请重试。' };
        }
        return { answer: { tag: input.tag, content: result.content.trim() } };
      }
      const key = await vault.getKey();
      if (grant !== permission || !trusted(event)) return expired;
      permission.remaining--;
      const response = await fetchImpl(ENDPOINT, {
        method: 'POST', redirect: 'error', signal: stop.signal, cache: 'no-store',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
        body: JSON.stringify(body),
      });
      if (!response.ok) return { error: statusError(response.status) };
      const choice = (await response.json())?.choices?.[0];
      if (permission !== grant || !trusted(event)) return expired;
      if (choice?.finish_reason === 'length') return { error: '桌宠回复达到上限，请缩小问题范围。' };
      const text = choice?.message?.content;
      if (typeof text !== 'string' || !text.trim() || text.length > 24000) return { error: '桌宠模型没有返回有效文字，请重试。' };
      return { answer: { tag: input.tag, content: text.trim() } };
    } catch {
      if (grant !== permission) return expired;
      if (onDevice) return { error: '本机模型运行中断，请重新选择。' };
      return { error: stop.signal.aborted ? '桌宠模型超时，请重试。' : '无法连接桌宠模型，请检查本机网络和连接设置。' };
    } finally {
      clearTimeout(timeout);
      active = undefined;
    }
  });
  return revoke;
}

module.exports = { registerAssistantModel };
