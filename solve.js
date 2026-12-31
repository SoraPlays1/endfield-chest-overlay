// Draws the puzzle solutions. North is up, as on the map, except where the text says otherwise.
// The answers and the way to draw them follow endfieldtools.dev.
const SOLVE = { y: '#f4e409', ink: '#12130c', bone: '#e6e7dc', soft: '#8b8c80', dim: '#5d5e52', dark: '#17180f' };
const corners = 'M0 0h3.5v3.5H0zM20.5 0H24v3.5h-3.5zM0 20.5h3.5V24H0zM20.5 20.5H24V24h-3.5z';
const RUNES = { // the four signs on the pillars, as the game shows them
  a: corners + 'M3.8 3.8H11.7V7.91A4.1 4.1 0 0 0 7.91 11.7H3.8zM20.2 3.8H12.3V7.91A4.1 4.1 0 0 1 16.09 11.7H20.2zM3.8 20.2H11.7V16.09A4.1 4.1 0 0 1 7.91 12.3H3.8zM20.2 20.2H12.3V16.09A4.1 4.1 0 0 0 16.09 12.3H20.2z',
  b: corners + 'M12 2.4L18 7.6L16.2 9.9L12 8.2L7.8 9.9L6 7.6zM10.3 10.3h3.4v3.4h-3.4zM12 21.6L18 16.4L16.2 14.1L12 15.8L7.8 14.1L6 16.4z',
  c: corners + 'M11.7 4H8.8L3.8 9.2L4.7 11.7H11.7zM12.3 4H14.6L20.2 8.8V11.7H12.3zM12.3 12.3H20.2L19.5 15.7L15.6 20.4L13.1 18.4L12.3 15.9z',
  d: corners + 'M3.7 3.2H11.7V8.5A3.2 3.2 0 0 1 8.5 11.7H3.7zM20.3 20.8H12.3V15.5A3.2 3.2 0 0 1 15.5 12.3H20.3zM12.3 6.2H14.9A3.4 3.4 0 0 0 17.9 9.3V11.7H12.3zM11.7 17.8H9.1A3.4 3.4 0 0 0 6.1 14.7V12.3H11.7z',
};
const WORKS = {
  statue: 'The statue goes on top of the stone pillar that has lost its own.', pillar: 'The stone pillar goes up on the ledge, between the two smaller ones.', aurylene: 'The Aurylene goes inside the ring of light, high up.',
  table: 'The table goes in the middle of the pavilion.', pumpkin_plate: 'The pumpkin goes on the empty plate, by the other pumpkins.', pumpkin_big: 'The giant pumpkin goes with the harvest under the shelter.', jar: 'The wine jar goes beside the other jars, under the tree.',
  rope: 'The lower end of the rope goes at the foot of the hill. Then climb it to the chest.', plate: 'The pressure plate goes in the gap between the other plates.', lantern: 'The stone lantern goes in the middle of the eight others.', chime: 'The wind chime goes on the branch, with the others.',
  chair: 'The chair goes at the empty place of the table.', rabbit: 'The rabbit goes beside the two others. Then chase all three up the path.',
};
const NAMES = { lantern: 'Stone Lanterns', kaleidograph: 'Kaleidograph', plate: 'Pressure Plates', work: 'Old Work of Si', pillar: 'Mechanism Pillars', bug: 'Pass the Bug', fog: 'Optical Fog', seal: 'Sealing Aurylenes' };
const POOLS = { dry: 'Middle pool, dry when you arrive: start here.', drain: 'North-east pool: first use its Sluice Gate to send the water to the middle pool.', refill: 'South-west pool: empty the middle pool into the north-east one, then this pool into the middle one. Do both twice.' };
const stepsAt = (s, plate) => s.sequence.flatMap((p, i) => p === plate ? [i + 1] : []);
function explain(s, page) {
  switch (s.kind) {
    case 'lantern': return s.missing ? 'The middle lantern is missing. Put it back with the Old Work of Si next to it, then light only that one.' : 'Face the wall with the runes: the top row is the one closest to the wall. Light the yellow lanterns and leave the others out.';
    case 'kaleidograph': return 'Seen from the device you start it with (white ring). Use picture 1 in round 1, picture 2 in round 2, picture 3 in round 3.';
    case 'plate': return (s.missing !== undefined ? `Plate ${stepsAt(s, s.missing).join(' and ')} is missing: put it back first with the Old Work of Si next to it. ` : '') + 'Use the switch (white ring), then hit the plates with a dive attack in this order.' + (new Set(s.sequence).size < s.sequence.length ? ' A plate with several numbers is hit at each of them.' : '') + ' North is up.';
    case 'work': return s.object ? `${WORKS[s.object]} Turn the view until its ink shadow is there, then zoom until the size fits.` : 'No confirmed solution yet. It gives no reward.';
    case 'pillar': { const b = s.boards[page.board], rock = rocksLeft(b, page.step).length; return (b.pool ? POOLS[b.pool] + ' ' : '') + 'Push the yellow pillar along the arrow. North is up.' + (rock ? ' A rock blocks a rail: attack it to break it.' : '') + (s.roars ? ' When the valley roars, a pillar that is not on its sign can slide down.' : ''); }
    case 'bug': return 'Bring each beast to its number. Then pat the glowing one (green): its bug follows the yellow line.' + (s.passes.some(p => p.from) ? ' ×2 = chase it from there, it jumps twice.' : '') + (s.passes.some(p => p.by === 'leaf') ? ' On a lotus leaf (green line): wait until it is there.' : '') + (s.others ? ' Chase the grey ones off the line.' : '') + ' North is up.';
    case 'fog': return 'It hides something close by and looks like part of the scenery. Follow the sparks in the light column and attack the fog.';
    case 'seal': return 'Gather the three Sealing Aurylenes and the crate opens.';
  }
}
const joins = (path, [a, b]) => path.some((p, i) => p === a && path[i + 1] === b || p === b && path[i + 1] === a);
const rocksLeft = (b, step) => (b.rocks || []).filter(r => !b.steps.slice(0, step).some(s => joins(s.path, r)));

