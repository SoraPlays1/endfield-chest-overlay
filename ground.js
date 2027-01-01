// Where one can walk, and how far it is on foot. No Electron in here, so it can be tested on its own.
// data/ground.bin comes from endfieldtools.dev's map pictures (tools/make-ground.js): the surface of both regions and every floor below or above it, in cells of 2 m.
// It is a good guess, not the truth: jumps, ziplines and lifts are not in the pictures. So nothing is ever "impossible", only far.
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const ROCK = 0, GROUND = 1, WATER = 2, EDGE = 3; // EDGE: ground right beside rock
const U = 5; // steps are counted in fifths of a metre
const PRICE = [12, 1, 3, 1.5]; // what a metre counts for: through rock as much as 12 m of walking. Water 3: some of it is shallow, and the pictures do not tell
const STAIRS = 20, CLIMB = 4, CLIFF = 6; // metres: changing floors, and for each metre up or down where the height jumps by more than CLIFF between two blocks of 8 m
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]], RING = 4096;

class Ground {
  constructor(file = path.join(__dirname, 'data/ground.bin')) {
    const all = zlib.brotliDecompressSync(fs.readFileSync(file)), size = all.readUInt32LE(0), head = JSON.parse(all.subarray(4, 4 + size).toString()); let at = 4 + size;
    const take = n => all.subarray(at, at += n); this.cell = head.cell; this.block = head.block; this.floorOf = head.floorOf; this.teleports = require('./data/teleports.json'); this.maps = {};
    for (const [name, m] of Object.entries(head.maps)) {
      const layer = (more, w, h) => ({ ...more, w, h, from: 0, grid: Uint8Array.from(take(w * h)), bw: Math.ceil(w / head.block), high: take(Math.ceil(w / head.block) * Math.ceil(h / head.block)) });
      const layers = [layer({ id: null, c: 0, r: 0 }, m.W, m.H)]; for (const f of m.floors) layers.push(layer({ id: f.id, level: f.level, floor: f.floor, c: f.c, r: f.r }, f.w, f.h));
      let n = 0; for (const l of layers) { l.from = n; n += l.w * l.h; edges(l); }
      this.maps[name] = { name, W: m.W, H: m.H, x0: m.x0, z1: m.z1, layers, size: n };
    }
    this.things = new Map(); this.work = null;
  }
  // Room for one search at a time, kept between searches. Only for the region in use: the larger one takes about 40 MB.
  room(m) { if (!this.work || this.work.m !== m) { const other = new Int32Array(m.size).fill(-1), first = new Int32Array(m.W * m.H).fill(-1); m.layers.slice(1).forEach(l => { for (let i = 0; i < l.w * l.h; i++) if (l.grid[i]) { const t = (l.r + Math.floor(i / l.w)) * m.W + l.c + i % l.w; other[l.from + i] = first[t]; first[t] = l.from + i; } }); this.work = { m, first, other, cost: new Uint32Array(m.size), back: new Int32Array(m.size), stamp: new Uint16Array(m.size), now: 0, ring: Array.from({ length: RING }, () => []) }; } return this.work; }

  layerOf(m, i) { let k = m.layers.length - 1; while (m.layers[k].from > i) k--; return m.layers[k]; }
  spot(m, i) { const l = this.layerOf(m, i), k = i - l.from; return { x: m.x0 + (l.c + k % l.w + 0.5) * this.cell, z: m.z1 - (l.r + Math.floor(k / l.w) + 0.5) * this.cell, layer: l }; }
  high(l, c, r) { const v = l.high[(r >> 2) * l.bw + (c >> 2)]; return v ? (v - 1) * 2.5 : null; }

  // The nearest ground to a place on one layer, within `reach` cells.
  snap(m, l, x, z, reach = 3) {
    const c = Math.floor((x - m.x0) / this.cell) - l.c, r = Math.floor((m.z1 - z) / this.cell) - l.r; let best = -1, far = Infinity;
    for (let b = -reach; b <= reach; b++) for (let a = -reach; a <= reach; a++) { const C = c + a, R = r + b, d = a * a + b * b; if (C < 0 || R < 0 || C >= l.w || R >= l.h || d >= far || !l.grid[R * l.w + C]) continue; far = d; best = l.from + R * l.w + C; } return best;
  }
  // Which cell somebody at x, y, z stands on. The height tells the floors apart. -1 where the pictures know of no ground.
  cellAt(map, x, y, z) {
    const m = this.maps[map]; if (!m) return -1; let best = -1, off = Infinity;
    for (const l of m.layers) { const i = this.snap(m, l, x, z); if (i < 0) continue; const k = i - l.from, h = this.high(l, k % l.w, Math.floor(k / l.w)), d = h === null || !Number.isFinite(y) ? 15 : Math.abs(h - y); if (d < off) { off = d; best = i; } } return best;
  }
  cellOf(t) { // of a chest, an Aurylene, a teleport point or a puzzle
    if (this.things.has(t.id)) return this.things.get(t.id); const m = this.maps[t.map], id = this.floorOf[t.id], l = m && id && m.layers.find(l => l.id === id); let i = l ? this.snap(m, l, t.x, t.z) : -1;
    if (i < 0) i = this.cellAt(t.map, t.x, t.y, t.z); if (i < 0 && m) { const c = Math.floor((t.x - m.x0) / this.cell), r = Math.floor((m.z1 - t.z) / this.cell); if (c >= 0 && r >= 0 && c < m.W && r < m.H) i = r * m.W + c; } this.things.set(t.id, i); return i;
  }

