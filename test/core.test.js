// Plays short stories through the decision logic. Run: npm test
const { Tracker, isClear } = require('../core'), all = require('../data/chests.json');
let bad = 0; const check = (name, ok, extra = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${ok ? '' : extra}`); };
const C = (id, x, z, oroberyl, type = 'Normal Chest', y = 0) => ({ id, map: 'm', level: 'l', type, x, y, z, oroberyl });
function world(chests, memory, found = [], aurylenes = []) {
  const log = [], w = { t: 0, log, found: new Map(found.map(i => [i, { at: 0, by: 'site' }])) }; w.k = new Tracker(chests, w.found, e => log.push(e), memory, aurylenes);
  // Stand at x,z for some seconds while the screen shows something. Position once a second, a look every 400 ms.
  w.stay = (x, z, secs, r = {}) => { for (const end = w.t + secs * 1000; w.t < end; w.t += 200) { if (w.t % 1000 === 0) w.k.position({ online: true, map: 'm', level: 'l', pos: { x, y: r.y || 0, z } }, w.t); if (w.t % 400 === 0) w.k.reading({ card: r.card ? ['Acquired', '30'] : [], list: r.list ? ['Acquired', r.list] : [], prompt: r.prompt ? [r.prompt] : [], hud: r.menu ? [] : ['Explore'], fight: !!r.fight }, w.t); } };
  w.ids = by => [...w.found].filter(([, v]) => !by || v.by === by).map(([i]) => i).join(); w.says = type => log.filter(e => e.type === type).length; return w;
}
const trust = { promptBefore: 3 };
let w;
w = world([C('a', 0, 0, 30), C('b', 40, 0, 15)]); w.stay(1, 0, 2, { prompt: 'Open' }); w.stay(1, 0, 1.2, { card: 1 }); w.stay(1, 0, 3, { list: 'Oroberyl x 30' }); w.stay(1, 0, 8);
check('opening a chest marks exactly that chest, once', w.ids() === 'a' && w.says('found') === 1, w.ids()); check('and learns that a prompt comes before opening', w.k.memory.promptBefore === 1 && w.k.canTrustGone());
w = world([C('a', 0, 0, 30)]); w.stay(1, 0, 1, { card: 1 }); w.stay(1, 0, 3, { menu: 1 }); w.stay(1, 0, 1, { card: 1 }); w.stay(1, 0, 3, { list: 'Oroberyl x 30' });
check('a menu in the middle does not count twice', w.says('found') === 1);
w = world([C('a', 0, 0, 30), C('b', 4, 0, 30)]); w.stay(0, 0, 1, { card: 1 }); w.stay(0, 0, 3, { menu: 1 }); w.stay(0, 0, 1, { card: 1 }); w.stay(0, 0, 3, { list: 'Oroberyl x 30' }); w.stay(0, 0, 4, {}); w.stay(0, 0, 3, { list: 'Oroberyl x 30' });
check('and never marks the neighbour with the same reward', w.ids() === 'a', w.ids());
w = world([C('a', 0, 0, 30)]); w.stay(1, 0, 3, { list: 'Oroberyl x 30' }); check('a missed card is caught by the reward list (chest 3 in the real test)', w.ids() === 'a');
w = world([C('a', 0, 0, 30)]); w.stay(1, 0, 3, { list: 'Valley Stock Bill x 190', prompt: 'Chromatic Lipids' }); check('enemy drops beside a chest mark nothing', w.ids() === '');
w = world([C('a', 0, 0, 30)]); w.stay(1, 0, 0.3, { list: 'Oroberyl x 30' }); check('a single look is not enough', w.ids() === '');
w = world([C('a', 0, 0, 30)]); w.stay(30, 0, 3, { card: 1, list: 'Oroberyl x 30' }); check('a reward far from any chest marks nothing', w.ids() === '' && w.says('ask') === 0);
w = world([C('a', 0, 0, 15), C('b', 1.5, 0, 30)]); w.stay(0.6, 0, 1, { card: 1 }); check('two chests side by side: waits', w.ids() === ''); w.stay(0.6, 0, 3, { list: 'Oroberyl x 30' }); check('then the reward decides', w.ids() === 'b', w.ids());
w = world([C('a', 0, 0, 30), C('b', 1.5, 0, 30)]); w.stay(0.6, 0, 1, { card: 1 }); w.stay(0.6, 0, 3, { list: 'Oroberyl x 30' }); w.stay(0.6, 0, 9); check('same reward side by side: asks, never guesses', w.ids() === '' && w.says('ask') >= 1); w.k.confirm(w.t); check('Insert answers it', w.found.size === 1);
w = world([C('a', 0, 0, 15), C('b', 3.5, 0, 30)]); w.stay(0.1, 0, 1, { card: 1 }); w.stay(0.1, 0, 3, { list: 'Oroberyl x 30' }); check('a wrong pick is corrected by the reward', w.ids() === 'b' && w.says('removed') === 1, w.ids());
w = world([C('a', 0, 0, 30), C('b', 6, 0, 15)]); w.stay(0, 0, 1, { card: 1 }); w.stay(6, 0, 1, { card: 1 }); w.stay(6, 0, 2, { list: 'Oroberyl x 30' }); w.stay(6, 0, 2, { list: 'Oroberyl x 15' }); check('two chests opened quickly are both marked', w.ids() === 'a,b', w.ids());
w = world([C('a', 0, 0, 30)], trust); w.stay(1, 0, 4); check('gone: marked by itself', w.ids('gone') === 'a');
w = world([C('a', 0, 0, 30)]); w.stay(1, 0, 4); check('gone: only asks until it has seen a real opening', w.ids() === '' && w.says('ask') === 1); w.k.confirm(w.t); check('Insert answers that too', w.ids('you') === 'a');
w = world([C('a', 0, 0, 30)], trust); w.stay(1, 0, 8, { prompt: 'Storage Crate' }); check('gone: never while there is something to press', w.ids() === '' && w.says('ask') === 0);
w = world([C('a', 0, 0, 30)], trust); w.stay(1, 0, 8, { menu: 1 }); check('gone: never in a menu or cutscene', w.ids() === '');
w = world([C('a', 0, 0, 30)], trust); w.stay(1, 0, 8, { fight: 1 }); check('gone: never during a fight', w.ids() === ''); w.stay(1, 0, 1); check('gone: the time in a fight does not count', w.ids() === ''); w.stay(1, 0, 3); check('gone: judged once the fight is over', w.ids('gone') === 'a');
w = world([C('a', 0, 0, 30)], trust); w.stay(1, 0, 1.2); w.t += 8000; w.stay(1, 0, 0.8); check('gone: a time without any picture of the game does not count as waiting there', w.ids() === '', w.ids()); w.stay(1, 0, 4); check('and it is judged afresh', w.ids('gone') === 'a');
w = world([C('a', 0, 0, 30)], trust); w.stay(1, 0, 1.2); w.stay(1, 0, 0.8, { menu: 1 }); w.stay(1, 0, 2); check('gone: a moment of unreadable screen does not stop it', w.ids('gone') === 'a');
w = world([C('a', 0, 0, 30)], trust); w.stay(1, 0, 1.2); w.stay(1, 0, 6, { menu: 1 }); w.stay(1, 0, 1.2); check('gone: time spent in a menu does not count', w.ids() === '');
w = world([C('a', 0, 0, 30)], trust); w.stay(1, 0, 1.6); w.stay(9, 0, 5); check('gone: never when only running past', w.ids() === '');
w = world([C('a', 0, 0, 30, 'Normal Chest', 8)], trust); w.stay(0, 0, 6); check('gone: never for a chest on another floor', w.ids() === '');
w = world([C('a', 0, 0, 100, 'Sealed Crate')], trust); w.stay(1, 0, 6); check('gone: never for a Sealed Crate', w.ids() === '');
w = world([C('a', 0, 0, 30)], trust); w.stay(1, 0, 4); w.k.undo(w.t); w.stay(1, 0, 8); check('undo is remembered: not guessed again', w.ids() === '');
w = world([C('a', 0, 0, 30)], { promptBefore: 1, noPromptBefore: 2 }); w.stay(1, 0, 4); check('gone: asks if prompts turn out unreliable', w.ids() === '' && w.says('ask') === 1);
w = world([C('a', 0, 0, 30)], trust); w.stay(1, 0, 4); w.stay(1, 0, 1, { card: 1 }); check('gone but then opened: corrected and counted as a mistake', w.ids('opened') === 'a' && w.k.memory.goneWrong === 1, w.ids());
w = world([C('a', 0, 0, 30), C('b', 4, 0, 30)], {}, ['a']); w.stay(0, 0, 1, { card: 1 }); w.stay(0, 0, 3, { list: 'Oroberyl x 30' }); check('a chest ticked beforehand does not push the mark to its neighbour', w.ids() === 'a', w.ids());
w = world([C('a', 0, 0, 30)]); w.k.position({ online: false, map: 'm', level: 'l', pos: { x: 0, y: 0, z: 0 } }, 0); w.k.reading({ card: ['Acquired'], list: [], prompt: [], hud: [] }, 100); check('no live position: marks nothing', w.ids() === '');
w = world([C('a', 0, 0, 30)]); w.k.undo(0, 'a'); w.found.set('a', { by: 'skport' }); w.k.undo(1, 'a'); check('something you undid is not imported again', w.k.import(['a'], 'skport', 2) === 0 && w.ids() === '');
// ---------- Aurylenes ----------
const { far } = require('../core'), A = (id, x, z, y = 1, more = {}) => ({ id, map: 'm', level: 'l', type: 'Aurylene', x, y, z, ...more }), au = (list, memory = {}) => world([], memory, [], list);
// Run along x at some speed. SKPORT tells the position once a second and `late` ms late; the game's text is at once.
function run(w, x0, x1, speed, { z = 0, y = 0, late = 1500, picks = [], show = {} } = {}) {
  const t0 = w.t, dir = Math.sign(x1 - x0), end = t0 + 1000 * Math.abs(x1 - x0) / speed, at = t => x0 + dir * speed * Math.max(0, Math.min(end, t) - t0) / 1000;
  for (; w.t < end + 6000; w.t += 200) { if (w.t % 1000 === 0) w.k.position({ online: true, map: 'm', level: 'l', pos: { x: at(w.t - late), y, z } }, w.t);
    const got = picks.some(p => { const s = t0 + 1000 * Math.abs(p - x0) / speed + 300; return w.t >= s && w.t < s + 3000; });
    if (w.t % 400 === 0) w.k.reading({ card: [], list: got ? ['Acquired', 'Aurylene of Valley IV x 1'] : [], prompt: [], hud: ['Explore'], fight: false, ...show }, w.t); }
}
w = au([A('a', 0, 0)]); run(w, -20, 20, 6); check('Aurylene: running through its spot with nothing picked up marks it as already gone', w.ids('gone') === 'a' && w.says('found') === 1, w.ids());
w = au([A('a', 0, 0)]); run(w, -20, 20, 6, { picks: [0] }); check('Aurylene: picked up while running, with a late position', w.ids('picked') === 'a' && w.says('found') === 1 && w.k.memory.auryleneWrong === 0, w.ids());
for (const late of [0, 1000, 2000, 2600]) for (const speed of [3, 6, 8.5]) { w = au([A('a', 0, 0)]); run(w, -30, 30, speed, { picks: [0], late }); check(`Aurylene: picked up at ${speed} m/s, position ${late} ms late`, w.ids('picked') === 'a', JSON.stringify([...w.found])); }
w = au([A('a', 0, 0), A('b', 10, 0)]); run(w, -30, 40, 6, { picks: [0, 10] }); check('Aurylene: two in a row are both marked, nothing is left to ask', w.ids('picked') === 'a,b' && !w.k.asking, JSON.stringify([...w.found]));
w = au([A('a', 0, 0), A('b', 10, 0)]); run(w, -30, 40, 6, { picks: [10] }); check('Aurylene: one gone earlier, the next picked up: both are found', w.ids() === 'a,b', w.ids()); check('and that is not counted as a mistake', w.k.memory.auryleneWrong === 0);
w = au([A('a', 0, 0, 3.16)]); w.stay(2.45, 2.8, 6); check('Aurylene: standing 3.7 m beside and 3.2 m below it, as in real play, marks it', w.ids('gone') === 'a', w.ids());
w = au([A('a', 0, 0, 3.16)]); w.stay(2.45, 2.8, 3); check('Aurylene: but not at once', w.ids() === '');
w = au([A('a', 0, 3)]); run(w, -30, 30, 5); check('Aurylene: running past 3 m beside it marks nothing', w.ids() === '', w.ids());
w = au([A('a', 0, 0, 7)]); run(w, -20, 20, 6); w.stay(0, 0, 10); check('Aurylene: one on another floor is left alone', w.ids() === '');
w = au([A('a', 0, 0, -4)]); run(w, -20, 20, 6); w.stay(0, 0, 10); check('Aurylene: one below a bridge is left alone', w.ids() === '');
w = au([A('a', 0, 0)]); run(w, -80, 80, 16); check('Aurylene: riding a zipline through it marks nothing', w.ids() === '', w.ids());
w = au([A('a', 0, 0)]); w.stay(-60, 0, 3); w.stay(60, 0, 8); check('Aurylene: fast travel over it marks nothing', w.ids() === '');
for (const [name, show] of [['during a fight', { fight: true }], ['in a menu, or when switched off', { hud: [] }]]) { w = au([A('a', 0, 0)]); run(w, -20, 20, 6, { show }); w.stay(2, 0, 8, show.fight ? { fight: 1 } : { menu: 1 }); check(`Aurylene: ${name} nothing is judged`, w.ids() === '', w.ids()); }
w = au([A('a', 0, 0)]); w.stay(2, 0, 10, { prompt: 'Talk' }); check('Aurylene: standing beside it while busy with something else marks nothing', w.ids() === '');
w = au([A('a', 0, 0, 1, { puzzle: true })]); w.stay(3, 0, 10); check('Aurylene of a puzzle: standing beside it says nothing', w.ids() === '' && w.says('ask') === 0); w.stay(0.5, 0, 40); check('Aurylene of a puzzle: at its very spot it asks, once', w.ids() === '' && w.says('ask') === 1, w.says('ask')); 
w = au([A('a', 0, 0, 1, { puzzle: true })]); w.stay(0.5, 0, 6); w.k.confirm(w.t); check('and the key answers it', w.ids('you') === 'a');
w = au([A('a', 0, 0)]); w.stay(2, 0, 6); check('Aurylene: undo', w.ids('gone') === 'a' && !!w.k.undo(w.t) && w.ids() === ''); w.stay(2, 0, 10); run(w, -20, 20, 6); check('is remembered', w.ids() === '', w.ids()); w.stay(2, 0, 3, { list: 'Aurylene of Valley IV x 1' }); w.stay(2, 0, 3); check('until it is really picked up', w.ids('picked') === 'a', w.ids());
w = au([A('a', 0, 0), A('b', 50, 0), A('c', 100, 0)]); for (const x of [0, 50]) { w.stay(x + 3, 0, 7); w.stay(x + 0.5, 0, 3, { list: 'Aurylene of Wuling x 1' }); w.stay(x + 25, 0, 6); }
check('Aurylene: taken for gone but then picked up: corrected and counted', w.ids('picked') === 'a,b' && w.k.memory.auryleneWrong === 2, JSON.stringify([...w.found])); w.stay(103, 0, 8); check('and after two such mistakes it asks instead', !w.found.has('c') && w.says('ask') === 1);
w = au([A('a', 0, 0)]); w.stay(18, 0, 3, { list: 'Aurylene of Wuling x 1' }); w.stay(18, 0, 5); check('Aurylene: one that flew off and was caught 18 m away: asks', w.ids() === '' && w.says('ask') === 1 && !!w.k.asking); w.k.confirm(w.t); check('and the key marks it', w.ids('you') === 'a');
w = au([A('a', 0, 0)]); w.stay(80, 0, 3, { list: 'Aurylene of Wuling x 1' }); w.stay(80, 0, 6); check('Aurylene: one from a quest or shop marks nothing', w.ids() === '' && w.says('ask') === 0);
{ // Every real Aurylene with its real neighbours: running through it, standing beside it, and passing 15 other ways that must stay silent.
  const every = require('../data/aurylenes.json'); let gone = 0, picked = 0, beside = 0, plain = 0, puzzles = 0, asked = 0, other = 0;
  for (const c of every) { const near = every.filter(o => o.map === c.map && far(o, c) < 80).map(o => ({ ...o, map: 'm', level: 'l' })), feet = c.y - 1, only = w => [...w.found.keys()].every(id => id === c.id);
    let a = au(near); run(a, c.x - 6, c.x + 6, 6, { z: c.z, y: feet }); if (c.puzzle) { puzzles++; if (!a.found.size) asked++; } else { plain++; if (a.found.get(c.id)?.by === 'gone') gone++; } if (!only(a)) other++;
    a = au(near); run(a, c.x - 6, c.x + 6, 6, { z: c.z, y: feet, picks: [c.x] }); if (a.found.get(c.id)?.by === 'picked') picked++; if (!only(a)) other++;
    a = au(near); a.stay(c.x + 3, c.z, 6, { y: feet - 1 }); if (a.found.has(c.id)) beside++; if (!only(a)) other++; }
  check(`all ${every.length} real Aurylenes: picked up ${picked}, already gone ${gone} of ${plain}, waiting beside ${beside} of ${plain}, ${asked} of ${puzzles} puzzle ones not guessed, ${other} wrong ones marked`, picked === every.length && gone === plain && beside === plain && asked === puzzles && other === 0); }
// ---------- Kinds the player switched off: marked when clear, but without a word and without a question ----------
const off = (w, ...kinds) => { w.k.quiet = k => kinds.includes(k); w.show = k => !kinds.includes(k); return w; }, loud = w => w.log.filter(e => ['found', 'area', 'removed', 'ask'].includes(e.type) && !e.quiet).length, G = 'Gear Template Crate';
w = off(au([A('a', 0, 0)]), 'Aurylene'); run(w, -20, 20, 6, { picks: [0] }); check('off: one picked up is still marked, silently', w.ids('picked') === 'a' && loud(w) === 0, JSON.stringify(w.log)); check('off: so undo has nothing to take back', w.k.undo(w.t) === null && w.ids() === 'a');
w = off(world([C('c', 100, 0, 30)], trust, [], [A('a', 0, 0)]), 'Aurylene'); w.stay(101, 0, 1, { card: 1 }); w.stay(101, 0, 3); run(w, -20, 20, 6); check('off: undo still means the last thing the player was told about', w.ids() === 'a,c' || w.ids() === 'c,a', w.ids()); check('and takes that back', w.k.undo(w.t)?.id === 'c' && w.ids() === 'a');
w = off(au([A('a', 0, 0, 1, { puzzle: true })]), 'Aurylene'); w.stay(0.5, 0, 40); check('off: no question', w.ids() === '' && w.says('ask') === 0 && !w.k.asking); w.k.quiet = () => false; w.stay(30, 0, 3); w.stay(0.5, 0, 40); check('off, then on again: it asks', w.says('ask') === 1);
w = au([A('a', 0, 0, 1, { puzzle: true })]); w.stay(0.5, 0, 6); check('a question that is open', !!w.k.asking); off(w, 'Aurylene'); check('is gone at once when its kind is switched off, also for the key', w.k.view(w.t, new Set(), null, w.show).asking === false && w.k.confirm(w.t, w.show) === null && w.ids() === '');
w = off(au([A('a', 0, 0)]), 'Aurylene'); w.stay(2, 0, 3.4); check('off: the panel does not say it is checking', w.k.view(w.t, new Set(), null, w.show).checking === null && w.k.view(w.t).checking === 'Aurylene');
w = off(world([C('g', 0, 0, 0, G), C('n', 3, 0, 30)]), G); w.stay(0.2, 0, 8); check('off: no question about a Gear Template Crate either, nor about its neighbour instead', w.ids() === '' && w.says('ask') === 0); w.stay(3.2, 0, 4); check('off: the neighbour is asked about at its own spot', w.says('ask') === 1 && w.k.asking.options[0].chest.id === 'n');
w = off(world([C('c', 0, 0, 30), C('g', 50, 0, 0, G)], {}, [], [A('a', 90, 0)]), G, 'Aurylene'); w.k.mark({ id: 'c', type: 'Normal Chest' }, 'opened', 1); w.k.finish({ name: 'x', kinds: ['gear'], ids: ['g'] }, 2); check('off: an area where only hidden things are finished says nothing', w.ids() === 'c,g' && w.log.at(-1).quiet === true && w.k.undo(3)?.id === 'c' && w.ids() === 'g');
{ w = world([C('c', 0, 0, 30), C('d', 20, 0, 30, 'Sealed Crate'), C('g', 5, 0, 0, G)], {}, ['c'], [A('a', 9, 0, 7)]); w.stay(1, 0, 1); const v = w.k.view(w.t).area; check('Gear Template Crates do not count as chests, but have their own number', v.total === 2 && v.found === 1 && v.kinds[G].total === 1 && v.aurylenes.total === 1, JSON.stringify(v)); check('the panel gets the height of everything around', w.k.view(w.t).around.find(n => n.id === 'a').y === 7); }
{ const { rise, CHESTS, EXTRAS } = require('../icons'); check('up, down or the same floor', rise(103, 100) === 1 && rise(97, 100) === -1 && rise(102.9, 100) === 0 && rise(97.1, 100) === 0 && rise(undefined, 100) === 0 && rise(100, undefined) === 0); check('an arrow does not flicker at the limit', rise(102.5, 100, 1) === 1 && rise(101.9, 100, 1) === 0 && rise(97.5, 100, -1) === -1); check('what counts as a chest', CHESTS.length === 5 && !CHESTS.some(k => EXTRAS.includes(k)) && all.filter(c => CHESTS.includes(c.type)).length === 984 && all.filter(c => c.type === G).length === 28); }
// Every real chest: open it from 8 sides, up to 2 m away, with its real reward.
let tries = 0, right = 0, wrong = 0, asked = 0;
for (const c of all) for (let i = 0; i < 8; i++) { const log = [], found = new Map(), k = new Tracker(all.filter(o => o.map === c.map && Math.abs(o.x - c.x) < 30 && Math.abs(o.z - c.z) < 30), found, e => log.push(e)), a = i * Math.PI / 4, pos = { x: c.x + 1.6 * Math.cos(a), y: c.y, z: c.z + 1.6 * Math.sin(a) };
  const r = (card, list) => ({ card: card ? ['Acquired'] : [], list: list ? ['Acquired', `Oroberyl x ${c.oroberyl}`] : [], prompt: [], hud: ['Explore'] }); let t = 0; const step = q => { k.position({ online: true, map: c.map, level: c.level, pos }, t); k.reading(q, t); t += 400; };
  step(r(0)); step(r(1)); step(r(1)); for (let j = 0; j < 4; j++) step(r(0, c.oroberyl)); for (let j = 0; j < 26; j++) step({ card: [], list: [], prompt: ['x'], hud: [] });
  tries++; if (found.size === 1 && found.has(c.id)) right++; else if (found.size) wrong++; else asked++; }
check(`all ${all.length} real chests from 8 sides: ${(100 * right / tries).toFixed(1)}% marked by itself, ${asked} asked, ${wrong} wrong`, wrong === 0);
console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); process.exitCode = bad ? 1 : 0;
