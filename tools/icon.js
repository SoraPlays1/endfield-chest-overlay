// Draws icon.ico from the app's own chest icon. Run: npx electron tools/icon.js
const { app, BrowserWindow } = require('electron'), fs = require('fs'), os = require('os'), path = require('path'), SIZES = [256, 64, 48, 32, 16];
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-icon-')));
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false }); await w.loadURL('about:blank'); await w.webContents.executeJavaScript(fs.readFileSync(path.join(__dirname, '../icons.js'), 'utf8').replace(/^if \(typeof module.*$/m, '') + ';window.drawIcon = drawIcon; 0');
  const png = []; for (const s of SIZES) png.push(Buffer.from((await w.webContents.executeJavaScript(`(() => { const c = document.createElement('canvas'); c.width = c.height = ${s}; const g = c.getContext('2d'); g.fillStyle = '#12130c'; g.beginPath(); g.roundRect(0, 0, ${s}, ${s}, ${s} * 0.2); g.fill(); drawIcon(g, 'Gorgeous Chest', ${s} / 2, ${s} / 2, ${s} * 0.74); return c.toDataURL('image/png'); })()`)).split(',')[1], 'base64'));
  const head = Buffer.alloc(6 + 16 * png.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(png.length, 4); let at = head.length;
  png.forEach((p, i) => { const o = 6 + 16 * i; head[o] = head[o + 1] = SIZES[i] % 256; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(p.length, o + 8); head.writeUInt32LE(at, o + 12); at += p.length; });
  fs.writeFileSync(path.join(__dirname, '../icon.ico'), Buffer.concat([head, ...png])); console.log('icon.ico', at, 'bytes'); app.exit(0);
});
