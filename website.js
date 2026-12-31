// The endfieldtools.dev page inside the app. The player signs in there; the page itself loads and saves the ticks.
// This file only presses the page's own buttons, so to speak: it calls the functions the page uses for its tick boxes.
// It never calls the site's private address (/api/), never reads or keeps login data, and never touches another site's page.
const { WebContentsView, session, shell } = require('electron');
const crypto = require('crypto');
const { Sync } = require('./sync');

const PARTITION = 'persist:endfieldtools', HOME = 'https://endfieldtools.dev/interactive-map/valley-iv';
// Where the page keeps its ticks: the value its map shares with all its parts.
const FIND = `(() => { const k = Object.keys(document).find(k => k.startsWith('__reactContainer$')); if (!k) return null; const top = document[k].stateNode ? document[k].stateNode.current : document[k], todo = [top];
  while (todo.length) { const f = todo.pop(), v = f.memoizedProps && f.memoizedProps.value; if (v && v.completedPOIs instanceof Set && ['readSaves', 'loadSaves', 'markUncompleted'].every(n => typeof v[n] === 'function')) return v; if (f.sibling) todo.push(f.sibling); if (f.child) todo.push(f.child); } return null; })()`;
const WHO = `(() => { try { return (JSON.parse(localStorage.getItem('edf_own_session') || 'null') || {}).player || null; } catch { return null; } })()`; // only used to notice another account
const GLANCE = `(() => { const v = ${FIND}, who = ${WHO}; if (!v) return { on: false, who }; let sign = v.isAccountRead ? 1 : 0; for (const id of v.completedPOIs) { let h = 7; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0; sign = (sign + h) | 0; } return { on: true, who, sign: sign + ':' + v.completedPOIs.size }; })()`;
const READ = `(async () => { const v = ${FIND}, who = ${WHO}; if (!v) return { on: false, who }; const failing = !!v.isSyncFailing; if (!v.isLoaded || !v.isAccountRead) return { on: true, who, ready: false, failing };
  const saves = await v.readSaves(), n = ${FIND}; return { on: true, who, ready: true, failing: !!(n && n.isSyncFailing), clean: !!(saves && n && !n.hasPendingChanges && !n.isSaving && !n.isSyncFailing), ids: saves ? Object.values(saves).flat() : null }; })()`;
const CHANGE = (tick, untick) => `(async () => { const v = ${FIND}; if (!v || !v.isAccountRead) return false; const tick = ${JSON.stringify(tick)}, untick = ${JSON.stringify(untick)};
  if (tick.length) { const r = await v.loadSaves({ '1.0': tick }); if (!r || typeof r !== 'object') return false; } for (const id of untick) (${FIND} || v).markUncompleted(id); return true; })()`;
const REST = { ok: 60000, saving: 4000, reading: 3000, failing: 30000, ask: 15000 }; // until the account is looked at again

