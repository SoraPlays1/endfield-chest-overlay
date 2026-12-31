// The game's own map counts what was collected in the area it shows: "Valley IV /The Hub" at the top left, "43/43 107/107 11/11" at the bottom.
// That tells for sure when an area is finished. Which ones are missing in an unfinished area it does not say, so those are left alone.
const plain = s => s.toLowerCase().replace(/[^a-z]/g, '');
function apart(a, b) { // how many letters differ, at most
  let row = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
  return row[b.length];
}
// Gear Template Crates have a count of their own there, the last one in the row (seen on 1 Jan 2027).
const COUNTED = { Aurylene: c => c.type === 'Aurylene', crates: c => c.type !== 'Aurylene' && c.type !== 'Gear Template Crate', gear: c => c.type === 'Gear Template Crate' };
// Their totals are small and can be the same as those of another count: Wuling City has 8/8 twice. So that number is only used where the whole row after the crates
// is known from a real picture, and only when all of it was read.
const ROWS = { map02_lv001: [1, 6, 4], map02_lv002: [1, 8, 8], map02_lv003: [5, 3] };
const AGAIN = 700; // ms. The same numbers have to be seen twice, so nothing is taken from the moment the map changes to another area.

class Counter {
  constructor(things, areas) {
    this.areas = {}; this.seen = null;
    for (const c of things) { const a = this.areas[c.level] ??= { level: c.level, name: areas[c.level], plain: plain(areas[c.level] || ''), Aurylene: [], crates: [], gear: [] }; for (const kind of Object.keys(COUNTED)) if (COUNTED[kind](c)) a[kind].push(c.id); }
  }
  // The name stands at the end of its line. Long names may have two letters misread.
  area(lines) {
    const hits = Object.values(this.areas).filter(a => a.plain && lines.some(l => apart(plain(l).slice(-a.plain.length), a.plain) <= (a.plain.length >= 10 ? 2 : 0)));
    return hits.length === 1 ? hits[0] : null;
  }
  // { level, name, Aurylene: 42, crates: 107, gear: 4 }: a number only where the total is exactly the one this app knows. A misread total, or an area the game has changed, gives none.
  read({ area, count }) {
    const a = this.area(area); if (!a) return null;
    const pairs = count.flatMap(l => [...l.matchAll(/(?<![\d/])(\d{1,3}) ?\/ ?(\d{1,3})(?![\d/])/g)].map(m => [+m[1], +m[2]])), out = { level: a.level, name: a.name };
    for (const kind of ['Aurylene', 'crates']) { const own = pairs.filter(p => p[1] === a[kind].length && p[0] <= p[1]); if (own.length === 1) out[kind] = own[0][0]; }
    const row = ROWS[a.level], end = pairs.at(-1); if (row && pairs.slice(-row.length - 2).map(p => p[1]).join() === [a.Aurylene.length, a.crates.length, ...row].join() && end[0] <= end[1]) out.gear = end[0];
    return Object.keys(COUNTED).some(k => k in out) ? out : null;
  }
  // The area on the map, if something in it is finished: { level, name, kinds, ids }. Two looks at pictures of a different size have to agree on each number.
  finished(text, t, size) {
    const r = this.read(text); if (!r) return null;
    if (!this.seen || this.seen.level !== r.level) this.seen = { level: r.level };
    const kinds = [];
    for (const kind of Object.keys(COUNTED)) {
      if (r[kind] === undefined) continue; const before = this.seen[kind], same = before && before.n === r[kind] && t - before.t < 8000;
      if (same && before.size !== size && t - before.t >= AGAIN && r[kind] === this.areas[r.level][kind].length) kinds.push(kind);
      if (!same || before.size === size) this.seen[kind] = { n: r[kind], t, size };
    }
    return kinds.length ? { level: r.level, name: r.name, kinds, ids: kinds.flatMap(k => this.areas[r.level][k]) } : null;
  }
}
module.exports = { Counter };
