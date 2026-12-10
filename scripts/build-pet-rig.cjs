// Offline rig cutter. Run: npx electron scripts/build-pet-rig.cjs
// Opens a hidden BrowserWindow; pet-rig/build.js does canvas cutting and
// writes apps/desktop/renderer/assets/rig/* plus a contact sheet in /tmp.
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

app.disableHardwareAcceleration();
app.whenReady().then(() => {
  const win = new BrowserWindow({
    show: false,
    webPreferences: { nodeIntegration: true, contextIsolation: false },
  });
  ipcMain.once('rig-done', (event, contactDataUrl) => {
    const dir = '/tmp/petshots';
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'rig-contact.png'),
      Buffer.from(contactDataUrl.split(',')[1], 'base64'));
    app.exit(0);
  });
  ipcMain.once('rig-error', (event, message) => {
    console.error('rig build failed:', message);
    app.exit(1);
  });
  win.loadFile(path.join(__dirname, 'pet-rig', 'build.html'));
});
