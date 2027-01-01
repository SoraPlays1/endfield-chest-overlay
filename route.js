// Which chests can be reached from here, and the best order to walk to all of them. Runs in a thread of its own (route-worker.js), so the panel never waits for it.
// Distances are metres on foot from ground.js. Where the pictures know no way, a straight line counted several times stands in for it.
const PORT = 200; // opening the map and teleporting costs about as much time and patience as walking this far
const KNOWN = 12, LOOK = 420, MOST = 900, CLOSE = 14; // metres: a thing this near tells the floor; how far around the player is searched; the longest way from one chest to the next; how many neighbours each chest is measured to
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), straight = (a, b) => Math.hypot(a.x - b.x, (a.y ?? b.y) - (b.y ?? a.y), a.z - b.z), guess = (a, b) => 300 + 4 * straight(a, b);

// Not within reach: much further on foot than in a straight line, so behind a mountain or a wall. What is right here always shows, and what lies above or below this spot shows with its arrow. away: it belongs to another area; that only shows when it is a short walk.
const within = (foot, line, side, floors, away) => line <= 15 || foot <= (away ? 60 : Math.max(60, 2 * line + 30)) || (floors && !away && side <= 25);

class Router {
  constructor(ground, things) { this.ground = ground; this.things = new Map(things.map(t => [t.id, t])); this.byMap = {}; for (const t of things) (this.byMap[t.map] ??= []).push(t); this.ports = ground.teleports; }

  // The cell the player stands on. A known thing close by tells the floor better than the height alone.
  standing(at) {
    const g = this.ground, m = g.maps[at.map]; if (!m) return -1;
    const near = (this.byMap[at.map] || []).filter(t => Number.isFinite(t.y)).map(t => [straight(t, at), t]).filter(p => p[0] < KNOWN).sort((a, b) => a[0] - b[0])[0];
    if (near) { const i = g.snap(m, g.layerOf(m, g.cellOf(near[1])), at.x, at.z); if (i >= 0) return i; } return g.cellAt(at.map, at.x, at.y, at.z);
  }

  // What is around the player. wanted: what is still to be found in the area; first: the next one of the route, if there is one.
  // near: id -> metres on foot, for everything close by that can be reached; null where the pictures know no ground, and then nothing is left out.
  // port: the teleport point that is the quicker way to `next`.
  here(at, { wanted = [], first = null, port = null } = {}) {
    const g = this.ground, start = this.standing(at); if (start < 0) return { near: null, next: first, metres: null, path: null, port: null };
    const m = g.maps[at.map], own = g.layerOf(m, start), aims = new Map(); for (const id of first ? [first] : wanted) { const t = this.things.get(id); if (t && t.map === at.map) aims.set(g.cellOf(t), id); }
    const s = g.search(at.map, start, { aims, least: LOOK, limit: 2500 }), near = {}, hit = s.hits[0], next = hit ? aims.get(hit[0]) : first;
    for (const t of this.byMap[at.map]) { const line = straight(t, at); if (line > 170) continue; const i = g.cellOf(t), foot = s.cost(i); if (within(foot, line, flat(t, at), g.layerOf(m, i) !== own, !!at.level && !!t.level && t.level !== at.level)) near[t.id] = Math.round(Math.min(foot, 9999)); }
    return { near, next, metres: hit ? hit[1] : null, path: hit ? s.way(hit[0]) : null, port: port && (!hit || hit[1] > PORT + port.metres + 40) ? port.id : null };
  }

  // The order for all of `ids`, starting at the player. locked: teleport points the player does not have yet.
  plan(at, ids, { teleports = true, locked = [] } = {}) {
    const g = this.ground, list = ids.map(id => this.things.get(id)).filter(t => t && t.map === at.map), n = list.length; if (!n) return { legs: [], metres: 0 };
    const ports = teleports ? this.ports.filter(p => p.map === at.map && !locked.includes(p.id)) : [], start = this.standing(at), cells = [start, ...list.map(t => g.cellOf(t))], spots = [at, ...list], N = n + 1;
    const aims = new Map(), W = Array.from({ length: N }, () => new Float64Array(N).fill(Infinity)), port = new Array(N).fill(null); for (let j = 1; j < N; j++) aims.set(cells[j], [...(aims.get(cells[j]) || []), j]); const portAt = new Map(ports.map(p => [g.cellOf(p), p])), all = new Set([...aims.keys(), ...portAt.keys()]);
    for (let i = 0; i < N; i++) {
      W[i][i] = 0; if (cells[i] < 0) continue; const need = Math.min(CLOSE, aims.size - (i ? 1 : 0)), s = g.search(at.map, cells[i], { aims: all, limit: MOST, enough: hits => { let c = 0, p = !portAt.size; for (const [k] of hits) { if (aims.has(k) && k !== cells[i]) c++; if (portAt.has(k)) p = true; } return c >= need && p; } });
      for (const [k, d] of s.hits) { for (const j of aims.get(k) || []) if (j !== i) { W[i][j] = Math.min(W[i][j], d); if (i) W[j][i] = Math.min(W[j][i], d); } if (!port[i] && portAt.has(k)) port[i] = { id: portAt.get(k).id, metres: d }; }
    }
    for (let k = 1; k < N; k++) for (let i = 0; i < N; i++) { const a = W[i][k]; if (a === Infinity) continue; for (let j = 1; j < N; j++) if (a + W[k][j] < W[i][j]) W[i][j] = a + W[k][j]; } // further away: over the chests in between
    for (let i = 0; i < N; i++) for (let j = 1; j < N; j++) if (W[i][j] === Infinity) W[i][j] = guess(spots[i], spots[j]);
    const cost = (i, j) => Math.min(W[i][j], port[j] ? PORT + (i ? 0 : 60) + port[j].metres : Infinity), D = W.map((row, i) => Float64Array.from(row, (_, j) => j ? cost(i, j) : 0)), order = best(D);
    let metres = 0, last = 0; const legs = order.map(j => {
      const by = port[j] && PORT + (last ? 0 : 60) + port[j].metres < W[last][j] ? port[j].id : null, from = by ? g.cellOf(this.ports.find(p => p.id === by)) : cells[last], foot = by ? port[j].metres : W[last][j], a = by ? this.ports.find(p => p.id === by) : spots[last]; let path = null;
      if (from >= 0) { const s = g.search(at.map, from, { aims: new Set([cells[j]]), limit: 2500 }); if (s.hits.length) path = s.way(cells[j]); }
      last = j; metres += foot; return { id: list[j - 1].id, port: by, metres: Math.round(foot), way: port[j], path: path || [{ x: a.x, z: a.z, gap: false }, { x: list[j - 1].x, z: list[j - 1].z, gap: true }] };
    });
    return { legs, metres: Math.round(metres) };
  }
}

