// Makes the download: dist/<name>-<version>-windows.zip. Run: npm run pack
// Only the files named here go in, so nothing that belongs to a player (progress, pictures, sign-ins) can slip through.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFileSync } = require('child_process');
const root = path.join(__dirname, '..'), pkg = require('../package.json'), electron = path.join(root, 'node_modules/electron/dist'), name = pkg.productName, dist = path.join(root, 'dist'), out = path.join(dist, name), sys = path.join(process.env.SystemRoot, 'System32');
const FILES = ['main.js', 'core.js', 'guide.js', 'solve.js', 'icons.js', 'keys.js', 'parts.js', 'locate.js', 'sync.js', 'website.js', 'update.js', 'update.ps1', 'counter.js', 'ground.js', 'route.js', 'route-worker.js', 'travel.js', 'check.js', 'preload.js', 'control.html', 'hud.html', 'full.html', 'capture.html', 'ocr.ps1', 'icon.ico', 'data/chests.json', 'data/aurylenes.json', 'data/solutions.json', 'data/areas.json', 'data/tiles.json', 'data/teleports.json', 'data/ground.bin'];
if (!fs.existsSync(path.join(electron, 'electron.exe'))) execFileSync(process.execPath, [path.join(root, 'node_modules/electron/install.js')], { stdio: 'inherit' }); // a fresh copy fetches Electron only when it is first needed
fs.rmSync(dist, { recursive: true, force: true }); fs.cpSync(electron, out, { recursive: true });
fs.renameSync(path.join(out, 'electron.exe'), path.join(out, name + '.exe')); fs.rmSync(path.join(out, 'resources/default_app.asar'), { force: true });
fs.renameSync(path.join(out, 'LICENSE'), path.join(out, 'LICENSE.electron.txt'));
const to = path.join(out, 'resources/app'); for (const f of FILES) { fs.mkdirSync(path.dirname(path.join(to, f)), { recursive: true }); fs.copyFileSync(path.join(root, f), path.join(to, f)); }
fs.writeFileSync(path.join(to, 'package.json'), JSON.stringify({ name: pkg.name, productName: name, version: pkg.version, main: pkg.main }, null, 1));
// Every file the app asks for must be in the list.
for (const f of FILES.filter(f => /\.(js|html)$/.test(f))) for (const [, a] of fs.readFileSync(path.join(root, f), 'utf8').matchAll(/(?:require\('\.\/|<script src="|__dirname, ')([\w./-]+)/g)) if (!/^(tiles|progress|\.session|data\/site-ticks-backup\.txt)$/.test(a) && !FILES.some(x => x === a || x === a + '.js' || x === a + '.json')) throw new Error(`${f} needs ${a}, which is not packed`);
console.log(execFileSync(path.join(sys, 'WindowsPowerShell/v1.0/powershell.exe'), ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'exe-info.ps1'), '-Exe', path.join(out, name + '.exe'), '-Icon', path.join(root, 'icon.ico'), '-Name', name, '-Version', pkg.version], { encoding: 'utf8' }).trim());
const zip = path.join(dist, `${name.replace(/ /g, '-')}-${pkg.version}-windows.zip`); execFileSync(path.join(sys, 'tar.exe'), ['-a', '-c', '-f', zip, '-C', dist, name]);
console.log(path.basename(zip), (fs.statSync(zip).size / 1048576).toFixed(0) + ' MB', 'sha256 ' + crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex'));
