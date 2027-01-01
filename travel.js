// Keeps the route and what is within reach up to date while the player walks. No Electron in here, so it can be tested on its own.
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const SAME = 60; // metres: an answer for a place further away than this is out of date, for example after a teleport

class Travel {
  // ask(job, ...args) gives a promise: 'here' and 'plan' of route.js. wanted(map): everything still to be found there that the player wants to see, as things. options(): { route, teleports, locked }.
  constructor({ ask, wanted, options, ports = [], changed = () => {}, note = () => {} }) { Object.assign(this, { ask, wanted, options, changed, note }); this.ports = new Map(ports.map(p => [p.id, p])); this.seen = null; this.route = null; this.busy = this.planning = false; this.planAt = -1e9; this.error = null; }

  // The area the route is for: the player's own while something is left there, then the one with the closest thing left.
  goal(at, list) { if (list.some(t => t.level === at.level)) return at.level; let best = null; for (const t of list) { const d = flat(t, at); if (!best || d < best.d) best = { d, level: t.level }; } return best && best.level; }

  // Called often with the player's place. Asks only when something changed and nothing is being worked out.
  tick(at, now) {
    if (!at) return; const o = this.options(), list = this.wanted(at.map), level = this.goal(at, list), mine = list.filter(t => t.level === level), ids = new Set(mine.map(t => t.id)); this.at = at; this.level = level;
    if (!o.route) this.route = null;
    else if (!mine.length) this.route = { level, map: at.map, legs: [], metres: 0 };
    else {
      const r = this.route, key = JSON.stringify([o.teleports, o.locked]); let why = !r || r.level !== level || r.map !== at.map || r.key !== key ? 'new' : null;
      if (!why) {
        const left = r.legs.filter(l => ids.has(l.id)), gone = r.legs.length - left.length, known = new Set(r.legs.map(l => l.id));
        if (mine.some(t => !known.has(t.id))) why = 'more'; else if (gone && r.legs.slice(0, gone).some(l => ids.has(l.id))) why = 'another one'; // not the next one was taken
        if (gone) { r.legs = left; r.best = null; this.seen && (this.seen.next = this.seen.path = this.seen.port = null); }
        if (!why && this.strayed(now)) why = 'strayed';
      }
      if (why) this.plan(at, [...ids].sort(), level, key, now, why);
    }
    const first = this.route && this.route.legs[0] || null, sign = `${at.map} ${Math.round(at.x / 2)} ${Math.round(at.z / 2)} ${Math.round((at.y || 0) / 2)} ${first ? first.id + (o.teleports ? 1 : 0) : ids.size} ${at.level}`; if (this.busy || sign === this.sign) return;
    this.busy = true; this.sign = sign;
    this.ask('here', { map: at.map, level: at.level, x: at.x, y: at.y, z: at.z }, { wanted: [...ids], first: first && first.id, port: first && o.teleports ? first.way : null })
      .then(out => { this.busy = false; if (out.error) { this.error = out.error; return; } const r = this.route; this.seen = { ...out, at, first: first && first.id }; if (r && out.metres !== null && r.legs[0] && r.legs[0].id === out.next) r.best = Math.min(r.best ?? Infinity, out.metres); this.changed(); }, e => { this.busy = false; this.error = e.message; });
  }
  // The player walks away from the next one while another is much closer: then the route begins anew from here.
  strayed(now) { const s = this.seen, r = this.route, next = r.legs[0]; if (!s || !s.near || s.metres === null || !next || s.next !== next.id || r.best === null || now - this.planAt < 15000 || s.metres < r.best + 80) return false; return r.legs.some(l => l !== next && s.near[l.id] * 2 < s.metres); }
  plan(at, ids, level, key, now, why) {
    if (this.planning) return; this.planning = true; this.planAt = now;
    const o = this.options(); this.ask('plan', { map: at.map, level: at.level, x: at.x, y: at.y, z: at.z }, ids, { teleports: o.teleports, locked: o.locked })
      .then(out => { this.planning = false; if (out.error) { this.error = out.error; return; } this.route = { level, map: at.map, key, best: null, legs: out.legs, metres: out.metres }; this.sign = null; this.note({ type: 'route', why, level, chests: out.legs.length, metres: out.metres }); this.changed(); }, e => { this.planning = false; this.error = e.message; });
    this.changed();
  }

  // What is known about the place the player is at now; null right after a teleport, until the new answer is there.
  now(here) { const s = this.seen; return s && here && s.at.map === here.map && flat(s.at, here) < SAME ? s : null; }
  // May this be shown around the player? When in doubt, yes.
  reach(here) { const s = this.now(here); return s && s.near ? id => id in s.near || id === s.next : () => true; }
  next(here) { const r = this.route, s = this.now(here); return r && r.legs[0] ? r.legs[0].id : s ? s.next : null; }
  // For the panel and the full map.
  told(here) {
    const s = this.now(here), r = this.route, next = this.next(here), live = s && s.next === next ? s : null, port = live && live.port ? this.ports.get(live.port) : null;
    return { on: !!this.options().route, planning: this.planning && !(r && r.legs.length), level: r && r.level, next, metres: live ? live.metres : null, path: live ? live.path : null, port: port && { ...port, metres: Math.round(r.legs[0].way.metres) }, left: r ? r.legs.length : 0, total: r ? Math.round((live && live.metres !== null ? live.metres : r.legs[0] ? r.legs[0].metres : 0) + r.legs.slice(1).reduce((n, l) => n + l.metres, 0)) : 0, legs: r ? r.legs.map(l => ({ id: l.id, path: l.path, port: l.port && this.ports.get(l.port) })) : [] };
  }
}
module.exports = { Travel };
