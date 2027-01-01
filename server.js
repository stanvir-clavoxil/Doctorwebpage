// Runs the site on a computer or a Node host. Needs Node 22.13 or newer; no packages to install. On Cloudflare, worker.js does this job.
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), { DatabaseSync } = require('node:sqlite');
const E = { ...process.env }, PORT = E.PORT || 3000; E.SITE_URL ||= E.RENDER_EXTERNAL_URL || `http://localhost:${PORT}`;
if (!E.ADMIN_PASSWORD || E.ADMIN_PASSWORD.length < 10) { console.error('Set ADMIN_PASSWORD (10 characters or more) before starting.'); process.exit(1); }
const db = new DatabaseSync(E.DB_FILE || path.join(__dirname, 'appointments.db')); db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON');
const tx = f => { db.exec('BEGIN IMMEDIATE'); try { const r = f(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
const files = f => { const p = path.join(__dirname, f); return fs.existsSync(p) ? fs.readFileSync(p) : null; };
const work = () => app.work().catch(e => console.error('Notices:', e.message)), app = require('./core.js')({ db, tx, E, files, wake: () => setImmediate(work) });

// Render appends its own addresses to X-Forwarded-For, so the last one is shared by all visitors. Its edge always overwrites True-Client-IP.
const ipOf = q => E.RENDER ? String(q.headers['true-client-ip'] || '') || q.socket.remoteAddress : E.TRUST_PROXY === '1' ? String(q.headers['x-forwarded-for'] || '').split(',').pop().trim() || q.socket.remoteAddress : q.socket.remoteAddress;
http.createServer(async (q, res) => {
  const c = []; let n = 0; try { for await (const d of q) { if ((n += d.length) > 3e6) { res.writeHead(413, { connection: 'close' }); res.end('{}'); return; } c.push(d); } } catch { return; }
  const r = await app.handle(new Request(new URL(q.url, 'http://x'), { method: q.method, headers: Object.entries(q.headers).map(([k, v]) => [k, String(v)]), body: n ? Buffer.concat(c) : undefined }), ipOf(q));
  res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()));
}).listen(PORT, E.HOST || '0.0.0.0', () => console.log(`Running at ${E.SITE_URL}`));

/* ---- daily backup: a clean copy of the database, the newest 7 are kept ---- */
function backup() {
  if (!E.BACKUP_DIR) return;
  try {
    fs.mkdirSync(E.BACKUP_DIR, { recursive: true }); const to = path.join(E.BACKUP_DIR, `appointments-${new Date(Date.now() + 216e5).toISOString().slice(0, 10)}.db`);
    if (fs.existsSync(to)) return;
    fs.rmSync(to + '.part', { force: true }); db.prepare('VACUUM INTO ?').run(to + '.part'); fs.renameSync(to + '.part', to);
    fs.readdirSync(E.BACKUP_DIR).filter(f => /^appointments-\d{4}-\d\d-\d\d\.db$/.test(f)).sort().slice(0, -7).forEach(f => fs.rmSync(path.join(E.BACKUP_DIR, f)));
  } catch (e) { console.error('Backup failed: ' + e.message); }
}
setInterval(work, +(E.TICK_MS || 15000)); work(); backup(); setInterval(backup, 36e5);
