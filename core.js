// The overlay's decisions, with no Electron in here so they can be tested on their own.
// The rules come from the in-game test of 31 Dec 2026.
const { CHESTS } = require('./icons');

// ---------- Live position (SKPORT's live message) ----------
function readPosition(text) {
  let m; try { m = JSON.parse(text); } catch { return null; }
  const d = m && m.data;
  if (!d || typeof d.isOnline !== 'boolean') return null;
  const p = d.pos, ok = p && [p.x, p.y, p.z].every(Number.isFinite);
  return { online: d.isOnline, map: d.mapId || String(d.levelId || '').split('_')[0] || null, level: d.levelId ?? null, pos: ok ? { x: p.x, y: p.y, z: p.z } : null };
}

const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

// ---------- Reading the screen ----------
// The game says "Acquired" in two places:
//   card: over the character, only when a chest opens. It fades in, so its first letters are sometimes misread.
//   list: on the left, for everything picked up, enemy drops too. Only an Oroberyl amount there points to a chest.
const AMOUNTS = [15, 30, 60, 100, 150]; // every Oroberyl amount a chest gives; anything else is a misread
const cardShown = card => card.some(l => /^\W*\w?cqu\S{2,6}$/i.test(l.trim()));
function oroberylGained(list) {
  if (!list.some(l => /^\W*\w?cqui/i.test(l))) return null;
  const m = list.join('\n').match(/or[o0]ber\w{1,3}\s*[x×*]\s*(\d+)/i);
  return m && AMOUNTS.includes(+m[1]) ? +m[1] : null;
}
// The game's own name for one is "Aurylene of Valley IV" or "Aurylene of Wuling". Sealing Aurylenes and Aurylene Crystals are something else.
const auryleneGained = list => list.some(l => /^\W*\w?cqui/i.test(l)) && list.some(l => /\baur\S{3,6}\s+of\b/i.test(l));
const promptText = prompt => prompt.filter(l => /[a-z]{3}/i.test(l)).join(' / '); // "press F" choices beside the character
const exploring = hud => hud.some(l => /exp[l1i]|[l1i]or[eo]/i.test(l)); // the normal walking view, not a menu, cutscene or factory mode

// ---------- Deciding which chest ----------
const REACH = 5; // metres. In the test the player stood 0.7 to 1.6 m away when a chest opened.
const GONE_REACH = 2, GONE_MS = 2500, GONE_LOOKS = 5;
// An Aurylene is collected by touching it, with nothing to press. So there are two signs that one was collected earlier:
//   touch: the player's way went through its spot and nothing was picked up. Riding a zipline through one does not collect it, so not when faster than running.
//   stay: the player waited right beside or below its spot. On 31 Dec 2026 that was 3.7 m to the side of one 3.2 m higher.
// Two Aurylenes are never closer together than 9.5 m, so neither can mean the wrong one.
const TOUCH = { side: 1.2, low: -1, high: 2.2, wait: 4000, speed: 9 }, STAY = { side: 4.5, low: -1.5, high: 3.5, ms: 4000, looks: 7 };
const within = (n, zone) => n.side <= zone.side && n.height >= zone.low && n.height <= zone.high;
// How close the way from a to b came to c: to the side, and how much higher c is there.
function passing(c, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, long = dx * dx + dz * dz, k = long ? Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.z - a.z) * dz) / long)) : 0;
  return { chest: c, side: Math.hypot(a.x + k * dx - c.x, a.z + k * dz - c.z), height: c.y - a.y - k * (b.y - a.y) };
}
// Clear = no other chest could be meant instead, even if the position is 2 m off.
const isClear = near => near.length === 1 || (near.length > 1 && near[1].distance > near[0].distance + 2);

