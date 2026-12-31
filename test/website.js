// The site's real page with a pretend account: every call to its /api/ is answered here, so nothing reaches a real one.
// Needs the internet. Run: npm run website (all), or add "here" or "elsewhere" for one half
const { app, BrowserWindow, session, net } = require('electron'), fs = require('fs'), os = require('os'), path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-web-')); app.setPath('userData', path.join(tmp, 'ud'));
const { Website, PARTITION, FIND } = require('../website'), { Tracker } = require('../core'), chests = require('../data/chests.json');
const part = process.argv.find(a => ['here', 'elsewhere'].includes(a)), wait = ms => new Promise(r => setTimeout(r, ms)), ME = '11111111-2222-4333-8444-555555555555';
let bad = 0; const check = (name, ok, extra = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${ok ? '' : extra}`); };
const store = {}, log = []; let down = false, version = 1, leaked = 0; // the pretend account
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
async function pretend(q, u) {
  const p = u.pathname; log.push(q.method + ' ' + p); if (down) return json({ error: { code: 'busy' } }, 503);
  if (p === '/api/auth/pass') return json({ player: ME, pass: 'pretend-pass', about: { email: null, madeAt: 0, means: ['discord'] } });
  const m = p.match(/^\/api\/data\/v1\/saves\/(.+)$/); if (!m) return json({ data: null });
  const held = store[m[1]] ||= { data: null, version: 0 }; if (q.method === 'GET') return json({ data: held });
  const b = JSON.parse(await q.text()); if (b.version !== held.version) return json({ error: { code: 'newer_save' }, data: held }, 409);
  Object.assign(held, { data: b.data, version: ++version }); return json({ data: { version } });
}
const onSite = () => new Set((store.map && store.map.data && store.map.data.completedPOIs) || []), elsewhere = ids => { store.map = { data: { completedPOIs: ids, lastUpdated: new Date().toISOString() }, version: ++version }; }; // as if ticked in another browser
app.whenReady().then(async () => {
  const s = session.fromPartition(PARTITION);
  s.protocol.handle('https', q => { const u = new URL(q.url); if (u.host !== 'endfieldtools.dev') return new Response('', { status: 403 }); if (u.pathname.startsWith('/api/')) return pretend(q, u); return net.fetch(q, { bypassCustomProtocolHandlers: true }); });
  const found = new Map([chests[0], chests[1], chests[2]].map(c => [c.id, { at: 0, by: 'opened' }])), t = new Tracker(chests, found, () => {}), known = new Set(chests.map(c => c.id)), notes = [];
  const w = new Website({ known: i => known.has(i), mine: () => [...found.keys()], extra: ['lmm_10100023214'], save: () => {}, note: e => notes.push(e), changed: () => {}, add: ids => t.adopt(ids, 'website', 1), drop: ids => t.drop(ids) });
  const win = new BrowserWindow({ show: false, width: 1100, height: 760 }); win.contentView.addChildView(w.view); w.view.setBounds({ x: 0, y: 0, width: 1100, height: 760 });
  const until = async (ok, ms) => { for (const end = Date.now() + ms; Date.now() < end; await wait(150)) if (await ok()) return true; return false; }, page = c => w.view.webContents.executeJavaScript(c), state = () => w.told().state;
  try {
    elsewhere([chests[5].id, 'another_thing_1']); w.start();
    check('the real page opens, and it sees that nobody is signed in', await until(() => state() === 'signed-out', 20000), JSON.stringify(w.told())); check('nothing was sent or read', !log.some(l => /saves/.test(l)), log.join()); check('it knows what waits', w.told().waiting === 3);
    await page(`localStorage.setItem('edf_own_session', JSON.stringify({ player: '${ME}', own: true, about: { email: null, madeAt: 0, means: ['discord'] } })); location.href = '/login/'; 0`); // what the site keeps after a sign-in
    const same = () => { const a = [...onSite()].filter(i => known.has(i)).sort().join(), b = [...found.keys()].sort().join(); return a === b; };
    check('after signing in, the app\'s marks are ticked on the website', await until(() => chests.slice(0, 3).every(c => onSite().has(c.id)), 25000), JSON.stringify([w.told(), store, log.slice(-8), w.view.webContents.getURL()]));
    check('the website\'s tick is in the app', found.has(chests[5].id)); check('other ticks there stay, and the older ones were added', onSite().has('another_thing_1') && onSite().has('lmm_10100023214')); check('both sides are the same', await until(() => state() === 'ok', 12000) && same(), JSON.stringify(w.told()));
    if (part !== 'elsewhere') {
    found.set(chests[7].id, { at: 1, by: 'opened' }); const t0 = Date.now(); w.soon(); check('a chest opened now is ticked there by itself', await until(() => onSite().has(chests[7].id), 12000), JSON.stringify(w.told())); console.log(`      after ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    check('and shows on the page', await page(`(${FIND}).completedPOIs.has('${chests[7].id}')`)); await until(() => state() === 'ok', 12000);
    await page(`(${FIND}).togglePOI('${chests[9].id}')`); check('ticking on the page in the app marks it here', await until(() => found.has(chests[9].id), 15000)); await page(`(${FIND}).togglePOI('${chests[0].id}')`); check('unticking there removes it here', await until(() => !found.has(chests[0].id), 15000));
    await until(() => state() === 'ok', 12000); t.undo(1, chests[7].id); w.soon(); check('undo in the app unticks it there', await until(() => !onSite().has(chests[7].id), 12000));
    }
    if (part !== 'here') {
    await until(() => state() === 'ok', 12000); await wait(3200); elsewhere([...onSite(), chests[11].id]); w.due = 0; // the site uses its last answer again for 3 seconds
    check('a tick made in another browser arrives', await until(() => found.has(chests[11].id), 10000)); found.set(chests[12].id, { at: 1, by: 'opened' }); elsewhere([...onSite(), chests[13].id]); w.soon(0);
    check('ticks made on both at the same moment are both kept', await until(() => onSite().has(chests[12].id) && onSite().has(chests[13].id) && found.has(chests[13].id), 15000)); await until(() => state() === 'ok', 12000);
    }
    check('still the same on both sides', same(), JSON.stringify([[...onSite()], [...found.keys()]])); check('no login data in what is kept', !JSON.stringify([w.sync.memory, notes]).includes(ME) && !JSON.stringify([w.sync.memory, notes]).includes('pretend-pass'));
    if (part !== 'here') { down = true; found.set(chests[15].id, { at: 1, by: 'opened' }); w.soon(0); await wait(9000); check('website down: the mark stays here', found.has(chests[15].id) && !onSite().has(chests[15].id)); console.log('     ', JSON.stringify(w.told())); down = false; w.due = 0; check('and is sent when it is back', await until(() => { if (state() !== 'reading') w.due = 0; return onSite().has(chests[15].id); }, 30000), JSON.stringify(w.told())); }
  } catch (e) { bad++; console.log('FAIL  crashed', e.stack); }
  console.log(`      calls: ${log.length}, saves read ${log.filter(l => /^GET .*saves/.test(l)).length}, written ${log.filter(l => /^POST .*saves/.test(l)).length}`); console.log(bad ? `${bad} FAILED` : 'ALL PASSED', tmp.replace(/\\/g, '/')); app.exit(bad ? 1 : 0);
});
setTimeout(() => { console.log('FAIL  took too long'); app.exit(1); }, 80000);
