// Which puzzle solution to show, and which step of it. No drawing in here, so it can be tested on its own.
// The solutions come from endfieldtools.dev. When it has none, that is what the panel says; nothing is made up.
const NEAR = { seal: 45, fog: 25, pillar: 40 }, CLOSE = 30, KEEP = 90; // metres
const away = (s, at) => Math.hypot(s.x - at.x, (s.y ?? at.y) - at.y, s.z - at.z); // some places come without a height
const pagesOf = s => s.kind === 'pillar' ? s.boards.flatMap((b, board) => b.steps.map((_, step) => ({ board, step }))) : [{}];

class Guide {
  constructor(solutions) {
    this.sites = {}; this.dismissed = new Set(); this.open = null;
    const by = new Map(); // two solutions can belong to one chest: first put the lantern back, then light it
    for (const s of solutions) { const key = s.id || `${s.kind}@${s.x},${s.z}`; if (!by.has(key)) by.set(key, { key, id: s.id || null, map: s.map, x: s.x, y: s.y, z: s.z, list: [] }); by.get(key).list.push(s); }
    for (const site of by.values()) { site.list.sort((a, b) => (b.kind === 'work') - (a.kind === 'work')); site.pages = site.list.flatMap((s, n) => pagesOf(s).map(p => ({ n, ...p }))); (this.sites[site.map] ??= []).push(site); }
    this.withAnswer = new Set([...by.values()].filter(s => s.id).map(s => s.id));
  }
  // The closest puzzle that still matters. wanted(id, kind) says whether the player still needs it and wants to see it.
  closest(at, wanted) {
    let best = null;
    for (const s of this.sites[at.map] || []) { const d = away(s, at); if (d <= (NEAR[s.list[0].kind] || CLOSE) && (!best || d < best.d) && !this.dismissed.has(s.key) && wanted(s.id, s.list[0].kind)) best = { d, s }; }
    return best && best.s;
  }
  // Called often: closes the solution when the player walked away or already has the chest.
  look(at, wanted, found) {
    if (this.open && (!at || at.map !== this.open.site.map || away(this.open.site, at) > KEEP || (this.open.site.id && found(this.open.site.id)))) this.open = null;
    return this.open ? { ...this.open, isOpen: true } : at && this.closest(at, wanted) ? { site: this.closest(at, wanted), page: 0, isOpen: false } : null;
  }
  // The key: open it, then one step further, and after the last step close it. `nearest` is the closest unopened thing, for when there is no solution.
  next(at, wanted, nearest) {
    if (this.open) { if (++this.open.page >= this.open.site.pages.length) this.open = null; return true; }
    const site = this.closest(at, wanted) || (nearest && { key: nearest.id, id: nearest.id, map: nearest.map, x: nearest.x, y: nearest.y, z: nearest.z, type: nearest.type, puzzle: nearest.puzzle, list: [], pages: [{ n: -1 }] });
    if (!site) return false;
    this.open = { site, page: 0 }; return true;
  }
  // One step back; before the first step it closes. When only the small card shows, that card goes away.
  back(at, wanted) {
    if (this.open) { if (--this.open.page < 0) this.open = null; return true; }
    const s = at && this.closest(at, wanted); if (s) this.dismissed.add(s.key); return !!s;
  }
}
if (typeof module !== 'undefined') module.exports = { Guide, pagesOf, away };
