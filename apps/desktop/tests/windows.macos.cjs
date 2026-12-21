// Run explicitly in a macOS GUI session: node --test apps/desktop/tests/windows.macos.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, writeFile, rm } = require('node:fs/promises');
const { createServer } = require('node:http');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright');
const { expect } = require('@playwright/test');

test('macOS keeps LifeOS in the Dock while companion panels change Spaces', {
  skip: process.platform !== 'darwin', timeout: 30000,
}, async t => {
  const profile = await mkdtemp(path.join(tmpdir(), 'lifeos-windows-'));
  const server = createServer((_, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><title>LifeOS 窗口测试</title>');
  });
  let client;
  t.after(async () => {
    await client?.close();
    server.close();
    await rm(profile, { recursive: true, force: true });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port;
  // The previous build could save the whole display, including the menu bar.
  await writeFile(path.join(profile, 'companion-v1.json'), JSON.stringify({
    mainBounds: { x: 0, y: 0, width: 1920, height: 1080 },
  }));
  // Keep the real window manager and IPC, without claiming shortcuts or watching selections.
  const entry = path.join(profile, 'entry.cjs');
  await writeFile(entry, `
    const { globalShortcut, systemPreferences } = require('electron');
    globalShortcut.register = () => false;
    systemPreferences.isTrustedAccessibilityClient = () => false;
    require(${JSON.stringify(require.resolve('../main.cjs'))});
  `);
  client = await electron.launch({
    args: [entry, '--user-data-dir=' + profile],
    env: { ...process.env, LIFEOS_PET_TEST_DATA: profile, LIFEOS_WEB_URL: url },
    timeout: 12000,
  });
  const getMain = () => client.windows().find(page => page.url().startsWith(url));
  await expect.poll(() => !!getMain()).toBe(true);
  const main = getMain();
  await main.waitForLoadState();
  const state = () => client.evaluate(({ app, BrowserWindow, screen }, url) => {
    const windows = BrowserWindow.getAllWindows();
    const primary = windows.find(w => w.webContents.getURL().startsWith(url));
    const pet = windows.find(w => w.webContents.getURL().endsWith('/renderer/index.html'));
    const bounds = primary.getBounds();
    const area = screen.getDisplayMatching(bounds).workArea;
    return {
      dock: app.dock.isVisible(),
      main: primary.isVisible(),
      mainAllSpaces: primary.isVisibleOnAllWorkspaces(),
      titleBar: bounds.y >= area.y && primary.getContentBounds().y > bounds.y,
      pet: pet?.isVisible(),
      petAllSpaces: pet?.isVisibleOnAllWorkspaces(),
    };
  }, url);
  const normal = { titleBar: true, dock: true, main: true, mainAllSpaces: false, pet: true, petAllSpaces: true };
  await main.evaluate(() => window.lifeosDesktop.showPet());
  await expect.poll(state).toEqual(normal);
  const primary = await client.browserWindow(main);
  await primary.evaluate(w => w.minimize());
  await expect.poll(() => primary.evaluate(w => w.isMinimized())).toBe(true);
  await client.evaluate(({ app }) => app.emit('activate'));
  await expect.poll(() => primary.evaluate(w => w.isMinimized())).toBe(false);
  await expect.poll(state).toEqual(normal);
  await main.evaluate(() => window.lifeosDesktop.syncCompanion({
    phase: 'work', status: 'paused', remainingMs: 600000, workMinutes: 25, restMinutes: 5,
  }));
  for (const allWorkspaces of [false, true]) {
    const config = await main.evaluate(value => window.lifeosDesktop.configurePet({ allWorkspaces: value }), allWorkspaces);
    assert.equal(config.allWorkspaces, allWorkspaces);
    await expect.poll(state).toEqual({ ...normal, petAllSpaces: allWorkspaces });
    const { timer } = await main.evaluate(() => window.lifeosDesktop.getCompanionState());
    assert.equal(timer.status, 'paused');
    assert.equal(timer.remainingMs, 600000);
  }
  await main.evaluate(() => window.lifeosDesktop.openPetSettings());
  await expect.poll(state).toEqual(normal);
  await main.evaluate(() => window.lifeosDesktop.openAI('chat'));
  await expect.poll(state).toEqual(normal);
  await primary.evaluate(w => w.close());
  await expect.poll(state).toEqual({ ...normal, main: false });
  // The main window receives an unsent draft without a desktop API key.
  await main.evaluate(() => {
    window.received = [];
    window.lifeosDesktop.onAssistantRequest(text => window.received.push(text));
    return window.lifeosDesktop.openAI('chat');
  });
  const bubble = () => client.windows().find(page => page.url().endsWith('/renderer/assistant.html'));
  await expect.poll(() => !!bubble()).toBe(true);
  const prompt = bubble().getByLabel('应用助手问题');
  await expect(prompt).toBeVisible();
  await expect(bubble().getByRole('button', { name: '知识库与应用操作' })).toBeVisible();
  await prompt.fill('看看知识库');
  await prompt.press('Enter');
  await expect.poll(() => main.evaluate(() => window.received)).toEqual(['看看知识库']);
  await expect.poll(state).toEqual(normal);
  await primary.evaluate(w => w.close());
  await expect.poll(state).toEqual({ ...normal, main: false });
  await client.evaluate(({ app }) => app.emit('activate'));
  await expect.poll(state).toEqual(normal);
});
