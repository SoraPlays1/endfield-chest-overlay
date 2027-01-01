// `--check`: starts the real app out of sight, without keys, panel or game, writes what works to check.json beside the player's data, and ends.
const { app, net } = require('electron'), fs = require('fs'), path = require('path');
// With OVERLAY_UPDATE_FROM set to a server on this PC, it first updates itself from there; only this check looks at that.
const from = /^http:\/\/127\.0\.0\.1:\d+$/.exec(process.env.OVERLAY_UPDATE_FROM || ''), home = app.getPath('userData'), wait = ms => new Promise(r => setTimeout(r, ms));
module.exports = {
  noKeys: true, mapUrl: 'https://game.skport.com/map/endfield', siteUrl: undefined, userData: home, progress: path.join(home, 'progress'), game: () => ({ hwnd: null }),
  update: from && { api: from[0] + '/latest', files: from[0] + '/' },
  async ready(t) {
    const until = async (f, ms) => { for (const end = Date.now() + ms; Date.now() < end; await wait(250)) if (await f()) return true; return false; }, js = (w, c) => w.webContents.executeJavaScript(c).catch(() => null), out = { version: app.getVersion(), packaged: app.isPackaged, home };
    if (t.updater) { // the new version runs this same check after the swap
      await until(() => ['ready', 'latest', 'failed'].includes(t.updater.state), 60000); out.update = t.updater.told(); out.row = await js(t.windows.panel, `document.getElementById('u').innerText`);
      if (from) { await until(() => js(t.windows.panel, `document.getElementById('u').innerText.includes('${t.updater.state === 'ready' ? 'is ready' : 'Version'}')`), 5000); await js(t.windows.panel, `document.getElementById('u').scrollIntoView({ block: 'center' })`); await wait(300); fs.writeFileSync(path.join(home, `window-${out.version}.png`), (await t.windows.panel.webContents.capturePage()).toPNG()); }
      if (t.updater.state === 'ready' && process.env.OVERLAY_UPDATE_HOW === 'close') return t.windows.panel.close(); // as when the player closes the app
      if (t.updater.install(true, `--check "--user-data-dir=${home}"`)) return t.windows.panel.close();
    }
    out.textReader = await until(() => t.state.reader !== 'starting', 20000) && t.state.reader;
    out.window = await until(() => js(t.windows.panel, `document.querySelectorAll('#keys tr').length > 5 && document.querySelectorAll('#kinds label').length > 5`), 8000); out.panel = await js(t.windows.hud, `!!document.getElementById('bars').children.length`); out.fullMap = await js(t.windows.full, `typeof fullMap === 'object'`);
    out.mapPicture = await js(t.windows.hud, `fetch('tile://map01/' + Object.keys(tiles.map01.cells)[0].replace(',', '/')).then(r => r.ok)`);
    out.skport = await until(() => /game\.skport\.com/.test(t.mapView.webContents.getURL()) && !t.mapView.webContents.isLoadingMainFrame(), 20000);
    out.website = await until(() => t.site.look && /endfieldtools\.dev/.test(t.site.view.webContents.getURL()) && !t.site.offline && !t.site.view.webContents.isLoadingMainFrame(), 20000);
    const L = 'map02_lv010', all = require('./data/chests.json').filter(c => c.level === L).map(c => c.id); // the route planner runs in a thread of its own: does that start here too?
    const plan = await Promise.race([t.travel.ask('plan', { map: 'map02', level: L, x: 917, y: 284, z: 1166 }, all, { teleports: true, locked: [] }), wait(15000)]); out.route = !!plan && !plan.error && plan.legs.length === all.length && plan.legs.every(l => l.path.length > 1); if (!out.route) out.routeError = plan ? plan.error || 'not every chest' : 'no answer';
    out.marks = t.found.size; out.error = t.state.error; out.saved = fs.existsSync(path.join(home, 'progress/found.json'));
    fs.writeFileSync(path.join(home, 'check.json'), JSON.stringify(out, null, 1)); t.windows.panel.close();
  },
};