class Tracker {
  // found: Map of chest id -> { at, by }. tell(event) is called for every decision.
  // Aurylenes have rules of their own: pickedUp and checkAurylenes.
  constructor(chests, found, tell, memory = {}, aurylenes = []) {
    this.found = found; this.tell = tell; this.byMap = {}; this.aurylenes = {};
    for (const c of chests) (this.byMap[c.map] ??= []).push(c);
    for (const a of aurylenes) (this.aurylenes[a.map] ??= []).push(a);
    this.pickup = { seen: 0, first: 0, last: -1e9, used: false }; this.picking = null; this.touches = new Map(); this.stay = null; this.readAt = -1e9; this.askedFor = new Set(); this.walkedAt = this.foughtAt = -1e9;
    this.memory = Object.assign({ promptBefore: 0, noPromptBefore: 0, notGone: [], removed: [], goneWrong: 0, auryleneWrong: 0 }, memory);
    this.trail = []; this.opens = []; this.lastCard = -1e9; this.amount = { value: null, first: 0, last: -1e9, used: false };
    this.dwell = null; this.prompts = []; this.asking = null;
    this.quiet = () => false; // quiet(kind): the player does not want to hear about this kind. It is still marked when that is clear, but without a word and without a question.
  }

  position(p, t) {
    if (!p.online || !p.pos) return;
    if (this.here && this.here.map !== p.map) this.trail = [];
    this.here = { t, map: p.map, level: p.level, ...p.pos };
    const from = this.trail[this.trail.length - 1]; this.trail.push(this.here); while (this.trail[0].t < t - 20000) this.trail.shift();
    if (from && t - from.t < 2500 && far(from, this.here) <= TOUCH.speed * (t - from.t) / 1000 + 0.5) for (const a of this.aurylenes[p.map] || []) {
      if (this.found.has(a.id) || this.touches.has(a.id) || this.undone(a.id)) continue; const n = passing(a, from, this.here); if (within(n, TOUCH)) this.touches.set(a.id, { ...n, t });
    }
  }

  live(t) { return this.here && t - this.here.t < 4000 ? this.here : null; }

  near(at, reach = Infinity, from = this.byMap) {
    return (from[at.map] || []).map(chest => ({ chest, distance: far(chest, at), height: chest.y - at.y })).filter(n => n.distance <= reach).sort((a, b) => a.distance - b.distance);
  }

  // Chests the player was next to at any moment since `from`.
  passed(from) {
    const best = new Map();
    for (const at of this.trail) if (at.t >= from) for (const n of this.near(at, REACH)) if (!best.has(n.chest.id) || best.get(n.chest.id).distance > n.distance) best.set(n.chest.id, n);
    return [...best.values()].sort((a, b) => a.distance - b.distance);
  }

  // r: { card, list, prompt, hud }, each a list of text lines, and fight: true during one.
  reading(r, t) {
    if (t - this.readAt > 3000) this.dwell = this.stay = null; this.readAt = t; // nothing was seen for a while, so that time does not count as waiting beside something
    const here = this.live(t), text = promptText(r.prompt);
    if (text) this.prompts.push({ t, text }); while (this.prompts.length && this.prompts[0].t < t - 6000) this.prompts.shift();
    this.opens = this.opens.filter(o => o.t > t - 20000);

    if (cardShown(r.card)) {
      const again = t - this.lastCard < 1200; this.lastCard = t;
      // A menu can hide the card and bring it back. Same place, same chest.
      if (here && !again && !this.opens.some(o => far(o.at, here) < 1.5)) this.open(t, here, null);
    }
    const n = oroberylGained(r.list), a = this.amount;
    if (n !== null) {
      if (n !== a.value || t - a.last > 3000) Object.assign(a, { value: n, first: t, used: false });
      else if (!a.used) { a.used = true; this.gained(n, t, here); } // read the same twice, so not a misread
      a.last = t;
    }
    for (const o of this.opens) if (!o.chest && !o.asked && t - o.t > 9000) { o.asked = true; this.ask(o.options.filter(x => !this.found.has(x.chest.id)), 'opened', t); }
    const p = this.pickup;
    if (auryleneGained(r.list)) { if (t - p.last > 3000) Object.assign(p, { seen: 0, first: t, used: false }); p.last = t; if (++p.seen >= 2 && !p.used) { p.used = true; this.picking = p.first; } }
    if (this.picking !== null && this.pickedUp(this.picking, t, here)) this.picking = null;
    this.checkGone(r, t, here, text); this.checkAurylenes(r, t, here, text);
    const q = this.asking; if (q) { q.options = q.options.filter(o => !this.found.has(o.chest.id)); if (!q.options.length || this.quiet(q.options[0].chest.type) || (here && (t - q.t > 30000 || !q.options.some(o => far(o.chest, here) < q.reach)))) this.asking = null; }
  }

