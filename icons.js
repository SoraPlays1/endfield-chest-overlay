// What can be shown on the map: its name, colour and icon. Used by the panel, by the app's window (also as the legend) and by the app itself.
const KINDS = {
  'Basic Chest': { many: 'Basic Chests', color: '#e9e9e1', shape: 'chest' },
  'Normal Chest': { many: 'Normal Chests', color: '#5fdc6b', shape: 'chest' },
  'High-Tier Chest': { many: 'High-Tier Chests', color: '#4fa8ff', shape: 'chest' },
  'Gorgeous Chest': { many: 'Gorgeous Chests', color: '#ffd429', shape: 'chest', gem: true },
  'Sealed Crate': { many: 'Sealed Crates', color: '#ff7d3d', shape: 'crate', mark: 'lock' },
  'Gear Template Crate': { many: 'Gear Template Crates', color: '#35e3d2', shape: 'crate', mark: 'gear' },
  Aurylene: { many: 'Aurylenes', color: '#b875ff', shape: 'crystal' },
  Puzzle: { many: 'Puzzles without a chest', color: '#ffffff', shape: 'puzzle' },
  Fog: { many: 'Optical Fogs', color: '#cfd8e6', shape: 'fog' },
  Ticks: { many: 'Ticks where I already have it', color: '#ffffff', shape: 'tick' },
};
const CHESTS = Object.keys(KINDS).filter(k => ['chest', 'crate'].includes(KINDS[k].shape));
const INK = '#12130c';
// Draws an icon with its middle at x,y; `size` is its full width. A dark edge keeps it readable on any ground.
function drawIcon(g, kind, x, y, size) {
  const { color, shape, mark, gem } = KINDS[kind], box = (a, b, w, h, r = 1.5) => { g.beginPath(); g.roundRect(a, b, w, h, r); }, both = (edge = 3.4) => { g.lineWidth = edge; g.strokeStyle = INK; g.stroke(); g.fillStyle = color; g.fill(); };
  g.save(); g.translate(x, y); g.scale(size / 24, size / 24); g.translate(-12, -12); g.lineJoin = 'round'; g.lineCap = 'round';
  if (shape === 'chest') {
    box(2, 11, 20, 10); both(); g.beginPath(); g.moveTo(2, 9.6); g.lineTo(2, 8.5); g.quadraticCurveTo(2.6, 3.5, 7, 3.5); g.lineTo(17, 3.5); g.quadraticCurveTo(21.4, 3.5, 22, 8.5); g.lineTo(22, 9.6); g.closePath(); both();
    g.fillStyle = INK; g.fillRect(2, 9.6, 20, 1.6);
    if (gem) { g.beginPath(); g.moveTo(12, 6); g.lineTo(16.2, 11.4); g.lineTo(12, 17); g.lineTo(7.8, 11.4); g.closePath(); g.fillStyle = INK; g.fill(); g.beginPath(); g.moveTo(12, 8.6); g.lineTo(14.2, 11.4); g.lineTo(12, 14.3); g.lineTo(9.8, 11.4); g.closePath(); g.fillStyle = '#fff'; g.fill(); }
    else { box(9.6, 8.6, 4.8, 6, 1); g.fillStyle = INK; g.fill(); }
  } else if (shape === 'crate') {
    box(2.5, 3, 19, 18, 2); both(); g.fillStyle = INK;
    if (mark === 'lock') { box(7.4, 11, 9.2, 7, 1); g.fill(); g.lineWidth = 2; g.strokeStyle = INK; g.beginPath(); g.arc(12, 10.6, 3.1, Math.PI, 0); g.stroke(); }
    else { g.beginPath(); for (let i = 0; i < 16; i++) { const r = i % 4 < 2 ? 7 : 5, a = (i - 0.5) * Math.PI / 8; g.lineTo(12 + r * Math.cos(a), 12 + r * Math.sin(a)); } g.closePath(); g.fill(); g.fillStyle = color; g.beginPath(); g.arc(12, 12, 2.3, 0, 7); g.fill(); }
  } else if (shape === 'crystal') {
    g.beginPath(); g.moveTo(12, 1); g.lineTo(19, 9); g.lineTo(12, 23); g.lineTo(5, 9); g.closePath(); both();
    g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.moveTo(12, 1); g.lineTo(12, 23); g.lineTo(5, 9); g.closePath(); g.fill(); g.strokeStyle = INK; g.lineWidth = 1; g.beginPath(); g.moveTo(5, 9); g.lineTo(12, 11); g.lineTo(19, 9); g.stroke();
  } else if (shape === 'puzzle') {
    g.beginPath(); g.moveTo(4, 8); g.lineTo(8.6, 8); g.arc(11, 6, 3, 2.4, 0.74); g.lineTo(18, 8); g.lineTo(18, 11.6); g.arc(20, 14, 3, -2.3, 2.3); g.lineTo(18, 21); g.lineTo(4, 21); g.closePath(); both();
  } else if (shape === 'fog') {
    g.beginPath(); g.moveTo(6.5, 18); g.arc(6.5, 13.5, 4.5, Math.PI / 2, -1.9); g.arc(11.5, 9.5, 5.2, -2.7, -0.3); g.arc(17.5, 13.5, 4.5, -1.5, Math.PI / 2); g.closePath(); both();
  } else { g.strokeStyle = INK; g.lineWidth = 6; const v = () => { g.beginPath(); g.moveTo(5, 12); g.lineTo(10, 17.5); g.lineTo(19.5, 6); g.stroke(); }; v(); g.strokeStyle = color; g.lineWidth = 3; v(); }
  g.restore();
}
if (typeof module !== 'undefined') module.exports = { KINDS, CHESTS, drawIcon };
