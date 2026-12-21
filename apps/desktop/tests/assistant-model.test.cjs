const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { registerAssistantModel } = require('../assistant-model.cjs');
const { PROD_WEB_URL } = require('../config.cjs');

const prompt = {
  tag: '2'.repeat(64), json: true, deep: false, limit: 3200, model: 'deepseek-flash',
  messages: [{ role: 'system', content: 'JSON' }, { role: 'user', content: '核对合成笔记' }],
};

function setup({ confirm = async () => true, request, model = 'deepseek-flash' } = {}) {
  let reads = 0;
  const sender = new EventEmitter();
  const senderFrame = { url: PROD_WEB_URL + '/notes' };
  sender.isDestroyed = () => false;
  sender.mainFrame = senderFrame;
  const event = { sender, senderFrame };
  const ipc = {};
  const revoke = registerAssistantModel({
    ipcMain: { handle: (key, fn) => { ipc[key] = fn; } },
    trustedMain: e => e.sender === sender, confirm, ready: Promise.resolve(),
    vault: { status: () => ({ configured: true, model }), getKey: async () => { reads++; return 'private-test-value'; } },
    fetchImpl: request ?? (async () => new Response('provider internal', { status: 401 })),
  });
  return {
    event, sender, revoke, reads: () => reads,
    enable: (value = true, e = event) => ipc['app:assistant-model'](e, value),
    ask: (p = prompt, e = event) => ipc['app:assistant-complete'](e, p),
  };
}

test('desktop model requires foreground product consent and a trusted production main frame', async () => {
  const a = setup({ confirm: async () => false });
  assert((await a.ask()).error);
  assert.deepEqual(await a.enable(), {});
  assert((await a.ask()).error);
  const subframe = { ...a.event, senderFrame: { ...a.event.senderFrame } };
  assert((await a.enable(true, subframe)).error);
  a.event.senderFrame.url = 'https://example.invalid/';
  assert((await a.enable()).error);
  assert.equal(a.reads(), 0);
});

test('desktop model only sends the selected model to DeepSeek and returns just the response text', async () => {
  let called;
  const a = setup({ request: async (url, init) => {
    called = { url, init };
    return Response.json({ choices: [{ message: { content: '  {"answer":"OK"}  ', reasoning_content: 'private' } }] });
  } });
  const result = await a.enable();
  assert.deepEqual(result, { config: { model: prompt.model, thinkingMode: 'fast' } });
  assert.deepEqual(await a.ask({ ...prompt, endpoint: 'https://example.invalid/', top_p: 0.5 }),
    { answer: { tag: prompt.tag, content: '{"answer":"OK"}' } });
  assert.equal(called.url, 'https://api.deepseek.com/chat/completions');
  assert.equal(called.init.redirect, 'error');
  assert.equal(called.init.headers.Authorization, 'Bearer private-test-value');
  const body = JSON.parse(called.init.body);
  assert.equal(body.response_format.type, 'json_object');
  assert.equal(body.model, prompt.model);
  assert.equal(body.thinking.type, 'disabled');
  assert.equal(body.top_p, undefined);
  assert.equal(body.endpoint, undefined);
  assert.equal(body.max_tokens, prompt.limit);
  await a.enable(false);
  assert((await a.ask()).error);
  assert.equal(a.reads(), 1);
});

test('desktop model rejects changed parameters and drops permission on navigation', async () => {
  const a = setup();
  await a.enable();
  for (const patch of [
    { deep: true }, { limit: 8192 }, { model: 'deepseek-v4-pro' }, { tag: 'x' },
    { messages: [...prompt.messages, ...prompt.messages] },
    { messages: [...prompt.messages, { role: 'user', content: 'x'.repeat(160000) }] },
  ]) assert((await a.ask({ ...prompt, ...patch })).error);
  a.sender.emit('did-start-navigation', {}, PROD_WEB_URL, false, true);
  assert((await a.ask()).error);
  assert.equal(a.reads(), 0);
  assert.equal(a.sender.listenerCount('did-start-navigation'), 0);
});

test('desktop model hides raw upstream errors and cancels in-flight generation', async () => {
  const failed = setup();
  await failed.enable();
  const { error } = await failed.ask();
  assert.match(error, /密钥无效/);
  assert.doesNotMatch(error, /private|internal/);
  const a = setup({ request: async (_, options) => new Promise((_, reject) => {
    options.signal.addEventListener('abort', () => reject(new Error('do not reveal')));
  }) });
  await a.enable();
  const running = a.ask();
  await new Promise(resolve => setImmediate(resolve));
  assert((await a.ask()).error);
  a.revoke();
  assert.match((await running).error, /已结束/);
  assert.equal(a.reads(), 1);
});
