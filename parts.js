// The four places on the game's screen that are read, as shares of its width and height.
// They are drawn at double size under each other in one small picture, so one look reads them all.
const PARTS = {
  card: [0.40, 0.39, 0.20, 0.17],   // "Acquired" card over an opened chest
  list: [0, 0.53, 0.25, 0.22],      // "Acquired" list on the left
  prompt: [0.63, 0.52, 0.21, 0.31], // "press F" choices beside the character
  hud: [0.02, 0.033, 0.10, 0.036],  // "Explore": the normal walking view
};
// Two more on the game's own map: the area's name, and how much of it was collected. The numbers stand higher when the game shows a row of controller buttons under them.
const MAP = { area: [0, 0.015, 0.40, 0.09], count: [0.42, 0.90, 0.33, 0.10] };
const GAP = 40;
function layout(w, h, places = PARTS, size = 2) {
  let y = GAP; const out = {};
  for (const [name, [px, py, pw, ph]] of Object.entries(places)) { const s = { sx: px * w, sy: py * h, sw: pw * w, sh: ph * h }; out[name] = { ...s, y, w: Math.round(s.sw * size), h: Math.round(s.sh * size) }; y += out[name].h + GAP; }
  return { parts: out, width: Math.max(...Object.values(out).map(p => p.w)) + 2 * GAP, height: y };
}
function drawParts(canvas, source, w, h, places, size) {
  const l = layout(w, h, places, size), g = canvas.getContext('2d', { willReadFrequently: true });
  if (canvas.width !== l.width || canvas.height !== l.height) { canvas.width = l.width; canvas.height = l.height; }
  g.fillStyle = '#000'; g.fillRect(0, 0, l.width, l.height); g.imageSmoothingQuality = 'high';
  for (const p of Object.values(l.parts)) g.drawImage(source, p.sx, p.sy, p.sw, p.sh, GAP, p.y, p.w, p.h);
  g.fillStyle = '#fff'; g.font = '24px Segoe UI'; g.fillText('Reading the screen', GAP, 24); // the reader often misses a word that stands alone; split() drops this line
}
// During a fight the round sign left of "Explore" turns red. The game then offers nothing to press, not even at a chest.
const sign = typeof OffscreenCanvas === 'undefined' ? null : new OffscreenCanvas(36, 36);
function inFight(source, w, h) {
  const u = Math.min(w / 1920, h / 1080), g = sign.getContext('2d', { willReadFrequently: true }); g.drawImage(source, 20 * u, 35 * u, 36 * u, 36 * u, 0, 0, 36, 36);
  const d = g.getImageData(0, 0, 36, 36).data; let red = 0, all = 0;
  for (let y = 0; y < 36; y++) for (let x = 0; x < 36; x++) { if (Math.hypot(x - 18, y - 18) > 17) continue; const k = 4 * (y * 36 + x); all++; if (d[k] > 120 && d[k + 1] < 80 && d[k + 2] < 90) red++; }
  return red / all > 0.12; // real pictures: 0 without a fight, 0.27 to 0.32 in one
}
function split(lines, w, h, places, size) {
  const { parts } = layout(w, h, places, size), out = {};
  for (const [name, p] of Object.entries(parts)) out[name] = lines.filter(l => l.y >= p.y - 10 && l.y < p.y + p.h + 10).map(l => l.t);
  return out;
}
if (typeof module !== 'undefined') module.exports = { split, MAP };
