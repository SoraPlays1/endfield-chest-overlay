// Mini-map over Arknights: Endfield that marks chests as found.
// It only looks: no game memory, files, traffic or input.
const { app, BrowserWindow, WebContentsView, desktopCapturer, globalShortcut, ipcMain, net, protocol, screen, session, shell } = require('electron');
const { spawn } = require('child_process');
const { Worker } = require('worker_threads');
const fs = require('fs');
const path = require('path');
const { readPosition, exploring, far, Tracker } = require('./core');
const KEYS = require('./keys');
const { KINDS, CHESTS, EXTRAS } = require('./icons');
const { Guide } = require('./guide');
const { split, MAP } = require('./parts');
const { Website } = require('./website');
const { Updater, PAGE } = require('./update');
const { Counter } = require('./counter');
const { Travel } = require('./travel');

const TEST = global.__testOptions || (process.argv.includes('--check') ? require('./check') : null); // set only by the tests
// A downloaded app keeps what belongs to the player in Windows' own place for that, so a new version never touches it. From source it stays in this folder.
const HOME = app.isPackaged ? app.getPath('userData') : __dirname;
const MAP_URL = TEST ? TEST.mapUrl : 'https://game.skport.com/map/endfield';
const SIDEBAR = 380, HUD = { width: 300, height: 372 };
const chests = require('./data/chests.json'), aurylenes = require('./data/aurylenes.json'), solutions = require('./data/solutions.json'), areas = require('./data/areas.json'), tiles = require('./data/tiles.json');
const progressDir = TEST ? TEST.progress : path.join(HOME, 'progress'), pictureDir = path.join(progressDir, 'pictures');
fs.mkdirSync(pictureDir, { recursive: true });

if (TEST || !app.isPackaged) app.setPath('userData', TEST ? TEST.userData : path.join(__dirname, '.session'));
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion'); // keep SKPORT running behind the game
if (!app.requestSingleInstanceLock()) app.exit(0);
app.on('second-instance', () => { if (panel && !panel.isDestroyed() && !TEST) { if (panel.isMinimized()) panel.restore(); panel.show(); } }); // started twice: show the one that is running
protocol.registerSchemesAsPrivileged([{ scheme: 'tile', privileges: { standard: true, supportFetchAPI: true, corsEnabled: true } }]);

// ---------- Map squares: fetched from the site once, then kept on this PC ----------
const tileDir = path.join(HOME, 'tiles');
async function tile(request) {
  const { host, pathname } = new URL(request.url), name = tiles[host] && tiles[host].cells[pathname.slice(1).replace('/', ',')], ok = body => new Response(body, { headers: { 'content-type': 'image/webp', 'access-control-allow-origin': '*' } });
  if (!name) return new Response(null, { status: 404, headers: { 'access-control-allow-origin': '*' } });
  const kept = path.join(tileDir, host, name);
  if (fs.existsSync(kept)) return ok(fs.readFileSync(kept));
  const r = await net.fetch(tiles[host].base + name); if (!r.ok) return new Response(null, { status: 404, headers: { 'access-control-allow-origin': '*' } });
  const bytes = Buffer.from(await r.arrayBuffer()); fs.mkdirSync(path.dirname(kept), { recursive: true }); fs.writeFileSync(kept + '.new', bytes); fs.renameSync(kept + '.new', kept); return ok(bytes);
}