class Website {
  // app: what sync.js needs, plus changed() to redraw and note(event) for the history.
  constructor(app, memory, url = HOME) {
    this.app = app; this.url = url; this.origin = new URL(url).origin; this.front = false; this.due = 0; this.sign = null; this.loadedAt = Date.now(); this.offline = false; this.broken = false; this.fails = 0; this.wasOut = false; this.busy = false;
    this.view = new WebContentsView({ webPreferences: { partition: PARTITION, backgroundThrottling: false } });
    this.sync = new Sync({ read: () => this.read(), change: (a, b) => this.run(CHANGE(a, b), 40000) }, app, memory);
    const c = this.view.webContents, own = { autoHideMenuBar: true, webPreferences: { partition: PARTITION } }; c.setAudioMuted(true);
    session.fromPartition(PARTITION).setPermissionRequestHandler((_c, _p, answer) => answer(false));
    // Signing in may open its own small window, which gets no access to this app. Other links open in the normal browser.
    c.setWindowOpenHandler(({ url }) => { if (/^(about:blank|https:\/\/(accounts\.google\.com|discord\.com)\/)/.test(url) || url.startsWith(this.origin + '/')) return { action: 'allow', overrideBrowserWindowOptions: own }; if (/^https:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
    c.on('did-start-navigation', e => { if (e.isMainFrame && !e.isSameDocument) this.loadedAt = Date.now(); });
    c.on('did-navigate', () => { this.offline = false; this.due = 0; });
    c.on('did-fail-load', (_e, code, _t, _u, main) => { if (main && code !== -3) { this.offline = true; this.loadedAt = Date.now(); } });
    c.on('render-process-gone', () => { this.offline = true; this.loadedAt = Date.now(); });
    c.on('will-prevent-unload', e => e.preventDefault()); // the page keeps its unsent ticks itself, so leaving loses nothing
  }
  start() { this.home(); this.loop(); }
  home() { this.loadedAt = Date.now(); this.view.webContents.loadURL(this.url).catch(() => {}); } // a failure shows up as did-fail-load
  soon(ms = 1200) { this.due = Math.min(this.due, Date.now() + ms); }
  // Only ever looks into the site's own pages, never into Google's or Discord's.
  async run(code, ms = 25000) {
    const c = this.view.webContents; if (c.isDestroyed() || c.isLoadingMainFrame() || !c.getURL().startsWith(this.origin + '/')) return null;
    let t; try { return await Promise.race([c.executeJavaScript(code), new Promise(r => { t = setTimeout(r, ms, null); })]); } catch { return null; } finally { clearTimeout(t); }
  }
  async read() {
    const p = await this.run(READ); if (!p || typeof p !== 'object') return null;
    return { on: !!p.on, ready: !!p.ready, failing: !!p.failing, clean: !!p.clean, who: name(p.who), ids: Array.isArray(p.ids) ? p.ids.filter(i => typeof i === 'string' && i.length < 200) : null };
  }
  async loop() {
    try { await this.look(); } catch (e) { this.app.note({ type: 'website-error', text: String(e.message).slice(0, 200) }); }
    this.timer = setTimeout(() => this.loop(), 2500);
  }
  async look() {
    const now = Date.now(), g = await this.run(GLANCE, 8000), before = JSON.stringify(this.told());
    if (g && g.on) {
      this.broken = false; if (g.sign !== this.sign) { this.sign = g.sign; this.due = 0; }
      if (now >= this.due) {
        const last = this.sync.last; await this.sync.round(); const s = this.sync.state; this.due = Date.now() + (REST[s] || 5000);
        if (this.sync.last !== last) this.app.note({ type: 'website', ...this.sync.last });
        this.fails = s === 'failing' ? this.fails + 1 : 0; if (this.fails >= 6 && !this.front) { this.fails = 0; this.home(); } // a page that has been open for long may have gone stale
      }
    } else this.away(g, now);
    if (JSON.stringify(this.told()) !== before) this.app.changed();
  }
  // The page shows something without the ticks: a sign-in page, another part of the site, or nothing at all.
  away(g, now) {
    const c = this.view.webContents, open = now - this.loadedAt, there = !c.isDestroyed() && c.getURL().startsWith(this.url);
    if (this.sync.state !== 'starting') this.sync.state = 'away'; this.sync.waiting = this.sync.count();
    if (this.offline) { if (open > 60000) this.home(); return; }
    if (there) { if (open > 45000 && !c.isLoadingMainFrame()) { this.broken = true; if (open > 300000) this.home(); } return; }
    if (g && g.who && open > 3000) return this.home(); // signed in: back to the map
    if (!this.front && open > 120000) this.home();
  }
  told() { const s = this.sync; return { state: this.offline ? 'offline' : this.broken ? 'broken' : s.state, waiting: s.waiting, at: s.at, last: s.last, ask: s.ask && { why: s.ask.why, count: s.ask.count }, known: !!s.memory.account }; }
  answer(what) { if (this.sync.answer(what)) { this.due = 0; this.app.changed(); } }
}
const name = who => typeof who === 'string' && who ? crypto.createHash('sha256').update(who).digest('hex').slice(0, 12) : null; // enough to tell two accounts apart, nothing more
module.exports = { Website, FIND, PARTITION };
