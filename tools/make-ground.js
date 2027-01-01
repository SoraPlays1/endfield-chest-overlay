// Makes data/teleports.json and data/ground.bin: where one can walk, on the surface and on every floor below or above it.
// Run: electron tools/make-ground.js <folder>   (the folder holds copies of endfieldtools.dev's floors.json, map01-data.json, map02-data.json and the floor pictures as art/<id>.png)
// The site's map pictures show ground bright, rock dark and deep water teal. Of almost ten thousand things with a known place, over 95 of 100 stand on bright ground.
const { app, BrowserWindow, net } = require('electron'), fs = require('fs'), path = require('path'), zlib = require('zlib');
const src = path.resolve(process.argv[2]), root = path.join(__dirname, '..'), json = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const CELL = 2, SQUARE = 128, N = SQUARE / CELL, BRIGHT = 50, CAVE = 30, BLOCK = 4; // one cell is 2 m, heights are kept for blocks of 4 x 4 cells. Caves are drawn darker; the other floors in a floor picture stay under 30.
const ROCK = 0, GROUND = 1, WATER = 2;
app.setPath('userData', path.join(src, 'user-data'));
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false, webPreferences: { offscreen: true } }); await w.loadURL('about:blank');
  await w.webContents.executeJavaScript(`window.px = async (type, data, w, h) => { const b = await createImageBitmap(await (await fetch('data:image/' + type + ';base64,' + data)).blob(), { premultiplyAlpha: 'none', resizeWidth: w, resizeHeight: h, resizeQuality: 'medium' }), g = new OffscreenCanvas(w, h).getContext('2d'); g.drawImage(b, 0, 0); const a = g.getImageData(0, 0, w, h).data; let s = ''; for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192)); return btoa(s); }; 1`);
  const pixels = async (type, file, W, H) => Buffer.from(await w.webContents.executeJavaScript(`px('${type}', '${file.toString('base64')}', ${W}, ${H})`), 'base64');
  const tiles = json(path.join(root, 'data/tiles.json')), floors = json(path.join(src, 'floors.json')), head = { cell: CELL, block: BLOCK, maps: {}, floorOf: {}, teleports: [] }, parts = [];

  for (const map of ['map01', 'map02']) {
    const cells = Object.entries(tiles[map].cells).map(([k, name]) => [...k.split(',').map(Number), name]), gx0 = Math.min(...cells.map(c => c[0])), gx1 = Math.max(...cells.map(c => c[0])), gz0 = Math.min(...cells.map(c => c[1])), gz1 = Math.max(...cells.map(c => c[1]));
    const W = (gx1 - gx0 + 1) * N, H = (gz1 - gz0 + 1) * N, x0 = (gx0 - 1) * SQUARE, z1 = (gz1 + 1) * SQUARE, top = new Uint8Array(W * H), points = json(path.join(src, `${map}-data.json`)).poiData.map(p => ({ id: p.id, type: p.entityType, level: p.sceneId, ...p.position })), floorOf = floors.maps[map].poiFloors;
    for (let i = 0; i < cells.length; i += 6) await Promise.all(cells.slice(i, i + 6).map(async ([gx, gz, name]) => {
      const kept = path.join(root, 'tiles', map, name); if (!fs.existsSync(kept)) { const r = await net.fetch(tiles[map].base + name); if (!r.ok) throw new Error(name + ' ' + r.status); fs.mkdirSync(path.dirname(kept), { recursive: true }); fs.writeFileSync(kept, Buffer.from(await r.arrayBuffer())); }
      const p = await pixels('webp', fs.readFileSync(kept), SQUARE, SQUARE), ox = (gx - gx0) * N, oy = (gz1 - gz) * N;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let bright = 0, teal = 0; for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const i = 4 * ((2 * y + b) * SQUARE + 2 * x + a), R = p[i], G = p[i + 1], B = p[i + 2]; if (Math.max(R, G, B) >= BRIGHT) { bright++; if (R < 0.55 * Math.min(G, B) && Math.abs(G - B) < 0.3 * Math.max(G, B)) teal++; } } top[(oy + y) * W + ox + x] = bright < 2 ? ROCK : teal * 2 > bright ? WATER : GROUND; }
    }));
    // Shadows leave thin dark lines: a dark cell between bright ones is ground. Around everything that stands on the surface there is ground too.
    const first = top.slice(); for (let r = 1; r < H - 1; r++) for (let c = 1; c < W - 1; c++) { const i = r * W + c; if (first[i] === ROCK && ((first[i - 1] && first[i + 1]) || (first[i - W] && first[i + W]) || (first[i - W - 1] && first[i + W + 1]) || (first[i - W + 1] && first[i + W - 1]))) top[i] = GROUND; }
    const disc = (grid, w, h, c, r) => { for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if (a * a + b * b <= 5 && c + a >= 0 && c + a < w && r + b >= 0 && r + b < h) grid[(r + b) * w + c + a] = GROUND; };
    const surface = points.filter(p => !floorOf[p.id]); for (const p of surface) disc(top, W, H, Math.floor((p.x - x0) / CELL), Math.floor((z1 - p.z) / CELL));
    parts.push(top, heights(surface, x0, z1, W, H, 40));

    const own = [];
    for (const t of floors.maps[map].tiers) {
      const [, ax, az, bx, bz] = t.art.m, c0 = Math.floor((ax - x0) / CELL), r0 = Math.floor((z1 - bz) / CELL), w = Math.ceil((bx - x0) / CELL) - c0, h = Math.ceil((z1 - az) / CELL) - r0, PW = Math.round(bx - ax), PH = Math.round(bz - az), p = await pixels('png', fs.readFileSync(path.join(src, 'art', t.id + '.png')), PW, PH), grid = new Uint8Array(w * h), here = points.filter(q => floorOf[q.id] && floorOf[q.id][1] === t.id);
      for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) { const i = 4 * (y * PW + x); if (p[i + 3] > 100 && Math.max(p[i], p[i + 1], p[i + 2]) >= CAVE) { const c = Math.floor((ax + x + 0.5 - x0) / CELL) - c0, r = Math.floor((z1 - bz + y + 0.5) / CELL) - r0; if (c >= 0 && r >= 0 && c < w && r < h) grid[r * w + c] = GROUND; } }
      for (const q of here) { disc(grid, w, h, Math.floor((q.x - x0) / CELL) - c0, Math.floor((z1 - q.z) / CELL) - r0); head.floorOf[q.id] = t.id; }
      own.push({ id: t.id, level: t.level, floor: t.floor, c: c0, r: r0, w, h }); parts.push(grid, heights(here, x0 + c0 * CELL, z1 - r0 * CELL, w, h, Infinity)); console.log(t.id, t.level, t.floor, here.length, 'things', (100 * grid.reduce((n, v) => n + v, 0) / grid.length).toFixed(0) + '% ground');
    }
    head.maps[map] = { W, H, x0, z1, floors: own }; for (const p of points) if (p.type.startsWith('int_campfire_v2')) head.teleports.push({ id: p.id, map, level: p.level, x: +p.x.toFixed(1), y: +p.y.toFixed(1), z: +p.z.toFixed(1) });
    const n = [0, 0, 0]; for (const v of top) n[v]++; console.log(map, W, H, 'rock, ground, water', n, 'things', points.length);
  }
  const keep = new Set([...json(path.join(root, 'data/chests.json')), ...json(path.join(root, 'data/aurylenes.json')), ...head.teleports].map(c => c.id)); for (const id of Object.keys(head.floorOf)) if (!keep.has(id)) delete head.floorOf[id];
  fs.writeFileSync(path.join(root, 'data/teleports.json'), '[\n' + head.teleports.map(t => JSON.stringify(t)).join(',\n') + '\n]\n'); delete head.teleports;
  const text = Buffer.from(JSON.stringify(head)), size = Buffer.alloc(4); size.writeUInt32LE(text.length);
  const out = zlib.brotliCompressSync(Buffer.concat([size, text, ...parts]), { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 10, [zlib.constants.BROTLI_PARAM_LGWIN]: 24 } }); fs.writeFileSync(path.join(root, 'data/ground.bin'), out); console.log('ground.bin', (out.length / 1024).toFixed(0) + ' KB'); app.exit(0);
});
// The height of the ground per block, from the things that stand on it: 0 where nothing is known, else 1 + metres / 2.5.
function heights(points, x0, z1, w, h, reach) {
  const W = Math.ceil(w / BLOCK), H = Math.ceil(h / BLOCK), out = new Uint8Array(W * H), size = BLOCK * CELL, bins = new Map(), B = 40, bin = (x, z) => `${Math.floor(x / B)},${Math.floor(z / B)}`; if (!points.length) return out;
  for (const p of points) { const k = bin(p.x, p.z); if (!bins.has(k)) bins.set(k, []); bins.get(k).push(p); }
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const x = x0 + (c + 0.5) * size, z = z1 - (r + 0.5) * size, near = []; if (reach === Infinity) near.push(...points); else for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) near.push(...(bins.get(bin(x + a * B, z + b * B)) || []));
    const best = near.map(p => [Math.hypot(p.x - x, p.z - z), p.y]).filter(p => p[0] <= reach).sort((a, b) => a[0] - b[0]).slice(0, 5); if (!best.length) continue;
    let sum = 0, all = 0; for (const [d, y] of best) { const k = 1 / (d + 2) ** 3; sum += k * y; all += k; } out[r * W + c] = Math.max(1, Math.min(255, 1 + Math.round(sum / all / 2.5)));
  }
  return out;
}
