// Ways on foot, the route and how it keeps up with the player. Run: node test/route.test.js
const { Ground } = require('../ground'), { Router, best, within, PORT } = require('../route'), { Travel } = require('../travel'), { Tracker } = require('../core'), { restOf } = require('../icons'), KEYS = require('../keys');
const chests = require('../data/chests.json'), aurylenes = require('../data/aurylenes.json'), areas = require('../data/areas.json'), ports = require('../data/teleports.json'); let bad = 0, n = 0;
const check = (name, ok, extra = '') => { n++; if (!ok) bad++; if (!ok || process.env.ALL) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${extra}`); };
const g = new Ground(), r = new Router(g, [...chests, ...aurylenes]), left = l => chests.filter(c => c.level === l && c.type !== 'Gear Template Crate'), line = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), LEVELS = [...new Set(chests.map(c => c.level))];

// ---------- The ground ----------
check('every chest, Aurylene and teleport point has a place on the ground', [...chests, ...aurylenes, ...ports].every(c => g.cellOf(c) >= 0));
const off = [...chests, ...aurylenes].filter(c => { const s = g.spot(g.maps[c.map], g.cellOf(c)); return Math.hypot(s.x - c.x, s.z - c.z) > 6; }); check('and that is right beside it', !off.length, off.map(c => c.id).join());
check('the height tells the floor', [...chests, ...aurylenes].filter(c => (g.floorOf[c.id] ?? null) !== g.layerOf(g.maps[c.map], g.cellAt(c.map, c.x, c.y, c.z)).id).length < 20);
check('no ground outside the maps', g.cellAt('map01', 99999, 0, 0) === -1 && g.cellAt('base01', 0, 0, 0) === -1);
// Places where the player really stood when opening a chest (31 Dec 2026 and 1 Jan 2027).
const STOOD = [['map02', -1485, 173, -1869, 'map02_lv011_42200031095'], ['map02', -1523, 245, -1855, 'map02_lv011_42200031162'], ['map02', -1653, 287, -1695, 'map02_lv011_42200031105'], ['map02', -1862, 372, -1727, 'map02_lv011_42200041174'], ['map02', -1729, 244, -1914, 'map02_lv011_42200031007'], ['map02', -1598, 184, -1824, 'map02_lv011_42200150027'], ['map02', 981, 290, 968, 'map02_lv010_37900090003'], ['map02', 867, 283, 1159, 'map02_lv010_37900010478']];
for (const [map, x, y, z, id] of STOOD) { const q = r.here({ map, x, y, z, level: id.slice(0, 11) }, { wanted: [id] }); check('the chest that was opened is right there: ' + id, q.next === id && q.metres < 8 && id in q.near, JSON.stringify(q.metres)); }
// Measured both ways the distance is the same, and never shorter than the straight line.
{ const list = left('map01_lv005').slice(0, 12); let same = true, short = false; for (const a of list) { const s = g.search('map01', g.cellOf(a), { least: 1500 }); for (const b of list) { const d = s.cost(g.cellOf(b)); if (Math.hypot(a.x - b.x, a.z - b.z) > d + 8) short = true; (a.to ??= {})[b.id] = d; } } for (const a of list) for (const b of list) if (Math.abs(a.to[b.id] - b.to[a.id]) > 0.1 * a.to[b.id] + 10) same = false; check('there and back are equally far', same); check('never shorter than a straight line', !short); for (const a of list) delete a.to; }

// ---------- Behind a mountain, or in another area ----------
const HOUSE = { map: 'map02', level: 'map02_lv010', x: 917, y: 284, z: 1166 }, near = (at, more) => r.here(at, { wanted: left(at.level).map(c => c.id), ...more }); // the big house in Si's Painting, a gorge east of it
{ const q = near(HOUSE), across = [...chests, ...aurylenes].filter(c => c.level === 'map02_lv010' && line(c, HOUSE) < 140 && c.x > 1000), inside = chests.filter(c => c.level === 'map02_lv010' && line(c, HOUSE) < 90); check('chests across the gorge do not show', across.length >= 3 && across.every(c => !(c.id in q.near)), across.length); check('those in and around the house do', inside.length >= 4 && inside.every(c => c.id in q.near), inside.filter(c => !(c.id in q.near)).map(c => c.id).join()); }
check('what is right here always shows', within(Infinity, 14, 14, false)); check('what is above or below shows', within(Infinity, 50, 20, true)); check('far around a mountain does not', !within(200, 60, 60, false)); check('a little way round is fine', within(140, 60, 60, false));
check('another area: only after a short walk', within(55, 50, 50, false, true) && !within(70, 60, 60, false, true) && !within(300, 50, 20, true, true));
{ let other = 0; for (const c of chests.filter((_, i) => i % 3 === 0)) { const b = chests.find(o => o.map === c.map && o.level !== c.level && line(o, c) < 120 && line(o, c) > 15); if (!b) continue; const q = near({ map: c.map, level: c.level, x: c.x, y: c.y, z: c.z }); if (b.id in q.near && q.near[b.id] > 60) other++; } check('nothing from another area that is a long walk away, anywhere', other === 0, other); }
check('where the pictures know no ground nothing is left out', r.here({ map: 'map02', x: 5000, y: 0, z: 5000 }, {}).near === null && r.here({ map: 'indie_dg007', x: 0, y: 0, z: 0 }, {}).near === null);

// ---------- The route ----------
{ let same = 0, seed = 5; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647; for (let k = 0; k < 40; k++) { const N = 7, P = Array.from({ length: N + 1 }, () => [rnd() * 100, rnd() * 100]), D = P.map(a => P.map(b => Math.hypot(a[0] - b[0], a[1] - b[1]))); for (let j = 1; j <= N; j++) if (rnd() < 0.3) for (let i = 0; i <= N; i++) if (i !== j) D[i][j] = Math.min(D[i][j], 25); const sum = o => o.reduce(([s, a], b) => [s + D[a][b], b], [0, 0])[0]; let m = Infinity; const go = (l, o) => { if (!l.length) m = Math.min(m, sum(o)); for (const x of l) go(l.filter(y => y !== x), [...o, x]); }; go([1, 2, 3, 4, 5, 6, 7], []); if (sum(best(D)) < m + 1e-6) same++; } check('the best possible order in small cases', same >= 39, same + ' of 40'); }
check('one or no chest', best([[0]]).length === 0 && best([[0, 5], [5, 0]])[0] === 1);
for (const l of LEVELS) {
  const ids = left(l).map(c => c.id), at = { ...ports.find(p => p.level === l), level: l }, t = performance.now(), p = r.plan(at, ids), ms = performance.now() - t; let jump = 0, last = at;
  for (const x of p.legs) { const from = x.port ? ports.find(q => q.id === x.port) : last, to = r.things.get(x.id), a = x.path[0], b = x.path.at(-1); if (Math.hypot(a.x - from.x, a.z - from.z) > 8 || Math.hypot(b.x - to.x, b.z - to.z) > 8) jump++; last = to; }
  const naive = ids.reduce(([s, a], id) => { const c = r.things.get(id); return [s + Math.hypot(c.x - a.x, c.z - a.z), c]; }, [0, at])[0];
  check(`${areas[l]}: every chest once, without a break, in time`, p.legs.length === ids.length && new Set(p.legs.map(x => x.id)).size === ids.length && !jump && ms < 6000 && (ids.length < 20 || p.metres < naive), `${ids.length} chests, ${p.metres} m, breaks ${jump}, ${Math.round(ms)} ms`);
}
{ const at = { ...ports.find(p => p.level === 'map02_lv010'), level: 'map02_lv010' }, ids = left('map02_lv010').map(c => c.id), a = r.plan(at, ids), b = r.plan(at, ids), none = r.plan(at, ids, { teleports: false }), used = a.legs.find(l => l.port).port, less = r.plan(at, ids, { locked: [used] });
  check('the same question gives the same route', JSON.stringify(a) === JSON.stringify(b)); check('without teleport points there are none', none.legs.every(l => !l.port)); check('a point the player does not have is left out', less.legs.every(l => l.port !== used)); }
{ const t = chests.find(c => c.id === 'map02_lv010_37900010478'), far = ports.filter(p => p.map === 'map02').sort((a, b) => line(b, t) - line(a, t))[0], way = r.plan({ ...t, level: t.level }, [t.id]).legs[0].way; check('far away the teleport point is suggested, close by it is not', r.here({ ...far }, { first: t.id, port: way }).port === way.id && r.here(HOUSE, { first: t.id, port: way }).port === null); }

// ---------- Ways as they are drawn ----------
{ const p = [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 10 }], w = restOf(p, { x: 6, z: 1 }); check('the part already walked goes away', w.length === 3 && w[0].x === 6 && w[1].x === 10 && w[2].z === 10); check('at its end nothing is left over', restOf(p, { x: 10, z: 10 }).length === 2); check('a way of one point', restOf([{ x: 1, z: 1 }], { x: 0, z: 0 }).length === 2); }

// ---------- Keeping up with the player ----------
(async () => {
  const asked = [], found = new Set(), o = { route: true, teleports: true, locked: [] }; let hold = null;
  const T = new Travel({ ask: async (job, ...a) => { asked.push(job); if (hold) await hold; return r[job](...a); }, ports, options: () => o, wanted: map => chests.filter(c => c.map === map && !found.has(c.id) && c.type !== 'Gear Template Crate' && ['map02_lv010', 'map02_lv009'].includes(c.level)) });
  let t = 0; const at = { ...HOUSE }, step = async (ms = 500) => { t += ms; T.tick({ ...at }, t); await new Promise(f => setTimeout(f)); await new Promise(f => setTimeout(f)); }, settle = async () => { for (let i = 0; i < 4; i++) await step(); };
  check('before the first answer everything shows', T.reach(at)('anything') && T.next(at) === null);
  await settle(); const R = T.route.legs.length; check('a route for the area the player is in', T.route.level === 'map02_lv010' && R === left('map02_lv010').length, R); check('it points to the first one', T.next(at) === T.route.legs[0].id && T.told(at).path.length > 1 && T.told(at).metres >= 0);
  const plans = () => asked.filter(a => a === 'plan').length, was = plans(), asks = asked.length; await settle(); check('standing still asks nothing', asked.length === asks);
  const first = T.next(at), second = T.route.legs[1].id; found.add(first); await step(); check('taking it goes on to the next without planning anew', T.next(at) === second && plans() === was); await settle(); check('and its way is known', T.told(at).path !== null && T.told(at).left === R - 1);
  const other = T.route.legs[7].id; found.add(other); await settle(); check('taking another one plans anew from here', plans() === was + 1 && !T.route.legs.some(l => l.id === other));
  found.delete(first); await settle(); check('an undone one comes back', T.route.legs.some(l => l.id === first));
  const go = T.route.legs.at(-1).id, target = r.things.get(go), before = plans(); Object.assign(at, { x: target.x, y: target.y, z: target.z }); check('right after a teleport old answers do not count', T.now(at) === null && T.reach(at)('anything')); t += 20000; await settle(); await settle(); check('far from the route it starts again from here', plans() > before && T.told(at).metres < 120, `${plans() - before} ${T.told(at).metres}`);
  o.route = false; await settle(); const near1 = T.next(at); check('without a route: the closest one on foot', T.route === null && near1 && T.seen.near[near1] <= Math.min(...left('map02_lv010').filter(c => !found.has(c.id) && c.id in T.seen.near).map(c => T.seen.near[c.id])), near1); o.route = true; await settle();
  const port = T.route.legs.find(l => l.port); if (port) { o.locked = [port.port.id || port.port]; await settle(); check('a skipped teleport point is left out', T.route.legs.every(l => l.port !== o.locked[0])); }
  for (const c of left('map02_lv010')) found.add(c.id); await settle(); check('when the area is done it goes on to the next one', T.route.level === 'map02_lv009' && T.told(at).left === left('map02_lv009').length, T.route.level);
  for (const c of left('map02_lv009')) found.add(c.id); await settle(); check('when all is done there is nothing to walk to', T.told(at).left === 0 && T.next(at) === null);
  const E = new Travel({ ask: async () => ({ error: 'broken' }), options: () => o, wanted: () => left('map02_lv010') }); for (let i = 0; i < 4; i++) { E.tick(at, i * 500); await new Promise(f => setTimeout(f)); } check('if it ever fails, everything shows as before', E.reach(at)('x') && E.next(at) === null && E.error === 'broken' && E.told(at).path === null);

  // ---------- What the tracker shows ----------
  const K = new Tracker(chests, new Map(), () => {}, {}, aurylenes), P = HOUSE; K.position({ online: true, map: P.map, level: P.level, pos: P }, 1000); const q = near(P), all = K.view(1000), some = K.view(1000, new Set(), null, () => true, { reach: id => id in q.near, next: left('map02_lv010')[40].id });
  check('what cannot be reached is not around', some.around.length < all.around.length && some.around.every(c => c.id in q.near)); check('the next one is the one of the route', some.next[0].chest.id === left('map02_lv010')[40].id); check('then those in reach, closest first', some.next[1].distance <= some.next[2].distance && some.next.slice(1).every(c => c.chest.id in q.near));

  check('a note or a puzzle is for the one the player is at, not for the next of the route', some.close.distance <= Math.min(...some.next.map(n => n.distance)) && some.close.chest.id !== some.next[0].chest.id);

  // ---------- A new key for players who chose their own ----------
  const own = { ...KEYS.defaults(), found: 'F2', undo: 'Alt+\\' }; delete own.route; const c = KEYS.complete(own); check('the new action gets a free key, the others stay', c.found === 'F2' && c.undo === 'Alt+\\' && c.route === 'Alt+P' && new Set(Object.values(c)).size === Object.keys(c).length); check('the default where it is free', KEYS.complete({}).route === 'Alt+\\');
  console.log(`${n - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
})();