// Draws one page into w × h and returns the boxes it drew, so a test can tell that nothing overlaps or falls outside.
function drawSolution(g, s, page, w, h) {
  const { y: Y, ink, bone, soft, dim, dark } = SOLVE, boxes = []; g.save(); g.lineJoin = 'round'; g.lineCap = 'round'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const fit = (pts, m, most = 1e9) => { const xs = pts.map(p => p[0]), zs = pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), k = Math.min((w - 2 * m) / (x1 - x0 || 1e-6), (h - 2 * m) / (z1 - z0 || 1e-6), most); return Object.assign(([x, z]) => [w / 2 + (x - (x0 + x1) / 2) * k, h / 2 - (z - (z0 + z1) / 2) * k], { k }); };
  const block = (x, y, bw, bh, r, fill, edge, dash, name = 'block') => { g.beginPath(); g.roundRect(x - bw / 2, y - bh / 2, bw, bh, r); g.fillStyle = fill; g.fill(); if (edge) { g.setLineDash(dash || []); g.lineWidth = 1.5; g.strokeStyle = edge; g.stroke(); g.setLineDash([]); } if (name) boxes.push({ x: x - bw / 2, y: y - bh / 2, w: bw, h: bh, name }); };
  const word = (t, x, y, fill, size = 13) => { g.font = `700 ${size}px Bahnschrift,'Segoe UI',sans-serif`; g.fillStyle = fill; g.fillText(t, x, y + 0.5); };
  const ring = (x, y) => { g.beginPath(); g.arc(x, y, 7, 0, 7); g.fillStyle = ink; g.fill(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke(); g.beginPath(); g.arc(x, y, 2.5, 0, 7); g.fillStyle = '#fff'; g.fill(); boxes.push({ x: x - 7, y: y - 7, w: 14, h: 14, name: 'ring' }); };
  const dot = (x, y, r, fill, edge, dash, name) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = fill; g.fill(); if (edge) { g.setLineDash(dash || []); g.lineWidth = 1.5; g.strokeStyle = edge; g.stroke(); g.setLineDash([]); } if (name) boxes.push({ x: x - r, y: y - r, w: 2 * r, h: 2 * r, name }); };
  const line = (pts, color, width, dash) => { g.beginPath(); pts.forEach(p => g.lineTo(...p)); g.setLineDash(dash || []); g.lineWidth = width; g.strokeStyle = color; g.stroke(); g.setLineDash([]); };
  const tip = (x, y, a, size, fill) => { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(size, 0); g.lineTo(-size * 0.8, -size * 0.8); g.lineTo(-size * 0.8, size * 0.8); g.closePath(); g.fillStyle = fill; g.fill(); g.restore(); };
  if (s.kind === 'lantern') {
    const c = Math.min((h - 12) / 3, (w - 8) / 3), gap = c * 0.14, x0 = w / 2 - 1.5 * c, y0 = (h - 3 * c) / 2 + 4; g.fillStyle = soft; g.fillRect(x0, y0 - 6, 3 * c, 3.5);
    s.grid.forEach((row, r) => [...row].forEach((v, i) => block(x0 + (i + 0.5) * c, y0 + (r + 0.5) * c, c - gap, c - gap, c * 0.22, v === '#' ? Y : dark, v === '#' ? Y : soft)));
  } else if (s.kind === 'plate' || s.kind === 'kaleidograph') {
    const plate = s.kind === 'plate', order = plate ? s.sequence : s.answers; let pts = plate ? s.plates : s.panels, gap = null;
    const xs = [0, ...pts.map(p => p[0])].sort((a, b) => a - b), i = xs.findIndex((x, n) => n > 0 && x - xs[n - 1] > 20);
    if (!plate && i > 0) { const a = xs[i - 1], b = xs[i], cut = b - a - 9, move = x => a >= 0 ? (x >= b ? x - cut : x) : x <= a ? x + cut : x; pts = pts.map(([x, z]) => [move(x), z]); gap = [move(a), move(b), Math.round(b - a)]; } // the pictures are far from the device
    const label = n => order.flatMap((p, k) => p === n ? [k + 1] : []).join(' '), wide = n => Math.max(20, 9 + 8 * label(n).length), at = fit([[0, 0], ...pts], Math.max(14, ...pts.map((_, n) => wide(n) / 2 + 3)), 22);
    if (gap) { const [x1, y1] = at([gap[0], 0]), [x2] = at([gap[1], 0]); line([[x1 + 12, y1], [x2 - 12, y1]], soft, 1.5, [4, 3]); word(`${gap[2]} m`, (x1 + x2) / 2, y1 - 9, bone, 12); }
    ring(...at([0, 0])); pts.forEach((p, n) => { const t = label(n), gone = plate && n === s.missing; block(...at(p), wide(n), 20, 5, t && !gone ? Y : dark, t ? Y : dim, gone ? [4, 3] : null); if (t) word(t, ...at(p), gone ? Y : '#000'); });
  } else if (s.kind === 'pillar') {
    const b = s.boards[page.board], now = b.steps[page.step], where = b.pillars.map(p => p.slot); b.steps.slice(0, page.step).forEach(st => { where[st.pillar] = st.path[st.path.length - 1]; });
    const least = Math.min(...b.rails.map(([p, q]) => Math.hypot(b.slots[p][0] - b.slots[q][0], b.slots[p][1] - b.slots[q][1]))), at = fit(b.slots, 15, 56 / least), P = b.slots.map(at), big = Math.min(28, at.k * least * 0.62);
    const rune = (r, x, y, size, fill) => { g.save(); g.translate(x - size / 2, y - size / 2); g.scale(size / 24, size / 24); g.fillStyle = fill; g.fill(new Path2D(RUNES[r])); g.restore(); };
    for (const [p, q] of b.rails) line([P[p], P[q]], dim, 5);
    P.forEach(([x, y], n) => { const r = b.runes[n]; block(x, y, r ? big : big * 0.55, r ? big : big * 0.55, 4, dark, r ? bone : soft, r ? [4, 3] : null, 'slot'); if (r) rune(r, x, y, big * 0.62, bone); });
    for (const [p, q] of rocksLeft(b, page.step)) { const x = (P[p][0] + P[q][0]) / 2, y = (P[p][1] + P[q][1]) / 2; g.beginPath(); [[-9, 5], [-6.5, -4], [-1, -8], [5.5, -5.5], [9, 1], [6.5, 6.5], [-4, 7.5]].forEach(([a, c]) => g.lineTo(x + a * 0.8, y + c * 0.8)); g.closePath(); g.fillStyle = '#a5835e'; g.fill(); g.lineWidth = 1.5; g.strokeStyle = ink; g.stroke(); }
    const way = now.path.map(n => P[n]), [f, t] = way.slice(-2), a = Math.atan2(t[1] - f[1], t[0] - f[0]), end = [t[0] - Math.cos(a) * big * 0.5, t[1] - Math.sin(a) * big * 0.5]; line([...way.slice(0, -1), end], Y, 3);
    b.pillars.forEach((p, n) => { const [x, y] = P[where[n]], on = b.runes[where[n]]; block(x, y, big, big, 6, n === now.pillar ? Y : on === p.rune ? '#5ee38a' : on ? '#ff6b6b' : bone, null, null, 'pillar'); rune(p.rune, x, y, big * 0.64, '#000'); }); tip(end[0], end[1], a, 7, Y);
  } else if (s.kind === 'bug') {
    const all = [...s.passes, ...(s.others || [])], at = fit([[0, 0], s.end, ...all.flatMap(p => [p.at, ...(p.from || []), ...(p.track || [])])], 14, 12), way = [[0, 0], ...s.passes.map(p => p.at), s.end].map(at);
    for (const p of s.passes) if (p.track) line(p.track.map(at), '#5ee38a88', 5);
    for (const p of all) if (p.from) line([...p.from, p.at].map(at), bone, 1.5, [5, 4]);
    line(way, Y, 3); way.slice(1).forEach((q, i) => { const p = way[i]; if (Math.hypot(q[0] - p[0], q[1] - p[1]) > 34) tip((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, Math.atan2(q[1] - p[1], q[0] - p[0]), 6, Y); });
    for (const p of all) if (p.from) { p.from.slice(1).forEach(f => dot(...at(f), 3.5, bone)); const [x, y] = at(p.from[0]); dot(x, y, 10, dark, bone, [4, 3], 'chase'); word('×' + p.from.length, x, y, '#fff', 11); }
    for (const p of s.others || []) dot(...at(p.at), 7, dim, ink);
    s.passes.forEach((p, i) => { const [x, y] = at(p.at); if (p.by === 'leaf') dot(x, y, 13, '#2f7d4c'); dot(x, y, 10, Y, ink, null, 'pass'); word(i + 1, x, y, '#000'); });
    const [ex, ey] = at(s.end); dot(ex, ey, 10, dark, Y, null, 'end'); dot(ex, ey, 4, Y); const [x, y] = at([0, 0]); dot(x, y, 9, '#5ee38a', ink, null, 'start'); if (Number.isFinite(s.aim)) { const r = s.aim * Math.PI / 180; tip(x + Math.sin(r) * 12, y - Math.cos(r) * 12, r - Math.PI / 2, 5, '#5ee38a'); }
  } else if (s.kind === 'seal') {
    const at = fit([[s.x, s.z], ...s.seals.map(q => [q[0], q[2]])], 16, 6), c = at([s.x, s.z]), P = s.seals.map(q => at([q[0], q[2]]));
    for (let n = 0; n < 40; n++) P.forEach((p, i) => [c, ...P].forEach(q => { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (q !== p && d < 25) { const a = d > 0.1 ? Math.atan2(p[1] - q[1], p[0] - q[0]) : i; p[0] = Math.max(13, Math.min(w - 13, p[0] + Math.cos(a) * 2)); p[1] = Math.max(13, Math.min(h - 13, p[1] + Math.sin(a) * 2)); } })); // side by side when they lie on top of each other
    P.forEach(p => line([c, p], soft, 1.5, [4, 4])); if (typeof drawIcon === 'function') drawIcon(g, 'Sealed Crate', c[0], c[1], 24); boxes.push({ x: c[0] - 12, y: c[1] - 12, w: 24, h: 24, name: 'crate' });
    P.forEach((p, i) => { dot(...p, 11, '#b875ff', ink, null, 'seal'); word(i + 1, ...p, '#000'); });
  } else { const k = s.kind === 'fog' ? 'Fog' : 'Puzzle'; if (typeof drawIcon === 'function') drawIcon(g, k, w / 2, h / 2, Math.min(72, h * 0.8)); }
  g.restore(); return boxes;
}
if (typeof module !== 'undefined') module.exports = { drawSolution, explain, NAMES, rocksLeft };