  open(t, at, amount) {
    const options = amount === null ? this.near(at, REACH) : this.passed(t - 10000);
    const o = { t, at: { ...at }, amount, options, chest: null };
    if (!options.length) return; // not at a chest: a quest reward, for example
    if (amount === null) {
      const before = this.prompts.filter(p => p.t >= t - 4000);
      if (options[0].distance < 3) { this.memory[before.length ? 'promptBefore' : 'noPromptBefore']++; this.tell({ type: 'learned', prompt: before.length ? before[before.length - 1].text : null, memory: this.memory }); }
    }
    this.opens.push(o); this.dwell = null;
    const pick = this.choose(o);
    if (pick) this.settle(o, pick, t);
  }

  // The game named an Aurylene in the "Acquired" list, first seen at `first`. The position comes 1 to 2 seconds late, so the player's
  // way to it may only arrive after the text. Returns true once it is settled.
  pickedUp(first, t, here) {
    const best = new Map(), way = this.trail.filter(at => at.t >= first - 4000), late = t - first > 5000 || (here && here.t >= first + 3000);
    for (let i = 0; i < way.length; i++) for (const a of this.aurylenes[way[i].map] || []) {
      const n = passing(a, way[Math.max(0, i - 1)], way[i]), distance = Math.hypot(n.side, n.height); if (distance <= REACH && !(best.get(a.id)?.distance <= distance)) best.set(a.id, { ...n, distance });
    }
    const list = [...best.values()].sort((a, b) => a.distance - b.distance), left = list.filter(n => !this.found.has(n.chest.id));
    if (left.length && isClear(left) && (late || left[0].distance <= 3)) { this.mark(left[0].chest, 'picked', t, { distance: +left[0].distance.toFixed(2) }); return true; }
    if (!late) return false;
    if (left.length) { this.ask(left, 'opened', t); return true; }
    const old = list.find(n => this.found.get(n.chest.id).by === 'gone'), mark = old && this.found.get(old.chest.id);
    if (old) { // it was there after all
      if (mark.at < first - 3000) { this.memory.auryleneWrong++; this.tell({ type: 'learned', auryleneWrong: old.chest.id, memory: this.memory }); }
      this.found.set(old.chest.id, { at: mark.at, by: 'picked' }); return true;
    }
    if (list.length || !here) return true;
    const around = this.near(here, 30, this.aurylenes).filter(n => !this.found.has(n.chest.id)); if (around.length === 1) this.ask(around, 'opened', t, 45); // some fly off and are caught further on
    return true; // none around: from a quest or a shop
  }

  choose(o) {
    let list = o.options;
    if (o.amount !== null) list = list.filter(x => x.chest.oroberyl === o.amount);
    if (!list.length) return null;
    if (isClear(list)) return list[0];
    const left = list.filter(x => !this.found.has(x.chest.id)); // an opened chest is gone, so it can't be opened again
    return left.length && isClear(left) ? left[0] : null;
  }

  settle(o, pick, t) {
    o.chest = pick.chest; if (this.asking) this.asking = null;
    const old = this.found.get(pick.chest.id);
    o.added = !old || old.by === 'gone';
    if (old && old.by === 'gone') { this.memory.goneWrong++; this.tell({ type: 'learned', goneWrong: pick.chest.id, memory: this.memory }); } // it was there after all
    if (o.added) this.mark(pick.chest, 'opened', t, { distance: +pick.distance.toFixed(2), amount: o.amount });
  }

