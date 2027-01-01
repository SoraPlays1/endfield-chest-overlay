// The route planner in a thread of its own. Each question gets one answer, in the order they were asked.
const { parentPort } = require('worker_threads'), { Ground } = require('./ground'), { Router } = require('./route'), { Guide } = require('./guide');
const sites = Object.values(new Guide(require('./data/solutions.json')).sites).flat().filter(s => !s.id).map(s => ({ id: s.key, map: s.map, x: s.x, y: s.y, z: s.z })); // puzzles that have no chest of their own
const router = new Router(new Ground(), [...require('./data/chests.json'), ...require('./data/aurylenes.json'), ...sites]);
parentPort.on('message', ({ n, job, args }) => { let out; try { out = router[job](...args); } catch (e) { out = { error: e.message }; } parentPort.postMessage({ n, out }); });
