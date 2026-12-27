// Draws the app icons. Run with: npx electron scripts/make-icons.cjs
const { app, BrowserWindow } = require('electron');
const { writeFileSync } = require('node:fs');
const { join } = require('node:path');

const cat = `<path d="M-22-3-21-29-4-17ZM22-3 21-29 4-17Z" fill="#BFC3C0"/><ellipse rx="25" ry="20" fill="#F4F1EA"/>
<circle cx="-10" cy="-1" r="3.400" fill="#1C2A2E"/><circle cx="10" cy="-1" r="3.400" fill="#1C2A2E"/><path d="M-3.500 7H3.500L0 10.500Z" fill="#D9776C"/>`;

async function draw(size, name, inner) {
  const win = new BrowserWindow({ width: size, height: size, useContentSize: true, frame: false, transparent: true, show: false, webPreferences: { offscreen: true } });
  await win.loadURL('data:text/html,' + encodeURIComponent(`<body style="margin:0"><svg width="${size}" height="${size}" viewBox="-50 -50 100 100" style="display:block">${inner}</svg>`));
  await new Promise((r) => setTimeout(r, 300));
  const image = (await win.webContents.capturePage()).resize({ width: size, height: size });
  writeFileSync(join(__dirname, '../resources', name), image.toPNG());
  win.destroy();
}

app.on('window-all-closed', () => {});
app.whenReady().then(async () => {
  await draw(512, 'icon.png', `<rect x="-48" y="-48" width="96" height="96" rx="22" fill="#19454D"/><circle r="38" fill="none" stroke="#3F6B71" stroke-width="5"/><path d="M0-38A38 38 0 1 1-38 0" fill="none" stroke="#8FE3BD" stroke-width="5" stroke-linecap="round"/><g transform="translate(0 6)">${cat}</g>`);
  await draw(32, 'tray.png', `<g transform="translate(0 8) scale(1.750)">${cat}</g>`);
  app.quit();
});