  gained(n, t, here) {
    const waiting = this.opens.filter(o => o.amount === null);
    const o = waiting.find(o => o.chest && o.chest.oroberyl === n) || waiting.find(o => !o.chest && o.options.some(x => x.chest.oroberyl === n)) || waiting.find(o => o.options.some(x => x.chest.oroberyl === n));
    if (o) {
      o.amount = n;
      if (o.chest && o.chest.oroberyl === n) return;
      const pick = this.choose(o);
      if (!pick || (o.chest && o.chest.id === pick.chest.id)) return;
      if (o.chest && o.added) this.unmark(o.chest, 'wrong chest', t); // the reward proves it was a neighbour
      return this.settle(o, pick, t);
    }
    if (!here || this.opens.some(o => o.amount === n && far(o.at, here) < 1.5)) return; // the same list shown again
    this.open(t, here, n);
  }

  // Standing on the spot, in the normal view, with nothing to press there: the chest was opened earlier.
  checkGone(r, t, here, text) {
    const stop = () => { this.dwell = null; };
    if (!here || t - here.t > 2500 || text || this.opens.some(o => t - o.t < 6000) || cardShown(r.card) || r.fight) return stop(); // in a fight even a closed chest offers nothing to press
    if (!exploring(r.hud)) { if (!this.dwell || ++this.dwell.blind > 2) stop(); return; } // a moment's misread only pauses the check
    const next = this.near(here, GONE_REACH).find(n => !this.found.has(n.chest.id));
    if (!next || next.chest.type === 'Sealed Crate' || this.memory.notGone.includes(next.chest.id)) return stop();
    if (!this.dwell || this.dwell.id !== next.chest.id) this.dwell = { id: next.chest.id, type: next.chest.type, since: t, looks: 0, blind: 0, done: false };
    const d = this.dwell; d.looks++; d.blind = 0;
    if (d.done || d.looks < GONE_LOOKS || t - d.since < GONE_MS) return;
    d.done = true;
    // Trusted only once real openings have shown that an unopened chest always has something to press.
    if (this.canTrustGone()) this.mark(next.chest, 'gone', t, { distance: +next.distance.toFixed(2) });
    else this.ask([next], 'gone', t);
  }
  canTrustGone() { return this.memory.goneWrong < 2 && this.memory.promptBefore >= 1 && this.memory.noPromptBefore * 5 <= this.memory.promptBefore; }

  // An Aurylene that is not at its spot any more was collected earlier. Those that belong to a puzzle may only appear once it is solved, so there it asks.
  checkAurylenes(r, t, here, text) {
    if (r.fight) this.foughtAt = t; if (exploring(r.hud)) this.walkedAt = t;
    const settle = (n, how) => {
      if (this.found.has(n.chest.id) || this.undone(n.chest.id)) return;
      if (!n.chest.puzzle && this.canTrustAurylenes()) this.mark(n.chest, 'gone', t, { how, side: +n.side.toFixed(2), height: +n.height.toFixed(2) });
      else if (here && !this.asking && !this.quiet(n.chest.type) && !this.askedFor.has(n.chest.id) && far(n.chest, here) < 10) { this.askedFor.add(n.chest.id); this.ask([n], 'gone', t); }
    };
    for (const [id, n] of this.touches) {
      if (t - n.t < TOUCH.wait && !this.found.has(id)) continue; // the text may still come
      this.touches.delete(id); if (this.found.has(id) || this.undone(id)) continue;
      if (this.pickup.last >= n.t - TOUCH.wait && !n.chest.puzzle) this.mark(n.chest, 'picked', t, { side: +n.side.toFixed(2) }); // two in a row give only one new text
      else if (this.walkedAt >= n.t - 1500 && this.foughtAt < n.t - 3000 && t - n.t < 15000) settle(n, 'touch');
    }
    const stop = () => { this.stay = null; };
    if (!here || t - here.t > 2500 || text || r.fight || this.picking !== null || t - this.pickup.last < 5000 || this.opens.some(o => t - o.t < 6000) || cardShown(r.card)) return stop();
    if (!exploring(r.hud)) { if (!this.stay || ++this.stay.blind > 2) stop(); return; }
    const next = (this.aurylenes[here.map] || []).filter(a => !a.puzzle && !this.found.has(a.id) && !this.undone(a.id)).map(a => passing(a, here, here)).filter(n => within(n, STAY)).sort((a, b) => a.side - b.side)[0];
    if (!next) return stop();
    if (!this.stay || this.stay.id !== next.chest.id) this.stay = { id: next.chest.id, since: t, looks: 0, blind: 0, done: false };
    const d = this.stay; d.looks++; d.blind = 0; if (d.done || d.looks < STAY.looks || t - d.since < STAY.ms) return;
    d.done = true; settle(next, 'stay');
  }
  undone(id) { return this.memory.notGone.includes(id) || this.memory.removed.includes(id); }
  canTrustAurylenes() { return this.memory.auryleneWrong < 2; }

