// Keeps a downloaded app up to date from its releases on GitHub.
// A new version is fetched and checked while the app runs, and put in place by update.ps1 once the app has closed, never during play.
// Nothing is installed unless its size and SHA-256 are what GitHub says and it really is the version it claims to be.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFile, execFileSync } = require('child_process');
const REPO = 'SoraPlays1/endfield-chest-overlay', API = `https://api.github.com/repos/${REPO}/releases/latest`, FILES = `https://github.com/${REPO}/releases/download/`, PAGE = `https://github.com/${REPO}/releases/latest`;
const HOUR = 3600000, SYSTEM = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32'), MOST = 600 * 1048576;
const parts = v => { const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(v)); return m && m.slice(1).map(Number); };
const newer = (a, b) => { const x = parts(a), y = parts(b); if (!x || !y) return false; for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
const json = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

class Updater {
  // here: the app's folder. data: a folder for the player's data. on(): whether the player wants this. fetch: how to reach the internet.
  constructor({ version, name, here, data, fetch, on = () => true, changed = () => {}, note = () => {}, api = API, files = FILES }) {
    Object.assign(this, { version, name, here, fetch, on, changed, note, api, files }); this.dir = path.join(data, 'update'); this.box = path.join(here, '.update');
    this.state = 'idle'; this.to = null; this.share = 0; this.installed = false; this.just = null; this.busy = false; fs.mkdirSync(this.dir, { recursive: true });
    const r = json(path.join(this.dir, 'result.json')); // how the last one went
    if (r) {
      fs.rmSync(path.join(this.dir, 'result.json'), { force: true }); this.note({ type: 'update', ok: !!r.ok, to: r.version, error: r.error || undefined });
      if (r.ok && r.version === version) this.just = version; else if (!r.ok && !r.busy) this.failed(r.version);
    }
    const kept = json(path.join(this.box, 'ready.json')); // fetched before, but the PC was switched off before it was put in place
    if (kept && newer(kept.version, version) && this.whole(kept.version) && !this.gaveUp(kept.version)) { this.state = 'ready'; this.to = kept.version; } else this.tidy();
  }
  start() { const again = async () => { const ok = await this.look(); this.timer = setTimeout(again, ok ? 6 * HOUR : HOUR / 4); }; this.timer = setTimeout(again, 4000); }
  told() { return { version: this.version, state: this.on() ? this.state : 'off', to: this.to, share: this.share, just: this.just, page: PAGE }; }
  set(state, to = this.to) { this.state = state; this.to = to; this.changed(); }
  tidy() { for (const d of ['.update', '.old']) try { fs.rmSync(path.join(this.here, d), { recursive: true, force: true, maxRetries: 3 }); } catch { /* next time */ } }
  // The same version is not tried for ever.
  failed(v) { const f = json(path.join(this.dir, 'failed.json')), times = f && f.version === v ? f.times + 1 : 1; fs.writeFileSync(path.join(this.dir, 'failed.json'), JSON.stringify({ version: v, times })); }
  gaveUp(v) { const f = json(path.join(this.dir, 'failed.json')); return !!f && f.version === v && f.times >= 2; }
  at() { return path.join(this.box, 'new', this.name); }
  whole(v) { const p = json(path.join(this.at(), 'resources/app/package.json')); return !!p && p.version === v && p.productName === this.name && ['main.js', 'update.js', 'update.ps1'].every(f => fs.existsSync(path.join(this.at(), 'resources/app', f))) && fs.existsSync(path.join(this.at(), this.name + '.exe')); }

  // Returns false when it should be tried again soon.
  async look() {
    if (this.busy || this.state === 'ready' || !this.on()) return true; this.busy = true;
    try {
      const r = await this.fetch(this.api, { headers: { accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(20000) });
      if (r.status === 404) { this.set('latest'); return true; } if (!r.ok) throw new Error('GitHub answered ' + r.status);
      const rel = await r.json(), v = (parts(rel.tag_name) || []).join('.');
      if (rel.draft || rel.prerelease || !newer(v, this.version)) { this.set('latest', null); return true; }
      if (this.gaveUp(v)) { this.set('failed', v); return true; }
      const want = `${this.name.replace(/ /g, '-')}-${v}-windows.zip`, a = (rel.assets || []).find(a => a.name === want), sum = a && /^sha256:([0-9a-f]{64})$/.exec(a.digest || '');
      if (!a || a.state !== 'uploaded' || !sum || !String(a.browser_download_url).startsWith(this.files) || !(a.size > 0 && a.size < MOST)) return false; // still being put there
      this.share = 0; this.set('getting', v);
      try { await this.get(a, sum[1], v); } catch (e) { if (e.wrong) this.failed(v); throw e; }
      this.set('ready', v); this.note({ type: 'update-ready', to: v }); return true;
    } catch (e) {
      this.note({ type: 'update-problem', text: String(e.message).slice(0, 200) }); const v = this.to; this.tidy(); this.set(v && (this.gaveUp(v) || ['EPERM', 'EACCES', 'EROFS'].includes(e.code)) ? 'failed' : 'idle'); return false;
    } finally { this.busy = false; }
  }
  async get(asset, sum, v) {
    const bad = text => Object.assign(new Error(text), { wrong: true }), zip = path.join(this.box, 'new.zip'); this.tidy(); fs.mkdirSync(path.join(this.box, 'new'), { recursive: true });
    const stop = new AbortController(); let quiet = setTimeout(() => stop.abort(), 60000), got = 0, told = 0; const hash = crypto.createHash('sha256'), out = await fs.promises.open(zip, 'w');
    try {
      const r = await this.fetch(asset.browser_download_url, { signal: stop.signal }); if (!r.ok) throw new Error('The download answered ' + r.status);
      for await (const part of r.body) { clearTimeout(quiet); quiet = setTimeout(() => stop.abort(), 60000); got += part.length; if (got > asset.size) throw bad('The download is too big.'); hash.update(part); await out.write(part); this.share = got / asset.size; if (Date.now() - told > 500) { told = Date.now(); this.changed(); } }
    } finally { clearTimeout(quiet); await out.close(); }
    if (got < asset.size) throw new Error('The download stopped halfway.'); if (hash.digest('hex') !== sum) throw bad('The download is not what GitHub says it is.');
    await new Promise((yes, no) => execFile(path.join(SYSTEM, 'tar.exe'), ['-xf', zip, '-C', path.join(this.box, 'new')], { windowsHide: true }, e => e ? no(bad('The download could not be unpacked.')) : yes()));
    if (!this.whole(v)) throw bad('The download is not a whole version ' + v + '.'); fs.rmSync(zip, { force: true }); fs.writeFileSync(path.join(this.box, 'ready.json'), JSON.stringify({ version: v }));
  }

  // Hands over to update.ps1, which waits until the app has closed. start: open the app again afterwards.
  install(start = false, args = '') {
    if (this.installed || this.state !== 'ready' || !this.on()) return false; this.installed = true;
    const script = path.join(this.dir, 'update.ps1'); fs.copyFileSync(path.join(__dirname, 'update.ps1'), script); // a copy, because the original is replaced too
    // -Launch starts the script a second time, hidden and on its own. A direct child would end together with this app, and PowerShell does not run fully detached.
    try { execFileSync(path.join(SYSTEM, 'WindowsPowerShell/v1.0/powershell.exe'), ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-Here', this.here, '-Name', this.name, '-Version', this.to, '-Result', path.join(this.dir, 'result.json'), ...(start ? ['-Start'] : []), ...(args ? ['-Arguments', args] : []), '-Launch'], { cwd: this.dir, stdio: 'ignore', windowsHide: true, timeout: 20000 }); return true; } catch (e) { this.note({ type: 'update-problem', text: String(e.message).slice(0, 200) }); return false; }
  }
}
module.exports = { Updater, newer, PAGE };
