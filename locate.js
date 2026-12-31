// Where the player is, many times a second. SKPORT sends a position only once a second, and late.
// The game's own minimap (always north-up) is the same picture as the map squares, so the app compares the two:
//   map:  the minimap is found on the map picture: exact.
//   move: where that fails (dark floors), the shift between two looks is followed and SKPORT pulls it straight.
const SQUARE = 128; // metres per map square
const squareAt = (x, z) => [Math.floor(x / SQUARE) + 1, Math.floor(z / SQUARE)]; // the site numbers its squares one further east
const cornerOf = (gx, gz) => ({ x: (gx - 1) * SQUARE, z: (gz + 1) * SQUARE });   // top left (north-west) corner

const S = 1.1;                 // minimap pixels per metre, on a 1920x1080 screen
const CX = 161.8, CY = 166.2;  // the arrow's place on that screen
const RIM = 80, N = 2 * RIM + 1, R_MAP = 60, R_MOVE = 48, ARROW = 14;
const HALF = 230;              // metres of map kept ready around the player

function rings(r, step) { const out = []; for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) { const d = Math.hypot(x, y); if (d <= r && d > ARROW) out.push((y + RIM) * N + x + RIM); } return out.filter((_, i) => i % step === 0); }
const FINE = rings(R_MAP, 2), QUICK = rings(R_MAP, 5), ROUGH = rings(R_MAP, 11), MOVE = rings(R_MOVE, 3);
const gray = d => { const o = new Float32Array(d.length / 4); for (let i = 0, j = 0; j < o.length; i += 4, j++) o[j] = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]; return o; };

// Only the edges count, not how bright they are: upper floors and dark rooms are drawn dimmed, on the site everything is lit.
// Each pixel is measured against the 15x15 around it. `skip` marks symbols, which take no part.
function edges(l, n, skip) {
  const W = n + 1, sum = new Float64Array(W * W), sq = new Float64Array(W * W), cnt = new Float64Array(W * W), out = new Float32Array(n * n), R = 7;
  for (let y = 0; y < n; y++) { let a = 0, b = 0, c = 0; for (let x = 0; x < n; x++) { const i = y * n + x; if (!skip || !skip[i]) { a += l[i]; b += l[i] * l[i]; c++; } const k = (y + 1) * W + x + 1; sum[k] = sum[k - W] + a; sq[k] = sq[k - W] + b; cnt[k] = cnt[k - W] + c; } }
  for (let y = 0; y < n; y++) { const p = Math.max(0, y - R) * W, q = Math.min(n, y + R + 1) * W; for (let x = 0; x < n; x++) { const u = Math.max(0, x - R), v = Math.min(n, x + R + 1), c = cnt[q + v] - cnt[p + v] - cnt[q + u] + cnt[p + u] || 1, m = (sum[q + v] - sum[p + v] - sum[q + u] + sum[p + u]) / c, s = (sq[q + v] - sq[p + v] - sq[q + u] + sq[p + u]) / c - m * m; out[y * n + x] = 40 * (l[y * n + x] - m) / (Math.sqrt(Math.max(0, s)) + 4); } }
  return out;
}
function wider(skip, n, d) { const out = new Uint8Array(n * n); for (let y = d; y < n - d; y++) for (let x = d; x < n - d; x++) if (skip[y * n + x]) for (let j = -d; j <= d; j++) out.fill(1, (y + j) * n + x - d, (y + j) * n + x + d + 1); return out; }
// Measured on 12 real pictures: the right place scores 0.28 to 0.78 and leads the runner-up by 0.09 or more; 96 wrong places never passed 0.18 and 0.05.
const SURE = 0.45, LIKELY = 0.23, LEAD = 0.07;

