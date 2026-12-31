// Checks the solutions and when they show. Run: npm test
const { Guide, pagesOf, away } = require('../guide'), { explain, NAMES } = require('../solve'), { KINDS } = require('../icons'), { Tracker, auryleneGained } = require('../core');
const solutions = require('../data/solutions.json'), aurylenes = require('../data/aurylenes.json'), chests = require('../data/chests.json');
let bad = 0; const check = (name, ok, extra = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${ok ? '' : extra}`); };
const chest = new Map(chests.map(c => [c.id, c])), au = new Map(aurylenes.map(a => [a.id, a])), all = () => true, none = () => false;
// ---------- the data ----------
check('421 Aurylenes, none of them also a chest', aurylenes.length === 421 && au.size === 421 && aurylenes.every(a => !chest.has(a.id)));
check('every Sealed Crate has its three Sealing Aurylenes', chests.filter(c => c.type === 'Sealed Crate').every(c => solutions.some(s => s.kind === 'seal' && s.id === c.id && s.seals.length === 3)));
check('and they lie within 100 m of it', solutions.filter(s => s.kind === 'seal').every(s => s.seals.every(q => Math.hypot(q[0] - s.x, q[2] - s.z) < 100)));
check('a solution lies exactly on its chest', solutions.filter(s => chest.has(s.id)).every(s => away(s, chest.get(s.id)) < 0.01));
check('every answer points to something that exists', solutions.every(s => s.kind === 'plate' ? s.sequence.every(i => s.plates[i]) : s.kind === 'kaleidograph' ? s.answers.length === 3 && s.answers.every(i => s.panels[i]) : s.kind === 'lantern' ? s.grid.length === 3 && s.grid.every(r => /^[.#]{3}$/.test(r)) : true));
check('pillars end on their own sign', solutions.filter(s => s.kind === 'pillar').every(s => s.boards.every(b => { const at = b.pillars.map(p => p.slot); for (const st of b.steps) { if (at[st.pillar] !== st.path[0]) return false; for (let i = 1; i < st.path.length; i++) { const [p, q] = [st.path[i - 1], st.path[i]]; if (!b.rails.some(r => r.includes(p) && r.includes(q)) || at.includes(q)) return false; } at[st.pillar] = st.path[st.path.length - 1]; } return b.pillars.every((p, n) => b.runes[at[n]] === p.rune); })));
check('every page has a name and a text', solutions.every(s => NAMES[s.kind] && pagesOf(s).every(p => { const t = explain(s, p); return t && !/undefined|NaN/.test(t); })));
check('every kind on the map has an icon', [...chests, ...aurylenes].every(c => KINDS[c.type]));
// ---------- when it shows ----------
const lamp = solutions.find(s => s.kind === 'lantern' && !s.missing), pillar = solutions.find(s => s.kind === 'pillar' && s.boards.length === 3), by = (s, d = 5) => ({ map: s.map, x: s.x + d, y: s.y ?? 0, z: s.z });
let g = new Guide(solutions), v = g.look(by(lamp), id => id === lamp.id, none); check('close to a puzzle the small card shows', v && !v.isOpen && v.site.id === lamp.id);
check('far away it does not', !g.look(by(lamp, 300), id => id === lamp.id, none)); check('nor when the player has the chest or hides that kind', !g.look(by(lamp), none, none));
g.next(by(lamp), id => id === lamp.id); check('the key opens it', g.look(by(lamp), all, none).isOpen); g.next(by(lamp), all); check('and closes it after the last step', !g.open);
g.next(by(lamp), id => id === lamp.id); check('opening the chest closes it', !g.look(by(lamp), none, id => id === lamp.id)); g.next(by(lamp), id => id === lamp.id); g.look(by(lamp, 95), none, none); check('walking away closes it', !g.open);
const only = (id, kind) => kind === 'pillar'; g.next(by(pillar), only); let steps = 1; while (g.next(by(pillar), only) && g.open) steps++; check('pillars go step by step', steps === 10, steps);
g.next(by(pillar), only); g.next(by(pillar), only); g.back(); check('one step back', g.open.page === 0); g.back(); check('back before the first step closes it', !g.open);
g.back(by(pillar), only); check('back on the small card puts it away', !g.look(by(pillar), only, none));
const plain = chests.find(c => !g.withAnswer.has(c.id) && c.map === 'map01'); g = new Guide([]); g.next(by(plain), all, plain); v = g.look(by(plain), all, none); check('no solution: it says so instead of guessing', v.isOpen && v.site.list.length === 0 && v.site.pages.length === 1); check('nothing near: the key does nothing', !new Guide([]).next(by(plain), all, null));
const two = new Guide(solutions).sites.map02.find(s => s.id === 'map02_lv010_37900090139'); check('a missing lantern is put back first', two.list.map(s => s.kind).join() === 'work,lantern' && two.pages.length === 2);
// ---------- Aurylenes ----------
check('the name of an Aurylene is read', auryleneGained(['Acquired', 'Aurylene of Valley IV x 1']) && auryleneGained(['Acquired', 'Aurylene of Wuling x1'])); check('look-alikes are not', !auryleneGained(['Acquired', 'Aurylene Crystal x 5']) && !auryleneGained(['Sealing Aurylene']) && !auryleneGained(['Aurylene of Valley IV']) && !auryleneGained(['Acquired', 'Oroberyl x 30']));
const P = (id, x, type) => ({ id, map: 'm', level: 'l', type, x, y: 0, z: 0, oroberyl: 30 }), A = (id, x) => P(id, x, 'Aurylene');
function walk(auList, steps, chestList = []) { const found = new Map(), log = [], k = new Tracker(chestList, found, e => log.push(e), { promptBefore: 5 }, auList); let t = 0; for (const [x, secs, list] of steps) for (const end = t + secs * 1000; t < end; t += 200) { if (t % 1000 === 0) k.position({ online: true, map: 'm', level: 'l', pos: { x, y: 0, z: 0 } }, t); if (t % 400 === 0) k.reading({ card: [], list: list ? ['Acquired', list] : [], prompt: [], hud: ['Explore'] }, t); } return { found, log, k, t, ids: [...found.keys()].join() }; }
const GOT = 'Aurylene of Valley IV x 1';
check('picking one up marks it', walk([A('a', 0), A('b', 30)], [[0, 3], [12, 3, GOT]]).ids === 'a'); check('once for one pick-up', walk([A('a', 0), A('b', 3.5)], [[0, 2], [1, 5, GOT]]).ids === 'a');
let w = walk([A('a', 0), A('b', 5)], [[2.5, 3], [2.5, 3, GOT], [2.5, 3]]); check('right between two: it asks', w.ids === '' && w.log.some(e => e.type === 'ask')); w.k.confirm(w.t); check('and the key answers', w.found.size === 1);
check('one from a quest marks nothing', walk([A('a', 100)], [[0, 3], [0, 3, GOT]]).ids === ''); check('standing on its spot with nothing picked up counts as already gone', walk([A('a', 0)], [[0, 15]]).ids === 'a'); check('an Aurylene never marks the chest beside it', walk([A('a', 0)], [[0, 1], [0, 3, GOT]], [P('c', 4, 'Normal Chest')]).ids === 'a');
w = walk([A('a', 0)], [[1, 2]], [P('c', 3, 'Normal Chest')]); check('the key marks the nearest of the kinds that show', w.k.confirm(w.t, k => k !== 'Aurylene').id === 'c' && w.k.confirm(w.t).id === 'a'); check('undo works for both', w.k.undo(w.t).id === 'a' && w.k.undo(w.t, 'c').id === 'c');
w = walk([A('a', 0)], [[1, 2]], [P('c', 3, 'Normal Chest')]); let view = w.k.view(w.t, new Set(), null, k => k === 'Aurylene'); check('the map shows only what was chosen', view.around.map(n => n.id).join() === 'a' && view.next.length === 1); view = w.k.view(w.t); check('the count of chests stays a count of chests', view.area.total === 1 && view.area.aurylenes.total === 1);
console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); process.exit(bad ? 1 : 0);
