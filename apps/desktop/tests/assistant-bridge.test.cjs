const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createAssistantBridge } = require('../assistant-bridge.cjs');

function setup() {
  const ipcMain = new EventEmitter();
  const routes = [];
  const delivery = [];
  const frame = { url: 'https://lifeos.test', send: (...args) => delivery.push(args) };
  const sender = { mainFrame: frame, isDestroyed: () => false };
  const open = createAssistantBridge({
    ipcMain,
    trustedMain: event => event.sender === sender && event.senderFrame.url === 'https://lifeos.test',
    openMainWindow: route => routes.push(route),
  });
  const listen = (listening = true, senderFrame = frame, source = sender) =>
    ipcMain.emit('app:assistant-listen', { sender: source, senderFrame }, listening);
  return { open, routes, delivery, listen, sender, frame };
}

test('desktop request opens the account chat with the unsent question only', () => {
  const { open, listen, delivery, routes } = setup();
  listen();
  open('  阅读当前笔记  ');
  assert.deepEqual(routes, [undefined]);
  assert.deepEqual(delivery, [['app:assistant-open', '阅读当前笔记']]);
  assert.throws(() => open('字'.repeat(2001)), /2000/);
  assert.throws(() => open({ question: 'bad' }), /2000/);
  assert.equal(delivery.length, 1);
});

test('a login or startup delay only queues opening, never the question or a URL payload', () => {
  const { open, listen, delivery, routes } = setup();
  assert.throws(() => open('不应留在登录队列里'), /登录/);
  assert.deepEqual(routes, ['/notes']);
  listen();
  listen();
  assert.deepEqual(delivery, [['app:assistant-open', '']]);
  listen(false);
  open();
  assert.deepEqual(routes, ['/notes', '/notes']);
  assert.equal(delivery.length, 1);
});

test('the receiver must still be the trusted LifeOS top frame at delivery', () => {
  const { open, listen, delivery, frame, sender } = setup();
  listen(true, { ...frame });
  listen(true, frame, { ...sender });
  assert.throws(() => open('不要发到其他窗口'), /登录/);
  assert.equal(delivery.length, 0);
  listen();
  frame.url = 'https://other.test';
  assert.throws(() => open('不能发到其他站点'), /登录/);
  frame.url = 'https://lifeos.test';
  listen();
  sender.mainFrame = { ...frame };
  assert.throws(() => open('不能发给旧页面'), /登录/);
  assert.ok(delivery.every(([, text]) => text === ''));
});