// How alike the look `a` is to the picture `b` when the look's middle lies on b's pixel (mx, my). 1 = the same, 0 = unrelated.
function alike(a, idx, b, mx, my) {
  const base = (my - RIM) * b.n + mx - RIM; let n = 0, sa = 0, sb = 0, aa = 0, bb = 0, ab = 0;
  if (mx < R_MAP || my < R_MAP || mx >= b.n - R_MAP || my >= b.n - R_MAP) return -1;
  for (const i of idx) { if (a.skip[i]) continue; const p = a.l[i], q = b.l[base + ((i / N) | 0) * b.n + i % N]; n++; sa += p; sb += q; aa += p * p; bb += q * q; ab += p * q; }
  const va = aa - sa * sa / n, vb = bb - sb * sb / n; return n < idx.length / 3 || va < n * 4 || vb < n * 4 ? 0 : (ab - sa * sb / n) / Math.sqrt(va * vb);
}
function search(a, idx, b, x, y, reach, step) {
  let best = { v: -2, x, y }, second = -2; const seen = [];
  for (let dy = -reach; dy <= reach; dy += step) for (let dx = -reach; dx <= reach; dx += step) { const v = alike(a, idx, b, x + dx, y + dy); seen.push(v, x + dx, y + dy); if (v > best.v) best = { v, x: x + dx, y: y + dy }; }
  for (let i = 0; i < seen.length; i += 3) if (seen[i] > second && Math.hypot(seen[i + 1] - best.x, seen[i + 2] - best.y) > 8) second = seen[i];
  return { ...best, clear: best.v - second };
}
function between(a, idx, b, p) { // finer than one pixel
  const f = (x, y) => alike(a, idx, b, x, y), c = f(p.x, p.y), peak = (l, r) => { const d = l + r - 2 * c; return d < 0 ? Math.max(-0.5, Math.min(0.5, (l - r) / (2 * d))) : 0; };
  return { v: c, x: p.x + peak(f(p.x - 1, p.y), f(p.x + 1, p.y)), y: p.y + peak(f(p.x, p.y - 1), f(p.x, p.y + 1)) };
}

// ---------- The arrow: which way the character faces ----------
const TURNS = 72, AR = 14, AN = 2 * AR + 1; let arrows = null;
function drawArrow(g, k = 1) { g.beginPath(); g.moveTo(0, -12 * k); g.lineTo(9 * k, 11 * k); g.lineTo(0, 6 * k); g.lineTo(-9 * k, 11 * k); g.closePath(); }
function facing(look) {
  if (!arrows) { const c = new OffscreenCanvas(AN, AN), g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff';
    arrows = Array.from({ length: TURNS }, (_, k) => { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, AN, AN); g.translate(AN / 2, AN / 2); g.rotate(k * 2 * Math.PI / TURNS); drawArrow(g); g.fill(); const d = g.getImageData(0, 0, AN, AN).data; return Float32Array.from({ length: AN * AN }, (_, i) => d[4 * i + 3] / 255); }); }
  let best = 0, at = null;
  arrows.forEach((m, k) => { let n = 0, sa = 0, sb = 0, aa = 0, bb = 0, ab = 0; for (let y = 0; y < AN; y++) for (let x = 0; x < AN; x++) { if (Math.hypot(x - AR, y - AR) > AR) continue; const p = look.white[(y + RIM - AR) * N + x + RIM - AR], q = m[y * AN + x]; n++; sa += p; sb += q; aa += p * p; bb += q * q; ab += p * q; } const v = (ab - sa * sb / n) / Math.sqrt((aa - sa * sa / n) * (bb - sb * sb / n) + 1e-9); if (v > best) { best = v; at = k; } });
  return best > 0.6 ? at * 2 * Math.PI / TURNS : null; // clockwise from north
}