  // From one cell outward, nearest first. `aims` are cells to look out for (a Set or Map). It ends once `enough` of them were met and `least` metres are searched, and never goes past `limit`.
  search(map, start, { aims = null, enough = () => true, least = 0, limit = Infinity } = {}) {
    const m = this.maps[map], w = this.room(m), { cost, back, stamp, ring, first, other } = w, W = m.W, H = m.H, top = m.layers[0]; if (++w.now > 65000) { stamp.fill(0); w.now = 1; } const now = w.now, end = limit * U, hits = []; let done = !aims || !aims.size; for (const b of ring) b.length = 0;
    cost[start] = 0; back[start] = -1; stamp[start] = now; ring[0].push(start); let d = 0, open = 1;
    const go = (to, c, by) => { if (stamp[to] === now && cost[to] <= c) return; stamp[to] = now; cost[to] = c; back[to] = by; ring[c % RING].push(to); open++; };
    while (open) {
      const b = ring[d % RING]; if (!b.length) { d++; continue; } const i = b.pop(); open--; if (cost[i] !== d) continue; if (d > end) break; // an older, longer way to the same cell is passed over
      if (aims && aims.has(i)) { hits.push([i, d / U]); done ||= enough(hits); } if (done && d >= least * U) break;
      const l = i < W * H ? top : this.layerOf(m, i), k = i - l.from, c = k % l.w, r = (k - c) / l.w, h = l.high[(r >> 2) * l.bw + (c >> 2)];
      for (let s = 0; s < 8; s++) {
        const C = c + SIDES[s][0], R = r + SIDES[s][1]; if (C < 0 || R < 0 || C >= l.w || R >= l.h) continue; const t = R * l.w + C; let step = PRICE[l.grid[t]] * (s < 4 ? 10 : 14);
        if (C >> 2 !== c >> 2 || R >> 2 !== r >> 2) { const o = l.high[(R >> 2) * l.bw + (C >> 2)]; if (o && h) { const jump = Math.abs(o - h) * 2.5 - CLIFF; if (jump > 0) step += Math.min(500, jump * CLIMB * U); } }
        go(l.from + t, d + Math.round(step), i);
      }
      // Up or down to another floor at the same place: cheap where both are equally high, as at the mouth of a cave.
      const flat = (l.r + r) * W + l.c + c, change = (to, o) => { const q = to - o.from, x = q % o.w, v = o.high[(((q - x) / o.w) >> 2) * o.bw + (x >> 2)], up = h && v ? Math.max(0, Math.abs(v - h) * 2.5 - 2) : 20; go(to, d + Math.round(Math.min(700, STAIRS + up * CLIMB) * U), i); };
      if (l !== top && top.grid[flat]) change(flat, top);
      if (l === top || l.grid[k]) for (let j = first[flat]; j >= 0; j = other[j]) if (j !== i) change(j, this.layerOf(m, j));
    }
    return { hits, cost: i => stamp[i] === now && cost[i] <= Math.min(d, end) ? cost[i] / U : Infinity, way: i => this.way(m, i) };
  }
  // The way found by the last search, as few straight pieces: [{ x, z, gap }]. gap: this piece leads over something that is not ground in the pictures.
  way(m, i) {
    const { back } = this.work, cells = []; for (let k = i; k >= 0; k = back[k]) cells.push(k); cells.reverse();
    const at = cells.map(k => { const l = this.layerOf(m, k), q = k - l.from, c = q % l.w; return { l, c: l.c + c, r: l.r + (q - c) / l.w, rock: l.grid[q] === ROCK || l.grid[q] === WATER }; }), out = [0];
    for (let a = 0; a < at.length - 1;) { let b = a + 1; if (!at[b].rock) { let step = 32; while (step) { const n = Math.min(at.length - 1, b + step); if (n > b && this.clear(at, a, n)) b = n; else step >>= 1; } } else while (b < at.length - 1 && at[b + 1].rock && b - a < 20) b++; out.push(b); a = b; }
    return out.map((k, n) => ({ x: m.x0 + (at[k].c + 0.5) * this.cell, z: m.z1 - (at[k].r + 0.5) * this.cell, gap: n > 0 && at.slice(out[n - 1], k + 1).some(q => q.rock) }));
  }
  clear(at, a, b) { // a straight line over nothing but open ground of one floor
    const p = at[a], q = at[b], l = p.l, n = Math.max(Math.abs(q.c - p.c), Math.abs(q.r - p.r)) * 2; for (let k = a; k <= b; k++) if (at[k].l !== l || at[k].rock) return false;
    for (let k = 1; k < n; k++) { const c = Math.round(p.c + (q.c - p.c) * k / n) - l.c, r = Math.round(p.r + (q.r - p.r) * k / n) - l.r, v = l.grid[r * l.w + c]; if (v !== GROUND && !(v === EDGE && (k < 5 || k > n - 5))) return false; } return true;
  }
}
function edges(l) { // ground right beside rock counts a little more, so a way keeps clear of walls
  const { grid, w, h } = l, side = []; for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) { const i = r * w + c; if (grid[i] === GROUND && (!c || !r || c === w - 1 || r === h - 1 || !grid[i - 1] || !grid[i + 1] || !grid[i - w] || !grid[i + w])) side.push(i); } for (const i of side) grid[i] = EDGE;
}
module.exports = { Ground, ROCK, GROUND, WATER, EDGE };