  // The first one is what the key would mark. If the player does not want to hear about that kind, there is no question: about the next one it would be misleading.
  ask(options, why, t, reach = 12) { if (options.length && !this.quiet(options[0].chest.type)) { this.asking = { options, why, t, reach }; this.tell({ type: 'ask', why, chests: options.map(o => o.chest) }); } }

  mark(chest, by, t, more = {}) { const quiet = by !== 'you' && this.quiet(chest.type); this.found.set(chest.id, { at: t, by }); if (!quiet) this.last = { chest, by, t }; this.tell({ type: 'found', chest, by, ...(quiet && { quiet }), ...more }); } // undo is for what the player was told
  // An area the game's own map calls finished. It is one step, so one undo takes all of it back. What the player undid before stays undone.
  finish({ name, kinds, ids }, t) {
    const add = ids.filter(id => !this.found.has(id) && !this.memory.removed.includes(id)); if (!add.length) return 0;
    for (const id of add) this.found.set(id, { at: t, by: 'area' });
    if (this.asking && this.asking.options.some(o => add.includes(o.chest.id))) this.asking = null;
    const quiet = add.every(id => this.quiet(this.typeOf(id))); if (!quiet) this.last = { ids: add, name, t }; this.tell({ type: 'area', name, kinds, ids: add, ...(quiet && { quiet }) }); return add.length;
  }
  typeOf(id) { this.types ??= new Map([this.byMap, this.aurylenes].flatMap(m => Object.values(m).flat()).map(c => [c.id, c.type])); return this.types.get(id); }
  // Ticks made elsewhere, before or outside this app.
  import(ids, by, t) { const add = ids.filter(id => !this.found.has(id) && !this.memory.removed.includes(id)); for (const id of add) this.found.set(id, { at: t, by }); return add.length; }
  // Ticks from the player's website account. A new tick there is the player's word, so it also counts for something undone here before.
  adopt(ids, by, t) { const add = ids.filter(id => !this.found.has(id)); for (const id of add) this.found.set(id, { at: t, by }); this.memory.removed = this.memory.removed.filter(id => !ids.includes(id)); return add.length; }
  drop(ids) { const gone = ids.filter(id => this.found.has(id)); for (const id of gone) { this.learnWrong(id); this.found.delete(id); } return gone.length; }
  learnWrong(id) { for (const list of [this.found.get(id).by === 'gone' && this.memory.notGone, this.memory.removed]) if (list && !list.includes(id)) list.push(id); } // never guess it gone again, never import it again
  unmark(chest, why, t) { this.found.delete(chest.id); this.tell({ type: 'removed', chest, why, ...(why !== 'undone by you' && this.quiet(chest.type) && { quiet: true }) }); }

