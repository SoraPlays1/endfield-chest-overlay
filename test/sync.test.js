// Plays both sides of the tick exchange against a pretend account. Run: npm test
const { Sync, MANY } = require('../sync'), { Tracker } = require('../core');
let bad = 0; const check = (name, ok, extra = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${ok ? '' : extra}`); };
const ids = n => Array.from({ length: n }, (_, i) => 'c' + i), CH = ids(60).map((id, i) => ({ id, map: 'm', level: 'l', type: 'Normal Chest', x: i * 50, y: 0, z: 0, oroberyl: 30 })), join = s => [...s].sort().join();
function world({ mine = [], site = [], extra = [], memory } = {}) {
  const w = { found: new Map(mine.map(i => [i, { at: 0, by: 'opened' }])), account: new Set(site), who: 'me', on: true, signedIn: true, failing: false, half: false, refuse: false, lose: false, asked: 0, saves: 0 };
  w.t = new Tracker(CH, w.found, () => {});
  const page = {
    read: async () => ({ on: w.on, who: w.signedIn ? w.who : null, ready: w.signedIn && !w.failing, failing: w.failing, clean: !w.half, ids: w.failing ? null : [...w.account] }),
    change: async (tick, untick) => { w.asked++; if (w.refuse) return false; if (!w.lose) { for (const i of tick) w.account.add(i); for (const i of untick) w.account.delete(i); } return true; },
  };
  const app = { known: id => id.startsWith('c'), mine: () => [...w.found.keys()], add: a => w.t.adopt(a, 'website', 1), drop: d => w.t.drop(d), extra, save: () => { w.saves++; w.disk = JSON.parse(JSON.stringify({ found: [...w.found], memory: w.s.memory })); } };
  w.s = new Sync(page, app, memory); w.go = async (n = 3) => { for (let i = 0; i < n; i++) await w.s.round(); return w.s.state; };
  w.same = () => join([...w.account].filter(app.known)) === join(w.found.keys()); w.page = page; w.app = app; return w;
}
(async () => {
  let w = world({ mine: ['c1', 'c2'], site: ['c2', 'c3', 'balloon'], extra: ['robot'] }); await w.go();
  check('first time: both sides get the ticks of the other, none is lost', join(w.found.keys()) === 'c1,c2,c3' && join(w.account) === 'balloon,c1,c2,c3,robot' && w.s.state === 'ok', join(w.account));
  check('what the app does not mark is left alone', !w.found.has('balloon')); w.account.delete('robot'); await w.go(); check('the older ticks are sent only once', !w.account.has('robot'));
  w.found.set('c5', { at: 1, by: 'opened' }); check('a chest opened in the game waits to be sent', w.s.count() === 1); await w.go(); check('and gets ticked on the website', w.account.has('c5') && w.s.count() === 0);
  w.account.add('c6'); await w.go(); check('a tick made on the website is marked in the app', w.found.get('c6')?.by === 'website');
  w.account.delete('c1'); await w.go(); check('unticked on the website: gone in the app too', !w.found.has('c1') && w.same()); check('and the SKPORT marks do not bring it back', w.t.import(['c1'], 'skport', 1) === 0);
  w.account.add('c1'); await w.go(); check('ticked there again: back again', w.found.has('c1'));
  w.t.undo(1, 'c5'); await w.go(); check('undone in the app: unticked on the website', !w.account.has('c5') && !w.found.has('c5') && w.s.state === 'ok');
  w.found.set('c7', { at: 1, by: 'opened' }); w.account.add('c8'); w.account.delete('c2'); w.t.undo(1, 'c3'); await w.go(); check('changes on both sides at once all arrive', w.same() && join(w.found.keys()) === 'c1,c6,c7,c8', join(w.found.keys()));

  w = world({ mine: ['c1'], site: ['c1'] }); await w.go(); w.found.set('c2', { at: 1, by: 'opened' }); await w.go(1); check('(the tick is on the website, but not confirmed yet)', w.account.has('c2') && w.s.state === 'saving'); w.t.undo(1, 'c2'); await w.go(); check('undone a moment after it was sent: gone on both sides', !w.found.has('c2') && !w.account.has('c2'));
  w.t.undo(1, 'c1'); await w.go(1); w.found.set('c1', { at: 2, by: 'you' }); await w.go(); check('marked again a moment after the undo was sent: there on both sides', w.found.has('c1') && w.account.has('c1'));
  w.found.set('c3', { at: 1, by: 'opened' }); await w.go(1); w = Object.assign(world({ mine: ['c1', 'c3'], site: ['c1', 'c3'], memory: w.disk.memory })); w.t.undo(1, 'c3'); await w.go(); check('the same when the app was restarted in between', !w.account.has('c3') && !w.found.has('c3'));
  w = world({ mine: ['c1'], site: ['c1'] }); await w.go(); w.failing = true; w.found.set('c2', { at: 1, by: 'opened' }); await w.go(5); check('website not reachable: the tick waits', w.s.count() === 1 && w.s.state === 'failing' && w.found.size === 2);
  w = Object.assign(world({ mine: w.disk.found.map(f => f[0]).concat('c2'), site: ['c1'], memory: w.disk.memory })); await w.go(); check('and is sent later, also after a restart', w.account.has('c2') && w.same());
  w = world({ mine: ['c1'], site: ['c1'] }); await w.go(); w.refuse = true; w.found.set('c2', { at: 1, by: 'opened' }); await w.go(); check('a refused tick is tried again', !w.account.has('c2') && w.asked >= 3 && w.found.has('c2')); w.refuse = false; await w.go(); check('until it is there', w.account.has('c2'));
  w = world({ mine: ['c1'], site: [] }); w.lose = true; await w.go(4); check('a tick the website said yes to but lost is never taken for "unticked"', w.found.has('c1') && w.asked >= 4); w.lose = false; await w.go(); check('it is sent again', w.account.has('c1'));
  w = world({ mine: ['c1'], site: ['c1', 'c2'] }); w.half = true; await w.go(); check('a half-finished answer decides nothing', !w.found.has('c2') && w.asked === 0);
  w = world({ mine: ['c1'] }); w.signedIn = false; await w.go(); check('not signed in: nothing is sent, the marks wait', w.asked === 0 && w.s.state === 'signed-out' && w.s.waiting === 1); w.on = false; await w.go(); check('another page of the site: the same', w.asked === 0 && w.s.state === 'away');

  w = world({ mine: ids(40), site: ids(40) }); await w.go(); w.account.clear(); await w.go(); check('all ticks gone from the website at once: asks, takes nothing away', w.s.state === 'ask' && w.s.ask.count === 40 && w.found.size === 40 && w.account.size === 0);
  w.found.set('c50', { at: 1, by: 'opened' }); w.s.answer('back'); await w.go(); check('"put them back" fills the website again', w.account.size === 41 && w.s.state === 'ok');
  w.account.clear(); await w.go(); w.s.answer('here'); await w.go(); check('"take them out here too" does that', w.found.size === 0 && w.s.state === 'ok'); w.account.add('c1'); await w.go(); check('and new ticks still arrive', w.same() && w.found.size === 1);
  w = world({ mine: ids(20), site: ids(20) }); await w.go(); for (const i of ids(MANY)) w.account.delete(i); await w.go(); check('a few at once are taken away without asking', w.found.size === 20 - MANY && w.same());
  w = world({ mine: ['c1'], site: ['c1'] }); await w.go(); w.who = 'someone else'; w.account = new Set(['c9']); await w.go(); check('another account: asks before mixing the two', w.s.state === 'ask' && !w.found.has('c9') && !w.account.has('c1'));
  w.who = 'me'; w.account = new Set(['c1']); await w.go(); check('back on the first account it goes on', w.s.state === 'ok' && !w.s.ask); w.who = 'someone else'; w.account = new Set(['c9']); await w.go(); w.s.answer('join'); await w.go(); check('"use this account" joins both', join(w.account) === 'c1,c9' && w.same());
  w = world({ mine: ['c1'], site: ['c1'] }); await w.go(); w.found.get('c1').by = 'gone'; w.account.delete('c1'); await w.go(); check('a wrong "already gone" unticked on the website is not guessed again', w.t.memory.notGone.includes('c1'));

  // Many random changes on both sides, with a website that fails now and then: in the end both must be as the player last wanted.
  // In the app a change can come at any moment. On the website it comes when its last change has settled, since the player first has to see it there.
  let seed = 7; const rnd = n => { seed = (seed + 0x6D2B79F5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) % n; }; let wrong = 0, quick = 0, first = '';
  for (let run = 0; run < 3000; run++) {
    w = world({ mine: ids(15).filter(() => rnd(2)), site: ids(15).filter(() => rnd(2)) }); await w.go(); const want = new Set(w.found.keys()), story = [];
    for (let k = 0; k < 30; k++) {
      const id = 'c' + rnd(15); w.failing = rnd(5) === 0; w.half = rnd(5) === 0; w.refuse = rnd(5) === 0; w.lose = rnd(6) === 0; const settled = w.found.has(id) === w.account.has(id) && !(id in w.s.memory.sent) && w.account.has(id) === (w.s.memory.base || []).includes(id);
      if (rnd(2)) { if (!settled) quick++; if (!w.found.has(id) && w.account.has(id) && !(w.s.memory.base || []).includes(id) && w.s.memory.sent[id] === undefined) continue; // ticked there, not seen here yet
        if (w.found.has(id)) { w.t.undo(1, id); want.delete(id); } else { w.found.set(id, { at: 1, by: 'opened' }); want.add(id); } story.push('app ' + id); }
      else if (settled) { if (w.account.has(id)) { w.account.delete(id); want.delete(id); } else { w.account.add(id); want.add(id); } w.fresh = id; story.push('web ' + id); }
      await w.go(1); if (w.fresh && (w.failing || w.half)) { Object.assign(w, { failing: false, half: false }); await w.go(1); } w.fresh = null; // what is done on the website is seen before the same thing is changed here
    }
    Object.assign(w, { failing: false, half: false, refuse: false, lose: false }); await w.go(4); if (w.s.ask) { w.s.answer('here'); await w.go(); }
    if (!w.same() || join(want) !== join(w.found.keys())) { wrong++; first ||= `${join(want)} | ${join(w.found.keys())} | ${join(w.account)} | ${story.join(', ')}`; }
  }
  check(`3000 random stories with failures end as the player wanted, on both sides (${quick} quick changes of mind)`, wrong === 0 && quick > 2000, `${wrong} wrong, first: ${first}`);
  console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); process.exit(bad ? 1 : 0);
})();