// ---------- The best order ----------
// D[i][j]: what it costs to go from i to j; 0 is where the player stands. Returns the others in a good order, as an open way that may end anywhere.
// A nearest-first way is improved by turning round pieces of it and by moving short pieces elsewhere, then shaken a few times to get out of dead ends. The same input always gives the same answer.
function best(D) {
  const n = D.length - 1; if (n < 1) return []; if (n === 1) return [1];
  const sum = o => { let s = 0, a = 0; for (const b of o) { s += D[a][b]; a = b; } return s; };
  const nearest = () => { const left = new Set(Array.from({ length: n }, (_, i) => i + 1)), o = []; let a = 0; while (left.size) { let b = -1; for (const j of left) if (b < 0 || D[a][j] < D[a][b]) b = j; o.push(b); left.delete(b); a = b; } return o; };
  let seed = 7; const random = k => (seed = (seed * 1103515245 + 12345) % 2147483648) % k;
  const improve = first => {
    let o = [0, ...first]; const d = (i, j) => j > n ? 0 : D[o[i]][o[j]]; // past the end there is nothing more to walk
    for (let again = true, rounds = 0; again && rounds < 60; rounds++) {
      again = false; const go = new Float64Array(n + 2), back = new Float64Array(n + 2), count = () => { for (let i = 1; i <= n; i++) { go[i] = go[i - 1] + D[o[i - 1]][o[i]]; back[i] = back[i - 1] + (i > 1 ? D[o[i]][o[i - 1]] : 0); } }; count();
      for (let i = 1; i < n; i++) for (let j = i + 1; j <= n; j++) { // turn round i..j
        const now = d(i - 1, i) + go[j] - go[i] + d(j, j + 1), then = d(i - 1, j) + back[j] - back[i] + d(i, j + 1); if (then < now - 1e-6) { o = [...o.slice(0, i), ...o.slice(i, j + 1).reverse(), ...o.slice(j + 1)]; count(); again = true; }
      }
      for (let len = 1; len <= 3; len++) for (let i = 1; i + len - 1 <= n; i++) { // move i..i+len-1 to between k and k+1
        const j = i + len - 1, gain = d(i - 1, i) + d(j, j + 1) - d(i - 1, j + 1); if (gain < 1e-6) continue; let pick = null;
        for (let k = 0; k <= n; k++) { if (k >= i - 1 && k <= j) continue; const old = d(k, k + 1), a = d(k, i) + d(j, k + 1) - old, b = d(k, j) + (len > 1 ? back[j] - back[i] - (go[j] - go[i]) : 0) + d(i, k + 1) - old, c = Math.min(a, b); if (c < gain - 1e-6 && (!pick || c < pick.c)) pick = { k, c, turn: b < a }; }
        if (pick) { const piece = o.slice(i, j + 1); if (pick.turn) piece.reverse(); const rest = [...o.slice(0, i), ...o.slice(j + 1)], at = pick.k < i ? pick.k + 1 : pick.k - len + 1; o = [...rest.slice(0, at), ...piece, ...rest.slice(at)]; count(); again = true; }
      }
    }
    return o.slice(1);
  };
  let o = improve(nearest()), s = sum(o); if (n < 5) return o;
  for (let t = Math.min(60, Math.round(6000 / n)); t > 0; t--) { const c = [1 + random(n - 1), 1 + random(n - 1), 1 + random(n - 1)].sort((a, b) => a - b), p = improve([...o.slice(0, c[0]), ...o.slice(c[1], c[2]), ...o.slice(c[0], c[1]), ...o.slice(c[2])]), q = sum(p); if (q < s - 1e-6) { o = p; s = q; } }
  return o;
}
module.exports = { Router, best, within, straight, flat, PORT };
