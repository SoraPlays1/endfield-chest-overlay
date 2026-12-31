// `--check`: starts the real app out of sight, without keys, panel or game, writes what works to check.json beside the player's data, and ends.
const { app, net } = require('electron'), fs = require('fs'), path = require('path');
const home = app.getPath('userData'), wait = ms => new Promise(r => setTimeout(r, ms));
module.exports = {
  noKeys: true, mapUrl: 'https://game.skport.com/map/endfield', siteUrl: undefined, userData: home, progress: path.join(home, 'progress'), game: () => ({ hwnd: null }),
  async ready(t) {
    const until = async (f, ms) => { for (const end = Date.now() + ms; Date.now() < end; await wait(250)) if (await f()) return true; return false; }, js = (w, c) => w.webContents.executeJavaScript(c).catch(() => null), out = { version: app.getVersion(), packaged: app.isPackaged, home };
    out.textReader = await until(() => t.state.reader !== 'starting', 20000) && t.state.reader;
    out.window = await until(() => js(t.windows.panel, `document.querySelectorAll('#keys tr').length > 5 && document.querySelectorAll('#kinds label').length > 5`), 8000); out.panel = await js(t.windows.hud, `!!document.getElementById('bars').children.length`); out.fullMap = await js(t.windows.full, `typeof fullMap === 'object'`);
    out.mapPicture = await js(t.windows.hud, `fetch('tile://map01/' + Object.keys(tiles.map01.cells)[0].replace(',', '/')).then(r => r.ok)`);
    out.skport = await until(() => /game\.skport\.com/.test(t.mapView.webContents.getURL()) && !t.mapView.webContents.isLoadingMainFrame(), 20000);
    out.website = await until(() => t.site.look && /endfieldtools\.dev/.test(t.site.view.webContents.getURL()) && !t.site.offline && !t.site.view.webContents.isLoadingMainFrame(), 20000);
    out.marks = t.found.size; out.error = t.state.error; out.saved = fs.existsSync(path.join(home, 'progress/found.json'));
    fs.writeFileSync(path.join(home, 'check.json'), JSON.stringify(out, null, 1)); app.exit(0);
  },
};
