// Two-way ticks between this app and endfieldtools.dev, with no Electron in here so the rules can be tested on their own.
// base = the ticks the website had when both sides last agreed. It tells a new tick from one that was taken away.
const MANY = 10; // more ticks than this gone from the website at once is asked about first

// mine, site, base: Sets of ids. base is null before the first time. known(id): is it something this app marks?
// sent: what the website was asked to do and has not shown yet, id -> true (tick) or false (untick). Without it, a quick undo would look like a new tick on the website.
function decide({ mine, site, base, known, sent = {} }) {
  const r = { tick: [], untick: [], add: [], drop: [] };
  for (const id of new Set([...mine, ...site])) {
    if (!known(id)) continue; const m = mine.has(id), s = site.has(id), b = !!base && base.has(id);
    if (m && !s) (b && sent[id] !== false ? r.drop : r.tick).push(id); // taken away on the website, or new here
    if (!m && s) (b || sent[id] === true ? r.untick : r.add).push(id); // taken away here, or new on the website
  }
  return r;
}
const agreed = (site, known) => new Set([...site].filter(known)); // only from an answer with nothing left to save

// Keeps both sides the same. `page` does the reading and ticking (website.js), `app` holds this app's own marks:
//   page.read() -> { on, who, ready, clean, failing, ids }   page.change(tick, untick) -> true once the page has them
//   app: known(id), mine() -> ids, add(ids), drop(ids), extra (ids to send once, the first time), save()
class Sync {
  constructor(page, app, memory = {}) {
    this.page = page; this.app = app; this.memory = Object.assign({ account: null, base: null, extraSent: false, sent: {} }, memory);
    this.state = 'starting'; this.waiting = 0; this.at = null; this.ask = null; this.last = null;
  }
  // One round. Returns true when everything is the same on both sides.
  async round() {
    const p = await this.page.read(), M = this.memory, { known } = this.app;
    const stop = state => { this.state = state; this.waiting = this.count(); return false; };
    if (!p || !p.on) return stop(this.state === 'starting' ? 'starting' : 'away');
    if (!p.ready) return stop(p.who ? (p.failing ? 'failing' : 'reading') : 'signed-out');
    if (!p.ids || !p.clean) return stop(p.failing || !p.ids ? 'failing' : 'saving'); // decide nothing on a half-finished answer
    if (M.account && p.who && p.who !== M.account) { this.ask = { why: 'account', count: p.ids.filter(known).length, who: p.who }; return stop('ask'); }
    if (this.ask && this.ask.why === 'account') this.ask = null; // back to the first account
    const site = new Set(p.ids), first = !M.base, base = M.base && new Set(M.base), d = decide({ mine: new Set(this.app.mine()), site, base, known, sent: M.sent });
    if (d.drop.length > MANY && !this.taking) { this.ask = { why: 'gone', count: d.drop.length, ids: d.drop }; return stop('ask'); }
    this.ask = null; this.taking = false;
    if (d.add.length) this.app.add(d.add); if (d.drop.length) this.app.drop(d.drop);
    M.account = p.who || M.account; M.base = [...agreed(site, known)]; this.at = Date.now();
    const extra = M.extraSent ? [] : this.app.extra.filter(id => !site.has(id));
    for (const id of Object.keys(M.sent)) if (site.has(id) === M.sent[id]) delete M.sent[id]; // done
    this.app.save();
    if (d.add.length || d.drop.length || d.tick.length || d.untick.length || first) this.last = { first, sent: d.tick.length, unsent: d.untick.length, got: d.add.length, lost: d.drop.length };
    if (!d.tick.length && !d.untick.length && !extra.length) { if (!M.extraSent) { M.extraSent = true; this.app.save(); } this.state = 'ok'; this.waiting = 0; return true; }
    this.waiting = d.tick.length + d.untick.length; this.state = 'saving';
    for (const id of d.tick) M.sent[id] = true; for (const id of d.untick) M.sent[id] = false; this.app.save(); // noted before it is sent: the answer may never come
    if (await this.page.change([...d.tick, ...extra], d.untick) !== true) this.state = 'failing'; // nothing is noted as sent; the next round tries again
    return false; // looked at once more: only what the website really holds counts
  }
  // Marks of this app that are not on the website yet, as far as known.
  count() { const base = new Set(this.memory.base || []), mine = new Set(this.app.mine()); return [...mine].filter(id => !base.has(id)).length + [...base].filter(id => !mine.has(id)).length; }
  // The player's answer: 'here' = take them out here too, 'back' = put them back on the website, 'join' = use this account as well.
  answer(what) {
    const M = this.memory, a = this.ask; if (!a) return false;
    if (a.why === 'account' && what === 'join') Object.assign(M, { account: a.who, base: null, extraSent: true, sent: {} });
    else if (a.why === 'gone' && what === 'back') M.base = M.base.filter(id => !a.ids.includes(id)); // then they count as new marks of this app
    else if (a.why === 'gone' && what === 'here') this.taking = true;
    else return false;
    this.ask = null; this.app.save(); return true;
  }
}
module.exports = { decide, agreed, Sync, MANY };
