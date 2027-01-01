// Runs the site on Cloudflare's free plan. One Durable Object holds the database and handles every request, so bookings cannot collide.
import { DurableObject } from 'cloudflare:workers';
import create from './core.js';
import admin from './admin.html';
import my from './my.html';
import p1 from './starter-photos/1-lecture.jpg';
import p2 from './starter-photos/2-conference.jpg';
import p3 from './starter-photos/3-portrait.jpg';
const FILES = { 'admin.html': admin, 'my.html': my, 'starter-photos/1-lecture.jpg': p1, 'starter-photos/2-conference.jpg': p2, 'starter-photos/3-portrait.jpg': p3 };

export class Chamber extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); const sql = ctx.storage.sql, run = (q, v) => sql.exec(q, ...v.map(x => ArrayBuffer.isView(x) ? x.buffer.slice(x.byteOffset, x.byteOffset + x.byteLength) : x)).toArray();
    const db = { exec: q => { sql.exec(q); }, prepare: q => ({ get: (...v) => run(q, v)[0], all: (...v) => run(q, v), run: (...v) => { run(q, v); return { get lastInsertRowid() { return sql.exec('SELECT last_insert_rowid() i').one().i; } }; } }) };
    this.app = create({ db, tx: f => ctx.storage.transactionSync(f), E: env, files: f => FILES[f] || null });
  }
  async fetch(q) {
    const r = await this.app.handle(q, q.headers.get('cf-connecting-ip') || 'unknown'); if (q.method === 'POST') await this.plan(); return r;
  }
  async plan() { const d = this.app.nextDue(); if (d) await this.ctx.storage.setAlarm(Math.max(d, Date.now() + 200)); }
  async alarm() { await this.app.work(); await this.plan(); }
}
export default { fetch: (q, env) => env.CHAMBER.get(env.CHAMBER.idFromName('main'), { locationHint: 'apac' }).fetch(q) };