// ---------- Progress on disk ----------
const file = path.join(progressDir, 'found.json');
function load() {
  for (const f of [file, file + '.bak']) try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { /* try the next one */ }
  if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.damaged-${Date.now()}`);
  return { found: {}, memory: {} };
}
const saved = load(), settings = Object.assign({ autoGone: true, autoArea: true, autoUpdate: true, hud: null, zoom: 1, route: true, teleports: true, locked: [] }, saved.settings);
settings.keys = KEYS.complete(settings.keys);
settings.show = { ...Object.fromEntries(Object.keys(KINDS).map(k => [k, !EXTRAS.includes(k)])), ...settings.show }; // what the player wants on the map
if (!settings.extras) { if (CHESTS.some(k => settings.show[k])) for (const k of EXTRAS) settings.show[k] = false; settings.extras = true; } // up to 1.1.0 these were on for everybody: off once, except for somebody who had chosen only them
const notes = saved.notes || {}; // the player's own words, by chest
const found = new Map(Object.entries(saved.found));
function save() {
  const text = JSON.stringify({ found: Object.fromEntries(found), memory: tracker.memory, settings, notes, website: site ? site.sync.memory : saved.website }, null, 1);
  fs.writeFileSync(file + '.new', text);
  if (fs.existsSync(file)) fs.copyFileSync(file, file + '.bak');
  fs.renameSync(file + '.new', file);
}
const note = e => fs.appendFileSync(path.join(progressDir, 'history.jsonl'), JSON.stringify({ time: new Date().toISOString(), ...e }) + '\n');

// ---------- Decisions ----------
const state = { positionAt: 0, online: null, updates: 0, game: null, capturing: false, reader: 'starting', readerMs: 0, error: null, imported: 0, moving: false, hidden: false, seen: false, unseen: false };
const skipped = new Set(), recent = [];
let updater = null, travel = null, panel, hud, full, capture, mapView, site, reader, message = null, keysOn = false, badKeys = [];
const things = new Map([...chests, ...aurylenes].map(c => [c.id, c])), all = [...things.values()];
const tracker = new Tracker(chests, found, onDecision, saved.memory, aurylenes), guide = new Guide(solutions), counter = new Counter(all, areas);
const shows = kind => settings.show[kind] !== false; tracker.quiet = kind => !shows(kind);
const wanted = (id, kind) => !found.has(id) && shows(things.has(id) ? things.get(id).type : kind === 'fog' ? 'Fog' : 'Puzzle') && (!id || !tracker.here || reach()(id)); // a puzzle behind a mountain is not the one the player stands at
const say = (text, kind = 'info', ms = 6000) => { message = { text, kind, until: Date.now() + ms }; push(); };

function onDecision(e) {
  const at = tracker.here && { x: tracker.here.x, y: tracker.here.y, z: tracker.here.z, map: tracker.here.map };
  const pic = `${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}-${e.type}`;
  const pictured = e.type !== 'learned' && !(full && full.isVisible()); // clicks on the full map say nothing about the game's screen
  note({ ...e, chest: e.chest && e.chest.id, chests: e.chests && e.chests.map(c => c.id), memory: undefined, at, picture: pictured ? pic + '.jpg' : undefined });
  if (pictured && capture) capture.webContents.send('picture', pic);
  if (e.type === 'found') {
    recent.unshift({ id: e.chest.id, type: e.chest.type, by: e.by, area: areas[e.chest.level], at: Date.now() }); recent.length = Math.min(recent.length, 60);
    if (!e.quiet) say(`${e.by === 'gone' ? 'Already gone' : 'Found'}: ${e.chest.type}`, 'found');
  } else if (e.type === 'removed') { const i = recent.findIndex(r => r.id === e.chest.id); if (i >= 0) recent.splice(i, 1); if (!e.quiet) say(`Not found any more: ${e.chest.type}`); }
  else if (e.type === 'area' && !e.quiet) { // only what the player wants to hear about
    const n = (one, is) => { const k = e.ids.filter(id => is(things.get(id).type) && shows(things.get(id).type)).length; return k && `${k} ${one}${k === 1 ? '' : 's'}`; }, told = [n('chest', k => CHESTS.includes(k)), ...EXTRAS.map(x => n(x, k => k === x))].filter(Boolean);
    say(`${e.name} is finished: marked ${told.length > 1 ? told.slice(0, -1).join(', ') + ' and ' + told.at(-1) : told[0]}`, 'found', 9000); }
  else if (e.type === 'area-undone') { for (const id of e.ids) { const i = recent.findIndex(r => r.id === id); if (i >= 0) recent.splice(i, 1); } say(`Undone: ${e.name} is not marked as finished any more`); }
  save(); push(); if (['found', 'removed', 'area', 'area-undone'].includes(e.type)) site.soon();
}

// ---------- SKPORT page: listen to its own connection ----------
function listenToMap(contents) {
  const wanted = new Map();
  // Only live positions and the player's own map marks are used. Everything else is dropped here and never stored.
  const take = text => { const p = readPosition(text); if (p) onPosition(p); };
  contents.debugger.attach('1.3');
  contents.debugger.on('message', async (_e, method, d) => {
    if (method === 'Network.webSocketFrameReceived') take(d.response.payloadData);
    else if (method === 'Network.responseReceived' && /\/game\/endfield\/map\/(me\/position|mark\/list)/.test(d.response.url)) wanted.set(d.requestId, d.response.url.includes('mark/list') ? takeMarks : take);
    else if (method === 'Network.loadingFinished' && wanted.has(d.requestId)) {
      const use = wanted.get(d.requestId); wanted.delete(d.requestId);
      try { use((await contents.debugger.sendCommand('Network.getResponseBody', { requestId: d.requestId })).body); } catch { /* an empty answer, or the page moved on */ }
    }
  });
  return contents.debugger.sendCommand('Network.enable');
}
function takeMarks(text) {
  const marks = (JSON.parse(text).data || {}).marks || [], ids = [];
  for (const m of marks) if ((m.isUserMarked || m.isObtained) && m.pos) { const c = all.find(c => c.map === m.mapId && far(c, m.pos) < 0.5); if (c) ids.push(c.id); }
  const n = tracker.import(ids, 'skport', Date.now()); if (n) { state.imported += n; note({ type: 'imported', from: 'skport', count: n }); save(); site.soon(); }
}
function onPosition(p) {
  const now = Date.now();
  Object.assign(state, { positionAt: now, online: p.online && !!p.pos, updates: state.updates + 1 });
  tracker.position(p, now); if (state.online && capture && !capture.isDestroyed()) capture.webContents.send('position', { map: p.map, x: p.pos.x, z: p.pos.z }); push();
}

// ---------- Ticks on endfieldtools.dev, both ways ----------
const older = () => { try { return fs.readFileSync(path.join(__dirname, 'data/site-ticks-backup.txt'), 'utf8').split(/\s+/).filter(Boolean); } catch { return []; } }; // the player's ticks from before they had an account
function makeWebsite() {
  const named = ids => { const c = things.get(ids[0]); return ids.length === 1 ? c.type : `${ids.length} ticks`; };
  site = new Website({
    known: id => things.has(id), mine: () => [...found.keys()], extra: older().filter(id => !things.has(id)), save, note, changed: push,
    add: ids => { const n = tracker.adopt(ids, 'website', Date.now()); note({ type: 'imported', from: 'endfieldtools.dev', count: n, ids: ids.slice(0, 40) }); say(`Ticked on the website: ${named(ids)}`, 'info'); },
    drop: ids => { tracker.drop(ids); for (const id of ids) { const i = recent.findIndex(r => r.id === id); if (i >= 0) recent.splice(i, 1); } note({ type: 'removed', why: 'unticked on endfieldtools.dev', count: ids.length, ids }); say(`Unticked on the website: ${named(ids)}`, 'info'); },
  }, saved.website, TEST ? TEST.siteUrl : undefined);
}

// Nothing the watcher waits for may hold it up for good, however busy the PC is.
const within = (p, ms) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('took too long')), ms); })]).finally(() => clearTimeout(t)); };

// ---------- Ways on foot, and the route ----------
// Worked out in a thread of its own. If that ever fails, everything close by shows and the line is straight, as it was before there were ways.
function startWalker() {
  const w = new Worker(path.join(__dirname, 'route-worker.js')), waiting = new Map(); let n = 0, dead = null; w.unref();
  w.on('message', m => { const done = waiting.get(m.n); waiting.delete(m.n); if (done) done(m.out); }); w.on('error', e => { dead = e.message; note({ type: 'route-failed', error: dead }); for (const done of waiting.values()) done({ error: dead }); waiting.clear(); });
  return (job, ...args) => new Promise(done => { if (dead) return done({ error: dead }); waiting.set(++n, done); w.postMessage({ n, job, args }); });
}
const place = () => { const now = Date.now(), h = tracker.live(now), me = state.me && now - state.me.at < 1500 ? state.me : null; return h && { map: h.map, level: h.level, x: me && me.map === h.map ? me.x : h.x, y: h.y, z: me && me.map === h.map ? me.z : h.z }; };
const reach = () => { const h = travel && place(); return h ? travel.reach(h) : () => true; };
function makeTravel() {
  const ports = require('./data/teleports.json'), ask = startWalker();
  travel = new Travel({ ask, ports, changed: push, note, options: () => ({ route: settings.route, teleports: settings.teleports, locked: settings.locked }), wanted: map => all.filter(c => c.map === map && !found.has(c.id) && !skipped.has(c.id) && shows(c.type)) });
  setInterval(() => { const h = place(); if (!h) return; const open = settings.locked.filter(id => { const p = travel.ports.get(id); return p && p.map === h.map && Math.hypot(p.x - h.x, p.z - h.z) < 8; }); if (open.length) { settings.locked = settings.locked.filter(id => !open.includes(id)); save(); } travel.tick(h, Date.now()); }, 500); // whoever stands at a teleport point has it
}
function setRoute(on) { settings.route = on; save(); const h = place(); if (h) travel.tick(h, Date.now()); push(); }

// ---------- Text reader and window finder ----------
function startReader() {
  const child = spawn(path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'), ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'ocr.ps1')], { windowsHide: true });
  const waiting = []; let buffer = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => {
    buffer += chunk; let i;
    while ((i = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, i).trim(); buffer = buffer.slice(i + 1); if (!line) continue;
      const msg = JSON.parse(line);
      if ('ready' in msg) state.reader = msg.ready ? 'ready' : 'Windows has no English text reading installed'; else waiting.shift()?.(msg);
    }
  });
  child.stderr.on('data', d => { state.error = 'Text reader: ' + String(d).trim().slice(0, 300); });
  child.on('exit', () => { state.reader = 'stopped'; while (waiting.length) waiting.shift()({ error: 'stopped' }); });
  child.stdin.on('error', () => {});
  const ask = (cmd, data) => within(send(cmd, data), 6000).catch(e => ({ error: e.message })); // a late answer still takes its own place in the row
  const send = (cmd, data = Buffer.alloc(0)) => new Promise(done => {
    if (child.exitCode !== null) return done({ error: 'stopped' });
    waiting.push(done); const head = Buffer.alloc(5); head.write(cmd, 0); head.writeInt32LE(data.length, 1); child.stdin.write(Buffer.concat([head, data]));
  });
  return { find: () => ask('F'), read: jpg => ask('O', jpg), seen: r => { const b = Buffer.alloc(12); [r.x, r.y, r.height].forEach((v, i) => b.writeInt32LE(v, 4 * i)); return ask('S', b); }, front: hwnd => { const b = Buffer.alloc(8); b.writeBigInt64LE(BigInt(hwnd)); return ask('G', b); }, stop: () => child.kill() };
}

async function watchGame() {
  if (leaving) return; // the windows are going away
  try { await lookAtGame(); filmSilent(); await checkShown(); } catch (e) { if (leaving || capture.isDestroyed()) return; state.error = 'Watching the game: ' + e.message; if (TEST) console.log('WATCH', e.stack); push(); }
  setTimeout(watchGame, 700); // whatever went wrong, keep watching
}
// The film of the game can break without an error (see capture.html). Then it is started anew: at once, and after that less and less often while it does not help.
const film = { again: false, at: 0, tries: 0, goodAt: 0, heardAt: 0 };
function onFilm(why) {
  const now = Date.now(); film.heardAt = now; if (!why) { film.goodAt = film.goodAt || now; if (now - film.goodAt > 10000) film.tries = 0; return; }
  film.goodAt = 0; state.capturing = false; if (!state.game || !state.game.front || state.game.minimized || film.again || now - film.at < Math.min(60000, 3000 * 2 ** film.tries)) return;
  film.again = true; film.at = now; film.tries++; note({ type: 'film-again', why, tries: film.tries }); push();
}
// Starting it anew can fail or hang as well, and then nobody is left who would say so: silence counts as broken too.
const filmSilent = () => { if (state.game && state.game.front && !state.game.minimized && Date.now() - Math.max(film.heardAt, film.at) > 10000) onFilm('silent'); };
async function lookAtGame() {
  const g = TEST ? TEST.game() : await reader.find(), hwnd = g.hwnd || null; if (g.error) return;
  if (hwnd !== (state.game && state.game.hwnd) || film.again) {
    const anew = film.again; state.capturing = film.again = false; film.heardAt = Date.now();
    if (anew && film.tries > 1) await within(capture.loadFile(path.join(__dirname, 'capture.html')), 8000); // the first time did not help: with a fresh window
    if (hwnd) {
      const source = (await within(desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 } }), 8000)).find(s => s.id.split(':')[1] === hwnd);
      if (source) capture.webContents.send('capture', source.id); else g.hwnd = null; // not ready yet, try again
    } else capture.webContents.send('capture', null);
  }
  state.game = g.hwnd ? g : null;
  showHud();
}

// ---------- Is the panel really on the screen? ----------
// Windows can say it is visible while nothing is drawn (seen on 31 Dec 2026). So its yellow edge is looked for on the real screen, and a panel that is missing is built anew.
let missing = 0, rebuilt = 0, restUntil = 0;
async function checkShown() {
  if (hud.isDestroyed() || !hud.isVisible() || drag || state.reader !== 'ready') { missing = 0; return; }
  if (Date.now() - shownAt < 600 || Date.now() < restUntil) return;
  const asked = hud, { edge } = await reader.seen(screen.dipToScreenRect(null, hud.getBounds())); if (edge === undefined || asked !== hud || !hud.isVisible()) return;
  if (edge >= 0.3) { missing = 0; rebuilt = 0; if (state.unseen || !state.seen) { state.unseen = false; state.seen = true; push(); } return; }
  state.seen = false; if (++missing < 2) return;
  missing = 0; rebuilt++; note({ type: 'panel-missing', edge, rebuilt });
  if (rebuilt > 3) { state.unseen = true; restUntil = Date.now() + 20000; } // new ones do not show either: say so, and try again now and then
  await makeHud(); showHud(); push();
}
let shownAt = 0;
async function makeHud() {
  const w = new BrowserWindow({ ...HUD, frame: false, transparent: true, resizable: false, maximizable: false, focusable: false, skipTaskbar: true, show: false, webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false } });
  w.setAlwaysOnTop(true, 'screen-saver'); w.setIgnoreMouseEvents(true);
  try { await within(w.loadFile(path.join(__dirname, 'hud.html')), 8000); } catch (e) { if (hud) { w.destroy(); throw e; } hud = w; return; } // at the start a late panel is better than none; the check repairs it
  const old = hud; w.area = old && old.area; drag = null; state.grab = false; hud = w; if (old && !old.isDestroyed()) old.destroy();
}

let reading = false;
async function onLook({ jpg, w, h, fight }) {
  state.capturing = true;
  if (reading || state.reader !== 'ready' || !state.game || state.game.minimized) return;
  reading = true; const t = Date.now(), { lines, error } = await reader.read(Buffer.from(jpg)); reading = false;
  if (error) { state.error = 'Text reader: ' + error; return; }
  state.error = null; state.readerMs = Date.now() - t;
  const r = { ...split(lines, w, h), fight }; if (exploring(r.hud)) state.walkingAt = t; else lookForMap(t); if (!settings.autoGone) r.hud = [];
  tracker.reading(r, t); push();
}

// ---------- The game's own map ----------
// It may be open whenever the walking view is not there. Then its area name and counters are read about once a second.
const SIZES = [2, 2.5, 3]; let mapAt = 0, mapLooks = 0;
function lookForMap(t) { if (!settings.autoArea || !state.game || !state.game.front || t - mapAt < 900) return; mapAt = t; capture.webContents.send('look-map', SIZES[mapLooks++ % SIZES.length]); }
async function onMapLook({ jpg, w, h, size }) {
  if (state.reader !== 'ready' || !settings.autoArea) return; const t = Date.now(), { lines, error } = await reader.read(Buffer.from(jpg)); if (error) return;
  const done = counter.finished(split(lines, w, h, MAP, size), t, size); if (done) tracker.finish(done, Date.now());
}

// ---------- Full map ----------
// A window of its own over the whole game. It takes the mouse and keyboard while it is open and gives them back to the game when it closes.
let leaving = false; app.on('before-quit', () => { leaving = true; });
async function makeFull() {
  full = new BrowserWindow({ width: 1280, height: 720, frame: false, resizable: false, maximizable: false, minimizable: false, skipTaskbar: true, show: false, backgroundColor: '#0b0c07', webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false } });
  full.removeMenu(); full.setAlwaysOnTop(true, 'screen-saver'); full.on('blur', () => setTimeout(() => { if (!TEST && !full.isDestroyed() && full.isVisible() && !full.isFocused()) closeMap(); }, 250)); // went to another window
  full.on('close', e => { if (!leaving && !panel.isDestroyed()) { e.preventDefault(); closeMap(); } }); // Alt+F4 closes only the map
  await full.loadFile(path.join(__dirname, 'full.html'));
}
let fromGame = false;
function openMap() {
  const g = state.game, there = g && !g.minimized; full.setBounds(there ? (TEST ? { x: g.x, y: g.y, width: g.width, height: g.height } : screen.screenToDipRect(null, { x: g.x, y: g.y, width: g.width, height: g.height })) : screen.getPrimaryDisplay().bounds);
  fromGame = !!(there && g.front); full.webContents.send('opened'); showIt(); showHud(); push();
}
function showIt() {
  if (TEST) return full.showInactive(); full.show(); full.focus();
  setTimeout(() => { if (full.isVisible() && !full.isFocused()) { note({ type: 'map-opened', focus: 'not given' }); full.focus(); } }, 300);
}
function closeMap() {
  if (!full.isVisible()) return; const g = state.game, back = fromGame; full.hide(); showHud(); push();
  // Windows goes back to the window behind, the game. If it picks this app's own window instead, that is put right.
  if (back && g && !TEST) setTimeout(async () => { if (panel.isFocused()) { const { went } = await reader.front(g.hwnd); note({ type: 'map-closed', focus: 'was on this app', went }); } }, 250);
}

// ---------- Panel over the game ----------
function showHud() {
  const g = state.game, playing = !!(g && g.front && !g.minimized), covered = !!(full && full.isVisible());
  if ((playing && !covered) || state.moving) {
    const area = g ? (TEST ? g : screen.screenToDipRect(null, { x: g.x, y: g.y, width: g.width, height: g.height })) : screen.getPrimaryDisplay().bounds;
    const at = settings.hud || { x: 0.8375, y: 0.089 }; // top right corner, under the game's own buttons
    const inside = (v, room) => Math.round(Math.max(0, Math.min(v, room))); // never outside the game
    const want = { x: area.x + inside(at.x * area.width, area.width - HUD.width), y: area.y + inside(at.y * area.height, area.height - HUD.height) }, now = hud.getBounds();
    if ((!state.moving || !hud.placed) && !drag && (now.x !== want.x || now.y !== want.y)) hud.setBounds({ ...want, ...HUD });
    hud.placed = true;
    hud.area = area; if (!state.hidden || state.moving) { if (!hud.isVisible()) { hud.showInactive(); shownAt = Date.now(); } } else hud.hide();
  } else hud.hide();
  // Clicks go through the panel to the game. Only while the mouse pointer shows in the walking view can the panel be grabbed.
  const b = hud.getBounds(), a = hud.area, mid = a && b.x < a.x + a.width / 2 && b.x + b.width > a.x + a.width / 2 && b.y < a.y + a.height / 2 && b.y + b.height > a.y + a.height / 2;
  const grab = state.moving || !!drag || (playing && !covered && g.cursor && !mid && Date.now() - (state.walkingAt || 0) < 2500);
  if (grab !== state.grab) { state.grab = grab; hud.setIgnoreMouseEvents(!grab); push(); }
  setKeys(playing);
}
let drag = null;
const keepPlace = b => { const a = hud.area; if (a) { settings.hud = { x: (b.x - a.x) / a.width, y: (b.y - a.y) / a.height }; save(); } };
function onDrag(e) {
  if (e.step === 'start') { if (state.grab) drag = hud.getBounds(); return; }
  if (!drag) return;
  const a = hud.area || screen.getPrimaryDisplay().bounds, inside = (v, lo, room) => Math.round(Math.max(lo, Math.min(v, lo + room)));
  const b = { x: inside(drag.x + e.dx, a.x, a.width - HUD.width), y: inside(drag.y + e.dy, a.y, a.height - HUD.height), ...HUD }; hud.setBounds(b);
  if (e.step === 'end') { drag = null; keepPlace(b); }
}
const nudge = (dx, dy) => () => { const b = hud.getBounds(); drag = b; onDrag({ step: 'end', dx, dy }); };
function moveHud(on) {
  state.moving = on; showHud(); push();
}

// Keys work only while the game is in front, so they never get in the way elsewhere. The player can change every one of them.
const zoom = by => () => { settings.zoom = Math.min(3, Math.max(0.4, settings.zoom * by)); save(); push(); };
const DO = {
  found: () => { const c = tracker.confirm(Date.now(), shows); if (!c) say('Nothing close by that is still to be found.'); },
  undo: () => { if (!tracker.undo(Date.now())) say('Nothing to undo.'); },
  skip: () => { const v = view(), p = v && travel.told(v.here).port; if (p) { settings.locked = [...settings.locked, p.id]; save(); travel.tick(place(), Date.now()); say('The route leaves that teleport point out until you stand at it.'); } else if (v && v.next[0]) { skipped.add(v.next[0].chest.id); say(`Skipped: ${v.next[0].chest.type}`); } },
  route: () => { setRoute(!settings.route); say(settings.route ? 'Route on.' : 'Route off. The line goes to the closest one.'); },
  solve: () => { const v = view(), n = v && v.close; if (!v || !guide.next(v.here, wanted, n && n.distance < 40 ? n.chest : null)) say('No puzzle close by.'); push(); },
  back: () => { const v = view(); guide.back(v && v.here, wanted); push(); },
  map: () => { if (full.isVisible()) closeMap(); else openMap(); },
  show: () => { state.hidden = !state.hidden; showHud(); push(); },
  closer: zoom(1.25), wider: zoom(0.8), up: nudge(0, -50), down: nudge(0, 50), left: nudge(-50, 0), right: nudge(50, 0),
};
let taken = [];
function setKeys(on) {
  if (on === keysOn || (TEST && TEST.noKeys)) return; keysOn = on; // a test beside the running app must not take its keys
  for (const k of taken) globalShortcut.unregister(k); taken = []; if (!on) return;
  const add = (k, act) => { if (taken.includes(k)) return true; let ok = false; try { ok = globalShortcut.register(k, act); } catch { /* not a key Windows knows */ } if (ok) taken.push(k); return ok; };
  badKeys = []; for (const [name, act] of Object.entries(DO)) if (!add(settings.keys[name], act)) badKeys.push(name);
  for (const [name, act] of Object.entries(DO)) for (const held of ['Shift+', 'Control+', 'Alt+']) if (!settings.keys[name].includes(held)) add(held + settings.keys[name], act); // also while running or walking
}
const tryKeys = () => { const on = keysOn; setKeys(false); setKeys(true); setKeys(on); push(); }; // finds out right away which keys another program has
function changeKeys(next) { settings.keys = next; save(); tryKeys(); }

const view = () => { const now = Date.now(); const h = travel && place(); return tracker.view(now, skipped, state.me && now - state.me.at < 1500 ? state.me : null, shows, h ? { reach: travel.reach(h), next: travel.next(h) } : undefined); };
// What the panel shows about a puzzle: the small card by itself close to one, the whole solution after the key.
function guideFor(v) {
  const g = guide.look(v && v.here, wanted, id => found.has(id)), about = (c, more) => ({ id: c.id, name: things.has(c.id) ? c.type || things.get(c.id).type : null, note: notes[c.id] || '', ...more });
  if (g) { const { site, page, isOpen } = g, at = site.pages[page]; return about({ id: site.id, type: site.type }, { isOpen, page, pages: site.pages.length, at, puzzle: site.puzzle, sol: site.list[at.n] || null }); }
  const noted = v && tracker.all(v.here, 30).find(n => notes[n.chest.id] && !found.has(n.chest.id) && shows(n.chest.type)); return noted ? about(noted.chest, { isOpen: false, sol: null }) : null;
}
// The puzzles that have no chest of their own are places on the map too.
const places = here => (guide.sites[here.map] || []).filter(s => !things.has(s.id) && reach()(s.key) && Math.hypot(s.x - here.x, s.z - here.z) < 140 && !guide.dismissed.has(s.key) && wanted(s.id, s.list[0].kind)).map(s => ({ x: s.x, y: s.y, z: s.z, id: s.key, type: s.list[0].kind === 'fog' ? 'Fog' : 'Puzzle', found: false }));
let queued = false;
function push() {
  if (queued) return; queued = true;
  setTimeout(() => {
    queued = false; const now = Date.now(), v = view(), way = travel && v ? travel.told(v.here) : null; if (v) v.around = [...places(v.here), ...v.around.map(n => ({ ...n, answer: guide.withAnswer.has(n.id) }))];
    const data = {
      ...state, way: way && { ...way, legs: way.legs.slice(0, 12), levelName: way.level && way.level !== v.area.id ? areas[way.level] : null }, route: settings.route, teleports: settings.teleports, website: { ...site.told(), front: site.front }, view: v && { ...v, area: { ...v.area, name: areas[v.area.id] || areas[v.here.map] || 'Unknown area' } }, ageMs: state.positionAt ? now - state.positionAt : null,
      guide: guideFor(v), show: settings.show, noteFor: v && v.close ? { id: v.close.chest.id, name: v.close.chest.type, distance: v.close.distance, text: notes[v.close.chest.id] || '' } : null,
      message: message && message.until > now ? message : null, badKeys, keys: settings.keys, zoom: settings.zoom, autoGone: settings.autoGone, autoArea: settings.autoArea, update: updater && { ...updater.told(), on: settings.autoUpdate }, trustGone: tracker.canTrustGone(), recent: recent.filter(r => shows(r.type)).slice(0, 12),
      totals: ['map01', 'map02'].map(m => ({ name: areas[m], total: chests.filter(c => c.map === m && CHESTS.includes(c.type)).length, found: chests.filter(c => c.map === m && CHESTS.includes(c.type) && found.has(c.id)).length, aurylenes: shows('Aurylene') && { total: aurylenes.filter(c => c.map === m).length, found: aurylenes.filter(c => c.map === m && found.has(c.id)).length } })),
    };
    for (const w of [panel, hud]) if (w && !w.isDestroyed()) w.webContents.send('state', data);
    if (full && !full.isDestroyed() && full.isVisible()) full.webContents.send('state', { ...data, way, have: [...found.keys()], notes });
  }, 40);
}

// ---------- Start ----------
app.whenReady().then(async () => {
  protocol.handle('tile', tile);
  const web = { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false };
  panel = new BrowserWindow({ width: 1360, height: 820, title: 'Endfield Chest Overlay', icon: path.join(__dirname, 'icon.ico'), backgroundColor: '#14150d', autoHideMenuBar: true, show: !TEST, webPreferences: web });
  const other = screen.getAllDisplays().find(d => d.id !== screen.getPrimaryDisplay().id); // a second screen, if there is one, keeps the game free
  if (other && !TEST) panel.setPosition(other.workArea.x + 40, other.workArea.y + 40);
  panel.removeMenu(); // Alt is part of many keys and must not open a menu here
  mapView = new WebContentsView({ webPreferences: { partition: 'persist:skport', backgroundThrottling: false } });
  makeWebsite();
  // Both pages stay open. The one behind peeks out by a pixel, so Windows never treats it as hidden and it goes on working.
  const fit = () => { const { width, height } = panel.getContentBounds(); for (const v of [mapView, site.view]) { const isFront = (v === site.view) === site.front; v.setBounds({ x: SIDEBAR, y: isFront ? 1 : 0, width: Math.max(0, width - SIDEBAR), height: height - (isFront ? 1 : 0) }); } };
  const bring = name => { site.front = name === 'site'; for (const v of site.front ? [mapView, site.view] : [site.view, mapView]) panel.contentView.addChildView(v); fit(); push(); };
  bring('skport'); panel.on('resize', fit);
  session.fromPartition('persist:skport').setPermissionRequestHandler((_c, _p, answer) => answer(false));
  // Sign-in may open its own small window. It shares the map's session and gets no access to this app.
  mapView.webContents.setWindowOpenHandler(() => ({ action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences: { partition: 'persist:skport' } } }));

  capture = new BrowserWindow({ show: false, webPreferences: web });

  ipcMain.on('look', (_e, d) => onLook(d)); ipcMain.on('map-look', (_e, d) => onMapLook(d));
  ipcMain.on('film', (_e, why) => onFilm(why)); ipcMain.on('capture-error', (_e, text) => { state.error = 'Screen capture: ' + text; push(); });
  ipcMain.on('picture', (_e, { name, jpg }) => {
    fs.writeFileSync(path.join(pictureDir, name + '.jpg'), Buffer.from(jpg));
    const all = fs.readdirSync(pictureDir).sort(); for (const old of all.slice(0, Math.max(0, all.length - 200))) fs.unlinkSync(path.join(pictureDir, old)); // keep the latest 200
  });
  let toldAt = 0;
  ipcMain.on('me', (_e, q) => { const now = Date.now(); state.me = { ...q, at: now }; for (const w of [hud, full]) if (w.isVisible()) w.webContents.send('me', { ...q, map: q.map || (tracker.here && tracker.here.map) }); if (now - toldAt > 250) { toldAt = now; push(); } });
  ipcMain.on('drag', (_e, e) => onDrag(e));
  ipcMain.on('place-back', () => { settings.hud = null; save(); showHud(); });
  ipcMain.on('key', (_e, { action, key }) => { if (action in KEYS.ACTIONS && typeof key === 'string') changeKeys(KEYS.assign(settings.keys, action, key)); });
  ipcMain.on('keys-back', () => changeKeys(KEYS.defaults()));
  ipcMain.on('show', () => DO.show());
  ipcMain.on('undo', (_e, id) => tracker.undo(Date.now(), id));
  ipcMain.on('move', (_e, on) => moveHud(on));
  ipcMain.on('auto-gone', (_e, on) => { settings.autoGone = on; save(); push(); });
  ipcMain.on('auto-area', (_e, on) => { settings.autoArea = !!on; save(); push(); });
  ipcMain.on('route', (_e, on) => setRoute(!!on)); ipcMain.on('teleports', (_e, on) => { settings.teleports = !!on; settings.locked = []; save(); push(); });
  ipcMain.on('show-kinds', (_e, change) => { for (const [k, on] of Object.entries(change)) if (k in KINDS) settings.show[k] = !!on; save(); push(); });
  ipcMain.on('note', (_e, { id, text }) => { if (!things.has(id)) return; const words = String(text).trim().slice(0, 300); if (words) notes[id] = words; else delete notes[id]; save(); push(); });
  ipcMain.on('map', () => DO.map()); ipcMain.on('map-close', () => closeMap());
  ipcMain.on('tick', (_e, { id, on }) => { const now = Date.now(); if (!things.has(id)) return; if (on) { if (!found.has(id)) tracker.mark(things.get(id), 'you', now); } else tracker.undo(now, id); });
  ipcMain.on('page', (_e, name) => bring(name));
  ipcMain.on('website', (_e, what) => site.answer(what));
  ipcMain.on('open-folder', () => shell.openPath(progressDir));
  ipcMain.on('credit', () => shell.openExternal('https://endfieldtools.dev/'));
  ipcMain.on('auto-update', (_e, on) => { settings.autoUpdate = !!on; save(); push(); if (on && updater) updater.look(); });
  ipcMain.on('update', () => { if (updater && updater.install(true)) app.quit(); else shell.openExternal(PAGE); });

  if (!saved.settings) { // first start: bring in the ticks made on endfieldtools.dev before this app existed
    const known = new Set(chests.map(c => c.id)); state.imported = tracker.import(older().filter(i => known.has(i)), 'site', Date.now()); note({ type: 'imported', from: 'endfieldtools.dev', count: state.imported }); save();
  }
  reader = startReader(); makeTravel();
  await Promise.all([makeHud(), makeFull(), ...[[panel, 'control.html'], [capture, 'capture.html']].map(([w, f]) => w.loadFile(path.join(__dirname, f)))]);
  await mapView.webContents.loadURL('about:blank'); await listenToMap(mapView.webContents); // listen first, so nothing the page gets is missed
  mapView.webContents.loadURL(MAP_URL).catch(e => { state.error = 'SKPORT map: ' + e.message; push(); });
  site.start(); tryKeys(); setInterval(push, 1000); watchGame();
  panel.on('closed', () => app.quit());
  if (app.isPackaged && (!TEST || TEST.update)) { updater = new Updater({ version: app.getVersion(), name: app.getName(), here: path.dirname(process.execPath), data: app.getPath('userData'), fetch: (u, o) => net.fetch(u, o), on: () => settings.autoUpdate, changed: push, note, ...(TEST ? TEST.update : {}) }); updater.start(); push(); }
  if (TEST) TEST.ready({ updater, travel, site, bring, mapView, guide, notes, tracker, state, settings, press: DO, windows: { panel, capture, full, get hud() { return hud; } }, moveHud, found });
});
app.on('will-quit', () => { if (updater) updater.install(); globalShortcut.unregisterAll(); if (reader) reader.stop(); });
