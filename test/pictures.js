// Draws every solution in the real panel and checks that nothing overlaps, falls outside or is cut off. Run: npm run pictures
const { app, BrowserWindow, protocol } = require('electron'), fs = require('fs'), os = require('os'), path = require('path');
const solutions = require('../data/solutions.json'), chests = require('../data/chests.json'), KEYS = require('../keys'), { Guide } = require('../guide'), { KINDS } = require('../icons');
const out = process.argv.find(a => a.startsWith('--out='))?.slice(6) || fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-pics-')); app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-pics-ud-')));
protocol.registerSchemesAsPrivileged([{ scheme: 'tile', privileges: { standard: true, supportFetchAPI: true, corsEnabled: true } }]);
let bad = 0; const check = (name, ok, extra = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${extra}`); }, wait = ms => new Promise(r => setTimeout(r, ms));
const show = Object.fromEntries(Object.keys(KINDS).map(k => [k, true]));
app.whenReady().then(async () => {
  const tiles = require('../data/tiles.json'); protocol.handle('tile', q => { const { host, pathname } = new URL(q.url), n = tiles[host].cells[pathname.slice(1).replace('/', ',')], f = n && path.join(__dirname, '../tiles', host, n); return f && fs.existsSync(f) ? new Response(fs.readFileSync(f), { headers: { 'content-type': 'image/webp', 'access-control-allow-origin': '*' } }) : new Response(null, { status: 404 }); });
  const w = new BrowserWindow({ width: 300, height: 372, frame: false, show: false, useContentSize: true, webPreferences: { preload: path.join(__dirname, '../preload.js'), backgroundThrottling: false, offscreen: true } }); await w.loadFile(path.join(__dirname, '../hud.html'));
  const js = c => w.webContents.executeJavaScript(c), base = { keys: KEYS.defaults(), show, zoom: 1.23, reader: 'ready', capturing: true, online: true, ageMs: 500, recent: [] };
  const state = (view, guide) => { w.webContents.send('state', { ...base, view, guide }); return wait(25); }, shot = async name => { await wait(180); fs.writeFileSync(path.join(out, name + '.png'), (await w.webContents.capturePage()).toPNG()); };
  const area = { name: 'The Hub', total: 107, found: 21, aurylenes: { total: 43, found: 3 }, kinds: {} }, type = new Map(chests.map(c => [c.id, c.type]));
  const wrong = { overlap: [], outside: [], cut: [] }, g = new Guide(solutions), first = {}; let pages = 0;
  for (const site of Object.values(g.sites).flat()) for (const [i, at] of site.pages.entries()) {
    const sol = site.list[at.n], me = { t: 1, map: site.map, x: site.x + 6, y: site.y ?? 0, z: site.z }; pages++;
    await state({ here: me, next: [], around: [], area }, { id: site.id, name: type.get(site.id) || null, note: '', isOpen: true, page: i, pages: site.pages.length, at, sol });
    const r = await js(`(() => { const p = $('pic'), f = $('full'), c = new OffscreenCanvas(900, 700).getContext('2d'); return { w: p.clientWidth, h: p.clientHeight, over: f.scrollHeight - f.clientHeight, under: f.getBoundingClientRect().bottom - $('how').getBoundingClientRect().bottom, boxes: drawSolution(c, s.guide.sol, s.guide.at, p.clientWidth, p.clientHeight) }; })()`), tag = `${sol.kind} ${site.key} ${i + 1}`;
    if (r.over > 0 || r.under < 0 || r.h < 100) wrong.cut.push(`${tag} (${r.over}, ${Math.round(r.under)}, picture ${r.h})`);
    for (const b of r.boxes) if (b.x < -1 || b.y < -1 || b.x + b.w > r.w + 1 || b.y + b.h > r.h + 1) wrong.outside.push(`${tag} ${b.name}`);
    r.boxes.forEach((a, n) => r.boxes.slice(n + 1).forEach(b => { if (a.name === 'slot' || b.name === 'slot') return; const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); if (ox > 2.5 && oy > 2.5) wrong.overlap.push(`${tag} ${a.name}+${b.name} ${ox.toFixed(0)}x${oy.toFixed(0)}`); }));
    if (!first[sol.kind] || (sol.kind === 'pillar' && i === 3)) { first[sol.kind] = 1; await shot(`${sol.kind}${sol.kind === 'pillar' && i ? '-later' : ''}`); await state({ here: me, next: [], around: [], area }, { id: site.id, name: type.get(site.id) || null, note: '', isOpen: false, page: 0, pages: site.pages.length, at, sol }); await shot(`${sol.kind}-small`); }
  }
  for (const [k, list] of Object.entries(wrong)) check({ overlap: 'nothing overlaps', outside: 'nothing falls outside', cut: 'no text is cut off' }[k] + ` on ${pages} pages`, !list.length, list.length ? `${list.length}: ${list.slice(0, 14).join('; ')}` : '');
  // the map with every kind on it, on a real piece of the map
  const here = { t: 2, map: 'map01', x: -470, y: 100, z: -360 }, kinds = Object.keys(KINDS), around = kinds.map((type, i) => ({ x: here.x - 44 + (i % 5) * 22, z: here.z + 26 - 34 * Math.floor(i / 5), id: 'k' + i, type: type === 'Ticks' ? 'Basic Chest' : type, found: type === 'Ticks', answer: type === 'Sealed Crate' }));
  const next = ['Aurylene', 'Gear Template Crate', 'High-Tier Chest'].map((t, i) => ({ chest: { id: 'k' + kinds.indexOf(t), type: t, x: around[kinds.indexOf(t)].x, z: around[kinds.indexOf(t)].z, puzzle: i === 0 }, distance: 123, height: i ? -12 : 0 })); await state({ here, next, around, area }, null); await wait(500); await shot('map');
  const crate = solutions.find(q => q.kind === 'seal' && q.map === 'map01'), at = { t: 3, map: 'map01', x: crate.x + 9, y: crate.y, z: crate.z - 7 }; for (const isOpen of [false, true]) { await state({ here: at, next: [{ chest: { id: crate.id, type: 'Sealed Crate', x: crate.x, z: crate.z }, distance: 11, height: 0 }], around: [{ x: crate.x, z: crate.z, id: crate.id, type: 'Sealed Crate', found: false, answer: true }], area }, { id: crate.id, name: 'Sealed Crate', note: isOpen ? 'The third one is behind the big pipe.' : '', isOpen, page: 0, pages: 1, at: { n: 0 }, sol: crate }); await wait(400); await shot(isOpen ? 'crate-open' : 'crate-map'); }
  await state({ here: at, next, around: [], area }, { id: 'x', name: 'Aurylene', puzzle: true, note: '', isOpen: true, page: 0, pages: 1, at: { n: -1 }, sol: null }); await shot('none');
  console.log(bad ? `${bad} FAILED` : 'ALL PASSED', out.replace(/\\/g, '/')); app.exit(bad ? 1 : 0);
}).catch(e => { console.log('FAIL  crashed', e.stack); app.exit(1); });
setTimeout(() => { console.log('FAIL  took too long'); app.exit(1); }, 55000);