class Locator {
  // getSquare(map, gx, gz) gives that map square as a picture, or null.
  constructor(getSquare) { this.getSquare = getSquare; this.squares = new Map(); this.canvas = new OffscreenCanvas(N, N); this.g = this.canvas.getContext('2d', { willReadFrequently: true }); this.reset(); }
  reset() { this.at = null; this.key = null; this.past = []; this.lags = new Float64Array(13); this.lagSeen = 0; this.wideAt = 0; this.arrowAt = -1e9; this.provenAt = 0; this.doubts = 0; this.maybe = null; }
  get lag() { if (this.lagSeen < 5) return 1000; let b = 0; this.lags.forEach((v, i) => { if (v < this.lags[b]) b = i; }); return b * 250; }

  // SKPORT's position: { map, x, z }, arriving at time t.
  fix(p, t) {
    if (this.last && this.last.map !== p.map) { this.reset(); this.ref = null; }
    this.last = { ...p, t }; this.prepare(p.map, p.x, p.z);
    const then = this.when(t - this.lag); if (!this.at || !then) return;
    if (this.at.how === 'map') { // the exact way works: use it to learn how late SKPORT is
      const old = this.when(t - 3000); if (old && Math.hypot(old.x - this.at.x, old.z - this.at.z) > 6) { this.lagSeen++; for (let i = 0; i < 13; i++) { const q = this.when(t - i * 250); if (q) this.lags[i] = 0.9 * this.lags[i] + 0.1 * Math.hypot(q.x - p.x, q.z - p.z); } }
    }
    const ex = p.x - then.x, ez = p.z - then.z, e = Math.hypot(ex, ez);
    if (e > 25) { this.at = null; this.key = null; this.past = []; } // lost or teleported: start again from SKPORT
    else if (this.at.how === 'move') this.nudge(ex * 0.35, ez * 0.35);
  }
  nudge(dx, dz) { for (const q of [this.at, this.key, ...this.past]) if (q) { q.x += dx; q.z += dz; } }
  when(t) { for (let i = this.past.length - 1; i >= 0; i--) if (this.past[i].t <= t) return this.past[i]; return null; }

  async prepare(map, x, z) {
    const r = this.ref; if (this.making || (r && r.map === map && Math.hypot(r.x - x, r.z - z) < 90)) return;
    this.making = true;
    try {
      const n = Math.round(2 * HALF * S), c = new OffscreenCanvas(n, n), g = c.getContext('2d'), size = SQUARE * S, jobs = []; g.fillStyle = '#000'; g.fillRect(0, 0, n, n); g.imageSmoothingQuality = 'high';
      const [ax, az] = squareAt(x - HALF, z - HALF), [bx, bz] = squareAt(x + HALF, z + HALF);
      for (let gx = ax; gx <= bx; gx++) for (let gz = az; gz <= bz; gz++) jobs.push((async () => { const k = `${map}/${gx}/${gz}`; if (!this.squares.has(k)) this.squares.set(k, await this.getSquare(map, gx, gz)); const pic = this.squares.get(k), o = cornerOf(gx, gz); if (pic) g.drawImage(pic, (o.x - x + HALF) * S, (z + HALF - o.z) * S, size, size); })());
      await Promise.all(jobs); while (this.squares.size > 40) this.squares.delete(this.squares.keys().next().value);
      this.ref = { map, x, z, n, l: edges(gray(g.getImageData(0, 0, n, n).data), n) };
    } finally { this.making = false; }
  }

  take(source, w, h) {
    const u = Math.min(w / 1920, h / 1080), g = this.g; g.drawImage(source, (CX - N / 2) * u, (CY - N / 2) * u, N * u, N * u, 0, 0, N, N);
    const d = g.getImageData(0, 0, N, N).data, skip = new Uint8Array(N * N), white = new Float32Array(N * N);
    for (let i = 0, j = 0; j < skip.length; i += 4, j++) { const lo = Math.min(d[i], d[i + 1], d[i + 2]), hi = Math.max(d[i], d[i + 1], d[i + 2]); white[j] = lo > 200 ? 1 : 0; if (hi > 238 || hi - lo > 95) skip[j] = 1; } // symbols lie on top of the map
    const raw = gray(d), covered = wider(skip, N, 2); return { l: edges(raw, N, covered), skip: covered, raw, plain: skip, white };
  }