  // ---------- Keys ----------
  // show(kind): whether the player wants to see this kind. What is hidden is never marked by the key.
  confirm(t, show = () => true) {
    const here = this.live(t);
    const pick = this.asking && show(this.asking.options[0].chest.type) ? this.asking.options[0] : here && this.all(here, 12).find(n => !this.found.has(n.chest.id) && show(n.chest.type));
    this.asking = null;
    if (!pick) return null;
    this.mark(pick.chest, 'you', t); return pick.chest;
  }
  all(at, reach) { return [...this.near(at, reach), ...this.near(at, reach, this.aurylenes)].sort((a, b) => a.distance - b.distance); }
  undo(t, id = null) {
    if (!id && this.last && this.last.ids) { const { ids, name } = this.last, n = this.drop(ids); this.last = null; if (n) this.tell({ type: 'area-undone', name, ids }); return n ? { name } : null; }
    const chest = id ? [this.byMap, this.aurylenes].flatMap(m => Object.values(m).flat()).find(c => c.id === id) : this.last && this.last.chest && this.found.has(this.last.chest.id) ? this.last.chest : null;
    if (!chest || !this.found.has(chest.id)) return null;
    this.learnWrong(chest.id);
    this.unmark(chest, 'undone by you', t); if (this.last && this.last.chest && this.last.chest.id === chest.id) this.last = null;
    return chest;
  }

  // What the panel shows.
  // `me` is the exact place seen on the game's minimap, when there is one. `way` is what travel.js knows: reach(id) says whether something can be walked to from here, next is the one to go to.
  view(t, skipped = new Set(), me = null, show = () => true, way = { reach: () => true, next: null }) {
    let here = this.live(t); if (!here) return null;
    if (me && me.map === here.map) here = { ...here, x: me.x, z: me.z };
    const all = this.all(here).filter(n => show(n.chest.type)), rank = n => n.chest.id === way.next ? 0 : way.reach(n.chest.id) ? 1 : 2, left = all.filter(n => !this.found.has(n.chest.id)).map(n => [rank(n), n]).sort((a, b) => a[0] - b[0] || a[1].distance - b[1].distance).map(p => p[1]), has = c => this.found.has(c.id);
    const crates = (this.byMap[here.map] || []).filter(c => c.level === here.level), area = crates.filter(c => CHESTS.includes(c.type)), aurylenes = (this.aurylenes[here.map] || []).filter(c => c.level === here.level), kinds = {};
    for (const c of [...crates, ...aurylenes]) { const k = kinds[c.type] ??= { total: 0, found: 0 }; k.total++; if (has(c)) k.found++; }
    return { // next: where to go; close: what the player is at, for a note or a puzzle
      here, next: left.filter(n => !skipped.has(n.chest.id)).slice(0, 3), close: left.filter(n => way.reach(n.chest.id)).sort((a, b) => a.distance - b.distance)[0] || null, around: all.filter(n => n.distance < 140 && way.reach(n.chest.id) && (!has(n.chest) || show('Ticks'))).map(n => ({ x: n.chest.x, y: n.chest.y, z: n.chest.z, id: n.chest.id, type: n.chest.type, found: has(n.chest) })),
      area: { id: here.level, total: area.length, found: area.filter(has).length, aurylenes: { total: aurylenes.length, found: aurylenes.filter(has).length }, kinds }, checking: this.dwell && !this.dwell.done && this.dwell.looks >= 2 && show(this.dwell.type) ? 'chest' : this.stay && !this.stay.done && this.stay.looks >= 3 && show('Aurylene') ? 'Aurylene' : null, asking: this.asking && show(this.asking.options[0].chest.type) && { why: this.asking.why, chest: this.asking.options[0].chest },
    };
  }
}

module.exports = { readPosition, cardShown, oroberylGained, auryleneGained, promptText, exploring, isClear, far, Tracker };