  // One look at the game. Returns { x, z, heading, how } or null.
  look(source, w, h, t) {
    if (!this.last || t - this.last.t > 6000) return null;
    const a = this.take(source, w, h), r = this.ref, heading = facing(a), known = this.at && t - this.at.t < 1500 ? this.at : null; let to = null;
    if (heading !== null) this.arrowAt = t;
    if (r && r.map === this.last.map) {
      const px = p => [Math.round((p.x - r.x + HALF) * S - 0.5), Math.round((r.z + HALF - p.z) * S - 0.5)], out = (q, how) => ({ x: (q.x + 0.5) / S - HALF + r.x, z: r.z + HALF - (q.y + 0.5) / S, how, score: q.v });
      const arrow = t - this.arrowAt < 1000; // a weak match only counts while the minimap's arrow is there
      if (known) {
        const [x, y] = px(known), p = search(a, QUICK, r, x, y, 6, 1), inside = Math.max(Math.abs(p.x - x), Math.abs(p.y - y)) < 6;
        if (p.v > SURE) { to = out(between(a, FINE, r, p), 'map'); this.provenAt = t; this.doubts = 0; }
        else if (known.how === 'map' && arrow && inside && p.v > LIKELY - 0.03) {
          to = out(between(a, FINE, r, p), 'map');
          if (t - this.provenAt > 800) { this.provenAt = t; const w = search(a, ROUGH, r, p.x, p.y, 24, 2); if (w.clear > LEAD - 0.02 && Math.hypot(w.x - p.x, w.y - p.y) < 5) this.doubts = 0; else if (++this.doubts >= 3) { to = null; this.doubts = 0; known.how = 'move'; } }
        }
      }
      if (!to && t - this.wideAt > 400) { // not known, or being followed by movement only: look further around
        this.wideAt = t; const [x, y] = px(known || this.last), p = search(a, ROUGH, r, x, y, known ? 24 : 44, 2);
        if (p.clear > LEAD) {
          const q = search(a, QUICK, r, p.x, p.y, 2, 1), found = out(between(a, FINE, r, q), 'map'), again = this.maybe && t - this.maybe.t < 1300 && Math.hypot(this.maybe.x - found.x, this.maybe.z - found.z) < 12;
          if (q.v > SURE || (q.v > LIKELY && arrow && again)) { to = found; this.provenAt = t; this.doubts = 0; this.maybe = null; } else if (q.v > LIKELY) this.maybe = { ...found, t };
        }
      }
    }
    if (!to && known && this.key && t - this.arrowAt < 1000) { // no arrow: that is not the minimap but a menu, or the big map being dragged about
      const k = this.key, b = { l: a.raw, skip: a.plain }, p = search(b, MOVE, k, Math.round(RIM + (known.x - k.x) * S), Math.round(RIM - (known.z - k.z) * S), 7, 1);
      if (p.v > 0.6) { const q = between(b, MOVE, k, p); to = { x: k.x + (q.x - RIM) / S, z: k.z - (q.y - RIM) / S, how: 'move', score: q.v }; }
    }
    if (!to && !known && heading !== null) to = { x: this.last.x, z: this.last.z, how: 'move', score: 0 }; // begin at SKPORT's point
    if (!to) return null;
    this.at = { ...to, t }; this.past.push({ ...this.at }); while (this.past[0].t < t - 5000) this.past.shift();
    const k = this.key; if (!k || to.how === 'map' || Math.hypot(to.x - k.x, to.z - k.z) * S > 12) this.key = { l: a.raw, n: N, x: to.x, z: to.z };
    return { map: this.last.map, x: to.x, z: to.z, heading, how: to.how, score: to.score, lag: this.lag };
  }
}
if (typeof module !== 'undefined') module.exports = { squareAt, cornerOf };
