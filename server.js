// Website, appointment booking and notifications. Needs Node 22.13 or newer; no packages to install.
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), zlib = require('node:zlib');
const { DatabaseSync } = require('node:sqlite');
const E = process.env, PORT = E.PORT || 3000, SITE = (E.SITE_URL || E.RENDER_EXTERNAL_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
if (!E.ADMIN_PASSWORD || E.ADMIN_PASSWORD.length < 10) { console.error('Set ADMIN_PASSWORD (10 characters or more) before starting.'); process.exit(1); }
const SECRET = crypto.createHash('sha256').update('session:' + E.ADMIN_PASSWORD).digest();
const smsOn = !!E.SMS_API_KEY, voiceOn = !!(E.TWILIO_SID && E.TWILIO_TOKEN && E.TWILIO_FROM);

const db = new DatabaseSync(E.DB_FILE || path.join(__dirname, 'appointments.db'));
db.exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY CHECK(id=1), json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS closed(date TEXT PRIMARY KEY, reason TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS appts(id INTEGER PRIMARY KEY, token TEXT UNIQUE NOT NULL, code TEXT NOT NULL, date TEXT NOT NULL, time TEXT NOT NULL,
 name TEXT NOT NULL, phone TEXT NOT NULL, why TEXT NOT NULL, more TEXT NOT NULL, lang TEXT NOT NULL, sms INTEGER NOT NULL, voice INTEGER NOT NULL,
 status TEXT NOT NULL DEFAULT 'booked', created INTEGER NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS one_per_slot ON appts(date,time) WHERE status<>'cancelled';
CREATE TABLE IF NOT EXISTS notices(id INTEGER PRIMARY KEY, appt INTEGER NOT NULL REFERENCES appts(id), channel TEXT NOT NULL, kind TEXT NOT NULL,
 text TEXT NOT NULL, due INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'waiting', tries INTEGER NOT NULL DEFAULT 0, error TEXT NOT NULL DEFAULT '', sent INTEGER);
CREATE INDEX IF NOT EXISTS due ON notices(status,due);`);
{ const have = db.prepare('PRAGMA table_info(appts)').all().map(c => c.name);      // columns added after the first version
  if (!have.includes('age')) db.exec('ALTER TABLE appts ADD COLUMN age INTEGER'); if (!have.includes('ptype')) db.exec("ALTER TABLE appts ADD COLUMN ptype TEXT NOT NULL DEFAULT ''"); }
// Appointment status: pending (waiting for the chamber), booked (confirmed), seen, missed, cancelled.
// Days: 0 = Sunday ... 6 = Saturday. These starting hours come from the Facebook page and still need confirming.
const DEFAULTS = { auto: false, slot: 20, lead: 120, horizon: 30, hours: { 0: ['17:00', '21:00'], 1: ['17:00', '21:00'], 2: ['17:00', '21:00'], 3: ['17:00', '21:00'], 6: ['09:00', '15:00'] } };
db.prepare('INSERT OR IGNORE INTO settings VALUES(1,?)').run(JSON.stringify(DEFAULTS));
const settings = () => JSON.parse(db.prepare('SELECT json FROM settings WHERE id=1').get().json);
// A message caught mid-send by a restart may or may not have gone out, so it is flagged and never repeated.
db.exec("UPDATE notices SET status='failed', error='Server restarted while sending; check with the patient' WHERE status='sending'");

/* ---- photo and video gallery ---- */
const MEDIA = E.MEDIA_DIR || path.join(path.dirname(path.resolve(E.DB_FILE || path.join(__dirname, 'appointments.db'))), 'media'); fs.mkdirSync(MEDIA, { recursive: true });
db.exec("CREATE TABLE IF NOT EXISTS media(id INTEGER PRIMARY KEY, kind TEXT NOT NULL, ref TEXT UNIQUE NOT NULL, en TEXT NOT NULL, bn TEXT NOT NULL, by TEXT NOT NULL DEFAULT '', pos INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS flags(k TEXT PRIMARY KEY, v TEXT NOT NULL)");
const addMedia = (kind, ref, en, bn, by = '') => db.prepare('INSERT INTO media(kind,ref,en,bn,by,pos) VALUES(?,?,?,?,?,(SELECT coalesce(max(pos),0)+1 FROM media))').run(kind, ref, en, bn, by);
if (!db.prepare("SELECT 1 FROM flags WHERE k='videos'").get()) {
  for (const v of [
  { yt: 'cNRKeGDd0u4', bn: 'এলার্জি এবং এ্যাজমা রোগের কারন লক্ষণ ও প্রতিকার', en: 'Allergy and asthma: causes, symptoms and care', by: 'Prof. Dr. Gobinda Chandra Das' },
  { yt: 'JG_JHum3oQY', bn: 'রাঙা সকাল অনুষ্ঠানে সাক্ষাৎকার', en: 'Interview on Ranga Shokal', by: 'Maasranga Television' },
  { yt: 'uYtPjb7M2b4', bn: 'অ্যালার্জির প্রতিকারে কী করবেন?', en: 'What to do about allergies', by: 'NTV' },
  { yt: 'W0pI6ldkIHY', bn: 'কি কি পদ্ধতিতে এলার্জি পরীক্ষা করা হয়?', en: 'How allergies are tested', by: 'Boishakhi TV' }]) addMedia('video', v.yt, v.en, v.bn, v.by);
  db.prepare("INSERT INTO flags VALUES('videos','1')").run();
}
// Photos and video supplied on 2027-01-01. Runs once per database; staff can remove or reorder them on /admin afterwards.
const STARTER = path.join(__dirname, 'starter-photos');
if (!db.prepare("SELECT 1 FROM flags WHERE k='gallery-2027-01'").get() && fs.existsSync(STARTER)) {
  const files = []; db.exec('BEGIN IMMEDIATE');
  try {
    for (const [f, en, bn] of [
      ['1-lecture', 'Giving a lecture', 'বক্তৃতা দিচ্ছেন'],
      ['2-conference', 'At an American College for Advancement in Medicine conference', 'আমেরিকান কলেজ ফর অ্যাডভান্সমেন্ট ইন মেডিসিনের সম্মেলনে'],
      ['3-portrait', 'Prof. Dr. Gobinda Chandra Das', 'অধ্যাপক ডা. গোবিন্দ চন্দ্র দাস'],
      ['4-event', 'Speaking at a public event', 'একটি অনুষ্ঠানে বক্তব্য দিচ্ছেন'],
      ['5-chattogram', 'Speaking in Chattogram, 29 October 2010', 'চট্টগ্রামে বক্তব্য দিচ্ছেন, ২৯ অক্টোবর ২০১০']]) {
      const ref = crypto.randomBytes(10).toString('hex') + '.jpg'; files.push(ref); fs.copyFileSync(path.join(STARTER, f + '.jpg'), path.join(MEDIA, ref)); addMedia('photo', ref, en, bn);
      if (f === '3-portrait') db.prepare("INSERT OR IGNORE INTO flags VALUES('portrait',?)").run(ref);
    }
    for (const [id, en, bn, by] of [
      ['30Zjh-RmNfw', 'How to protect yourself from allergic asthma', 'অ্যালার্জিক অ্যাজমা থেকে বাঁচার উপায়', 'UniMed UniHealth Pharmaceuticals'],
      ['JG_JHum3oQY', 'Interview on Ranga Shokal', 'রাঙা সকাল অনুষ্ঠানে সাক্ষাৎকার', 'Maasranga Television']]) {
      if (!db.prepare('SELECT 1 FROM media WHERE ref=?').get(id)) addMedia('video', id, en, bn, by);
      db.prepare('UPDATE media SET pos=(SELECT min(pos)-1 FROM media) WHERE ref=?').run(id);
    }
    db.prepare("INSERT INTO flags VALUES('gallery-2027-01','1')").run(); db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); files.forEach(f => fs.rmSync(path.join(MEDIA, f), { force: true })); console.error('Starter photos were not added: ' + e.message); }
}
const gallery = () => { const all = db.prepare('SELECT id,kind,ref,en,bn,by FROM media ORDER BY pos').all(); return { videos: all.filter(m => m.kind === 'video'), photos: all.filter(m => m.kind === 'photo'), portrait: db.prepare("SELECT v FROM flags WHERE k='portrait'").get()?.v || '' }; };
const photoBody = q => new Promise((ok, no) => { const c = []; let n = 0; q.on('data', d => { n += d.length; if (n > 3e6) { no(new Bad('This photo is too large.', 413)); q.destroy(); } else c.push(d); }).on('end', () => ok(Buffer.concat(c))).on('error', no); });
const cap = v => String(v || '').trim().slice(0, 140);

/* ---- time: Bangladesh is UTC+6 all year ---- */
const HR = 36e5, at = (d, t) => Date.parse(`${d}T${t}:00+06:00`), day = ms => new Date(ms + 6 * HR).toISOString().slice(0, 10);
const addDays = (d, n) => day(at(d, '12:00') + n * 24 * HR), wd = d => new Date(d + 'T00:00Z').getUTCDay();
const mins = t => +t.slice(0, 2) * 60 + +t.slice(3), hm = m => String(m / 60 | 0).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const nice = (d, t, l) => { const f = o => new Date(at(d, t)).toLocaleString(l === 'bn' ? 'bn-BD' : 'en-GB', { timeZone: 'Asia/Dhaka', ...o }), h = +t.slice(0, 2);
  const date = f({ weekday: 'long', day: 'numeric', month: 'long' }); if (l !== 'bn') return `${date}, ${h % 12 || 12}:${t.slice(3)} ${h < 12 ? 'AM' : 'PM'}`;
  const bn = x => String(x).replace(/\d/g, c => '০১২৩৪৫৬৭৮৯'[c]), part = h < 12 ? 'সকাল' : h < 15 ? 'দুপুর' : h < 18 ? 'বিকাল' : h < 20 ? 'সন্ধ্যা' : 'রাত'; return `${date}, ${part} ${bn(h % 12 || 12)}টা${t.slice(3) === '00' ? '' : ' ' + bn(+t.slice(3)) + ' মিনিট'}`; };
const isDate = d => /^\d{4}-\d\d-\d\d$/.test(d) && !isNaN(at(d, '12:00')) && day(at(d, '12:00')) === d, isTime = t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

function slotsFor(d, s = settings(), staff = false) {
  const h = s.hours[wd(d)]; if (!h || db.prepare('SELECT 1 FROM closed WHERE date=?').get(d)) return [];
  const taken = new Set(db.prepare("SELECT time FROM appts WHERE date=? AND status<>'cancelled'").all(d).map(r => r.time)), out = [];
  for (let m = mins(h[0]); m + s.slot <= mins(h[1]); m += s.slot) { const t = hm(m); if (!taken.has(t) && at(d, t) > Date.now() + (staff ? 0 : s.lead * 6e4)) out.push(t); }
  return out;
}
function days(staff) { const s = settings(), t = day(Date.now()); return Array.from({ length: s.horizon + 1 }, (_, i) => addDays(t, i)).filter(d => s.hours[wd(d)]).map(d => ({ date: d, slots: slotsFor(d, s, staff) })); }

/* ---- messages ---- */
const WHERE = 'The Allergy & Asthma Center, 43R/5C West Panthapath';
function words(kind, a, channel) {
  const w = nice(a.date, a.time, a.lang), url = `${SITE}/a/${a.token}`, bn = a.lang === 'bn';
  if (channel === 'voice') return bn
    ? `আসসালামু আলাইকুম। অধ্যাপক ডাক্তার জি সি দাসের চেম্বার থেকে বলছি। আপনার অ্যাপয়েন্টমেন্ট ${w}। পরিবর্তন বা বাতিল করতে এসএমএসের লিংক ব্যবহার করুন, অথবা চেম্বারে ফোন করুন। ধন্যবাদ।`
    : `Hello. This is a reminder from the chamber of Professor Doctor G C Das. Your appointment is on ${w}. To change or cancel it, use the link in your S M S or call the chamber. Thank you.`;
  return (bn ? {
    received: `প্রফেসর ডা. জি সি দাস: ${w} সময়ের অনুরোধ পেয়েছি। চেম্বার নিশ্চিত করলে জানানো হবে। কোড ${a.code}। ${url}`,
    booked: `প্রফেসর ডা. জি সি দাস: অ্যাপয়েন্টমেন্ট নিশ্চিত, ${w}। কোড ${a.code}। পরিবর্তন/বাতিল: ${url}`,
    moved: `প্রফেসর ডা. জি সি দাস: অ্যাপয়েন্টমেন্টের নতুন সময় ${w}। কোড ${a.code}। ${url}`,
    cancelled: `প্রফেসর ডা. জি সি দাস: ${w} এর অ্যাপয়েন্টমেন্ট বাতিল হয়েছে। নতুন সময় নিন: ${SITE}`,
    reminder: `প্রফেসর ডা. জি সি দাস: মনে করিয়ে দিচ্ছি, অ্যাপয়েন্টমেন্ট ${w}। কোড ${a.code}। ${url}`
  } : {
    received: `Prof. Dr. G. C. Das: we received your request for ${w}. We will message you when the chamber confirms it. Code ${a.code}. ${url}`,
    booked: `Prof. Dr. G. C. Das: appointment confirmed for ${w}. Code ${a.code}. ${WHERE}. Change or cancel: ${url}`,
    moved: `Prof. Dr. G. C. Das: your appointment is now ${w}. Code ${a.code}. ${url}`,
    cancelled: `Prof. Dr. G. C. Das: your appointment on ${w} is cancelled. Book again: ${SITE}`,
    reminder: `Prof. Dr. G. C. Das: reminder of your appointment on ${w}. Code ${a.code}. Change or cancel: ${url}`
  })[kind];
}
const addNotice = db.prepare('INSERT INTO notices(appt,channel,kind,text,due) VALUES(?,?,?,?,?)');
function notify(a, kind) {
  const now = Date.now(), start = at(a.date, a.time);
  db.prepare("DELETE FROM notices WHERE appt=? AND status='waiting' AND kind<>'custom'").run(a.id);
  addNotice.run(a.id, 'online', kind, words(kind, a), now);
  if (a.sms) addNotice.run(a.id, 'sms', kind, words(kind, a), now);
  if (kind === 'cancelled' || kind === 'received') return;
  const eve = at(addDays(a.date, -1), '18:00');                 // text at 6 PM the evening before
  if (eve > now) { addNotice.run(a.id, 'online', 'reminder', words('reminder', a), eve); if (a.sms) addNotice.run(a.id, 'sms', 'reminder', words('reminder', a), eve); }
  let call = start - 3 * HR;                                    // call 3 hours before, but never before 9 AM
  if (call < at(a.date, '09:00')) call = at(addDays(a.date, -1), '19:00');
  if (a.voice && call > now) addNotice.run(a.id, 'voice', 'reminder', words('reminder', a, 'voice'), call);
}
const xml = s => s.replace(/[<>&"']/g, c => `&#${c.charCodeAt(0)};`);
async function deliver(n) {
  const signal = AbortSignal.timeout(15000);
  if (n.channel === 'sms') {                                    // Alpha SMS, https://alpha.net.bd/SMS/api/
    const b = new URLSearchParams({ api_key: E.SMS_API_KEY, msg: n.text, to: '88' + n.phone }); if (E.SMS_SENDER_ID) b.set('sender_id', E.SMS_SENDER_ID);
    const r = await fetch(E.SMS_URL || 'https://api.sms.net.bd/sendsms', { method: 'POST', body: b, signal }), j = await r.json();
    if (!r.ok || +j.error !== 0) throw Error(`SMS service: ${j.msg || r.status} (${j.error})`);
  } else {                                                      // Twilio Programmable Voice
    const bn = n.lang === 'bn', say = bn ? '<Say language="bn-IN" voice="Google.bn-IN-Wavenet-A">' : '<Say language="en-GB">';
    const b = new URLSearchParams({ To: '+88' + n.phone, From: E.TWILIO_FROM, Twiml: `<Response>${say}${xml(n.text)}</Say><Pause length="1"/>${say}${xml(n.text)}</Say></Response>` });
    const r = await fetch(`${E.TWILIO_URL || 'https://api.twilio.com'}/2010-04-01/Accounts/${E.TWILIO_SID}/Calls.json`, { method: 'POST', body: b, signal, headers: { authorization: 'Basic ' + Buffer.from(E.TWILIO_SID + ':' + E.TWILIO_TOKEN).toString('base64') } });
    if (!r.ok) throw Error(`Call service: ${(await r.json().catch(() => ({}))).message || r.status}`);
  }
}
const mark = (id, st, err = '') => db.prepare('UPDATE notices SET status=?,error=?,sent=? WHERE id=?').run(st, err, st === 'sent' ? Date.now() : null, id);
let busy = false; const CAP = +(E.DAILY_MESSAGE_LIMIT || 300);
async function work() {
  if (busy) return; busy = true;
  try {
    for (const n of db.prepare("SELECT n.*,a.phone,a.lang,a.date,a.time FROM notices n JOIN appts a ON a.id=n.appt WHERE n.status='waiting' AND n.due<=? ORDER BY n.due LIMIT 50").all(Date.now())) {
      if (!db.prepare("SELECT 1 FROM notices WHERE id=? AND status='waiting'").get(n.id)) continue;   // removed while an earlier one was sending
      if (n.kind === 'reminder' && at(n.date, n.time) < Date.now()) { mark(n.id, 'skipped', 'Appointment time had passed'); continue; }
      if (n.channel === 'online') { mark(n.id, 'sent'); continue; }
      if (!(n.channel === 'sms' ? smsOn : voiceOn)) { mark(n.id, 'off', `${n.channel === 'sms' ? 'SMS' : 'Voice calls'} not switched on`); continue; }
      if (db.prepare("SELECT count(*) c FROM notices WHERE status='sent' AND channel<>'online' AND sent>?").get(Date.now() - 24 * HR).c >= CAP) { mark(n.id, 'failed', 'Daily message limit reached'); continue; }
      mark(n.id, 'sending');
      try { await deliver(n); mark(n.id, 'sent'); }
      catch (e) {
        const unsure = e.name === 'TimeoutError', again = !unsure && n.tries < 2;
        db.prepare('UPDATE notices SET status=?,tries=tries+1,due=?,error=? WHERE id=?').run(again ? 'waiting' : 'failed', Date.now() + 2 * 6e4 * (n.tries + 1), unsure ? 'No answer from the service; it may have been sent' : String(e.message).slice(0, 200), n.id);
      }
    }
  } finally { busy = false; }
}
const tick = () => work().catch(e => console.error('Notices:', e.message));

/* ---- bookings ---- */
class Bad extends Error { constructor(m, s = 400) { super(m); this.s = s; } }
const tx = f => { db.exec('BEGIN IMMEDIATE'); try { const r = f(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); if (/UNIQUE.*appts/.test(e.message)) throw new Bad('That time has just been taken. Please choose another.', 409); throw e; } };
const TYPES = ['new', 'old', 'report'], OPEN = "('pending','booked')", latin = v => String(v ?? '').replace(/[০-৯]/g, c => c.charCodeAt(0) - 0x9e6);
const ageOf = v => { v = latin(v).trim(); if (!/^\d{1,3}$/.test(v) || +v > 120) throw new Bad('Enter the age in years, from 0 to 120.'); return +v; };
const phoneOf = p => { p = latin(p).replace(/[\s()-]/g, '').replace(/^(\+?88|0088)(?=01)/, ''); if (!/^01[3-9]\d{8}$/.test(p)) throw new Bad('Enter a Bangladeshi mobile number, such as 01712-345678.'); return p; };
const free = (d, t, staff) => { if (!isDate(d) || !isTime(t) || d > addDays(day(Date.now()), settings().horizon) || !slotsFor(d, settings(), staff).includes(t)) throw new Bad('That time is no longer open. Please choose another.', 409); };
function book(b, staff) {
  const name = String(b.name || '').trim().replace(/\s+/g, ' ').slice(0, 80), phone = phoneOf(b.phone); if (name.length < 2) throw new Bad("Enter the patient's name.");
  const age = ageOf(b.age); if (!TYPES.includes(b.type)) throw new Bad('Choose the patient type.');
  const a = tx(() => {
    free(b.date, b.time, staff);
    if (!staff && db.prepare(`SELECT count(*) c FROM appts WHERE phone=? AND status IN ${OPEN} AND date>=?`).get(phone, day(Date.now())).c >= 3) throw new Bad('This number already has 3 upcoming appointments. Please call the chamber to add more.', 429);
    const token = crypto.randomBytes(15).toString('base64url'), code = Array.from(crypto.randomBytes(5), x => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[x % 32]).join('');
    const status = staff || settings().auto ? 'booked' : 'pending';
    const id = db.prepare("INSERT INTO appts(token,code,date,time,name,phone,age,ptype,why,more,lang,sms,voice,status,created) VALUES(?,?,?,?,?,?,?,?,'','',?,1,?,?,?)").run(token, code, b.date, b.time, name, phone, age, b.type, b.lang === 'en' ? 'en' : 'bn', b.voice === false ? 0 : 1, status, Date.now()).lastInsertRowid;
    const a = db.prepare('SELECT * FROM appts WHERE id=?').get(id); notify(a, status === 'pending' ? 'received' : 'booked'); return a;
  }); tick(); return a;
}
const setStatus = (a, st) => tx(() => { db.prepare('UPDATE appts SET status=? WHERE id=?').run(st, a.id); if (st === 'cancelled') notify(a, 'cancelled'); else db.prepare("DELETE FROM notices WHERE appt=? AND status='waiting' AND kind<>'custom'").run(a.id); });
const move = (a, d, t, staff) => { tx(() => { free(d, t, staff); db.prepare('UPDATE appts SET date=?,time=? WHERE id=?').run(d, t, a.id); notify({ ...a, date: d, time: t }, a.status === 'pending' ? 'received' : 'moved'); }); tick(); };
const isOpen = a => a.status === 'booked' || a.status === 'pending';
const publicView = a => ({ code: a.code, link: `/a/${a.token}`, date: a.date, time: a.time, name: a.name, lang: a.lang, status: a.status, open: isOpen(a) && at(a.date, a.time) > Date.now(), smsOn, voiceOn,
  notices: db.prepare('SELECT channel,kind,text,due,status FROM notices WHERE appt=? AND status<>\'opened\' ORDER BY due,id').all(a.id) });

/* ---- web ---- */
const hits = new Map(); setInterval(() => hits.clear(), HR).unref();
const limit = (key, n) => { const c = (hits.get(key) || 0) + 1; hits.set(key, c); if (c > n) throw new Bad('Too many tries. Please wait an hour, or call the chamber.', 429); };
// Render appends its own addresses to X-Forwarded-For, so the last one is shared by all visitors. Its edge always overwrites True-Client-IP.
const ipOf = q => E.RENDER ? String(q.headers['true-client-ip'] || '') || q.socket.remoteAddress : E.TRUST_PROXY === '1' ? String(q.headers['x-forwarded-for'] || '').split(',').pop().trim() || q.socket.remoteAddress : q.socket.remoteAddress;
const sign = v => v + '.' + crypto.createHmac('sha256', SECRET).update(v).digest('base64url');
const same = (a, b) => crypto.timingSafeEqual(crypto.createHash('sha256').update(a).digest(), crypto.createHash('sha256').update(b).digest());
const staffOk = q => { const c = /(?:^|; )s=([^;]+)/.exec(q.headers.cookie || '')?.[1] || '', v = c.split('.')[0]; return +v > Date.now() && same(c, sign(v)); };
const body = q => new Promise((ok, no) => { if (!/^application\/json/.test(q.headers['content-type'] || '')) return no(new Bad('Send JSON.', 415)); let s = ''; q.setEncoding('utf8'); q.on('data', c => { s += c; if (s.length > 2e4) { no(new Bad('Too long.', 413)); q.destroy(); } }).on('end', () => { try { const j = JSON.parse(s || '{}'); if (!j || typeof j !== 'object') throw 0; ok(j); } catch { no(new Bad('Not readable.')); } }).on('error', no); });
const file = f => fs.readFileSync(path.join(__dirname, f));
const byToken = t => { const a = db.prepare('SELECT * FROM appts WHERE token=?').get(t); if (!a) throw new Bad('Appointment not found.', 404); return a; };
const byId = i => { const a = db.prepare('SELECT * FROM appts WHERE id=?').get(+i || 0); if (!a) throw new Bad('Appointment not found.', 404); return a; };

/* ---- dashboard ---- */
const idsOf = b => { const l = [...new Set(Array.isArray(b.ids) ? b.ids.map(Number) : [])].filter(Number.isInteger); if (!l.length || l.length > 100) throw new Bad('Select between 1 and 100 appointments.'); return l; };
const fill = (t, a, l) => { const v = { name: a.name, date: nice(a.date, a.time, l), code: a.code, link: `${SITE}/a/${a.token}` }; return t.replace(/\{(name|date|code|link)\}/g, (_, k) => v[k]); };
function pick(u) {
  const w = [], v = [], g = k => u.get(k) || '', add = (c, ...x) => { w.push(c); v.push(...x); };
  if (isDate(g('from'))) add('date>=?', g('from')); if (isDate(g('to'))) add('date<=?', g('to'));
  if (['pending', 'booked', 'seen', 'missed', 'cancelled'].includes(g('status'))) add('status=?', g('status')); if (TYPES.includes(g('type'))) add('ptype=?', g('type'));
  const f = latin(g('q')).trim().toLowerCase(); if (f) add("(instr(lower(name),?)>0 OR instr(lower(code),?)>0 OR instr(phone,?)>0)", f, f, f.replace(/[\s()+-]/g, '').replace(/^88(?=01)/, '') || f);
  const d = g('sort') === 'desc' ? 'DESC' : 'ASC'; return { where: w.length ? 'WHERE ' + w.join(' AND ') : '', v, order: `ORDER BY date ${d}, time ${d}, id` };
}
function list(u) {
  const { where, v, order } = pick(u), size = 25, total = db.prepare(`SELECT count(*) c FROM appts ${where}`).get(...v).c, page = Math.min(Math.max(1, +u.get('page') || 1), Math.max(1, Math.ceil(total / size)));
  return { total, page, pages: Math.max(1, Math.ceil(total / size)), rows: db.prepare(`SELECT * FROM appts ${where} ${order} LIMIT ${size} OFFSET ${(page - 1) * size}`).all(...v).map(({ token, ...a }) => ({ ...a, link: `${SITE}/a/${token}`, past: at(a.date, a.time) <= Date.now(), when: { bn: nice(a.date, a.time, 'bn'), en: nice(a.date, a.time, 'en') },
    notices: db.prepare("SELECT channel,kind,due,status,error FROM notices WHERE appt=? AND channel<>'online' ORDER BY due,id").all(a.id) })) };
}
function summary() {
  const t = day(Date.now()), one = (q, ...v) => db.prepare(`SELECT count(*) c FROM appts WHERE ${q}`).get(...v).c, mon = t.slice(0, 7) + '%';
  return { today: t, smsOn, voiceOn, newest: db.prepare('SELECT max(id) i FROM appts').get().i || 0, pending: one("status='pending' AND date>=?", t), todayAll: one("status<>'cancelled' AND date=?", t), todaySeen: one("status='seen' AND date=?", t), monthSeen: one("status='seen' AND date LIKE ?", mon), monthMissed: one("status='missed' AND date LIKE ?", mon),
    week: Array.from({ length: 7 }, (_, i) => { const d = addDays(t, i); return { date: d, booked: one("status IN ('booked','seen','missed') AND date=?", d), pending: one("status='pending' AND date=?", d), open: slotsFor(d, settings(), true).length }; }),
    types: Object.fromEntries(TYPES.map(k => [k, one("status<>'cancelled' AND ptype=? AND date LIKE ?", k, mon)])),
    failed: db.prepare("SELECT n.channel,n.error,a.name,a.phone,a.date,a.time FROM notices n JOIN appts a ON a.id=n.appt WHERE n.status='failed' AND a.date>=? ORDER BY n.id DESC LIMIT 20").all(t) };
}
function zip(files) {                                           // an .xlsx file is a zip of XML parts
  const parts = [], dir = []; let at0 = 0;
  for (const [name, text] of files) {
    const raw = Buffer.from(text), z = zlib.deflateRawSync(raw), n = Buffer.from(name), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt16LE(0x21, 12); h.writeUInt32LE(zlib.crc32(raw), 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); h.copy(c, 6, 4, 28); c.writeUInt32LE(at0, 42); parts.push(h, n, z); dir.push(c, n); at0 += 30 + n.length + z.length;
  }
  const d = Buffer.concat(dir), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at0, 16); return Buffer.concat([...parts, d, e]);
}
function excel(u) {
  const { where, v, order } = pick(u), bn = u.get('lang') === 'bn', rows = db.prepare(`SELECT * FROM appts ${where} ${order}`).all(...v), esc = s => String(s ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '').replace(/[<>&]/g, c => `&#${c.charCodeAt(0)};`);
  const head = bn ? ['কোড', 'তারিখ', 'সময়', 'নাম', 'বয়স', 'মোবাইল', 'রোগীর ধরন', 'অবস্থা', 'বুকিংয়ের সময়'] : ['Code', 'Date', 'Time', 'Name', 'Age', 'Mobile', 'Patient type', 'Status', 'Booked at'];
  const ty = bn ? { new: 'নতুন', old: 'পুরাতন', report: 'রিপোর্ট' } : { new: 'New', old: 'Old', report: 'Report' }, st = bn ? { pending: 'অপেক্ষমাণ', booked: 'নিশ্চিত', seen: 'দেখা হয়েছে', missed: 'আসেননি', cancelled: 'বাতিল' } : { pending: 'Awaiting confirmation', booked: 'Confirmed', seen: 'Seen', missed: 'Missed', cancelled: 'Cancelled' };
  const S = (x, s = 0) => c => `<c r="${c}" t="inlineStr" s="${s}"><is><t xml:space="preserve">${esc(x)}</t></is></c>`, N = (x, s = 0) => c => x == null ? '' : `<c r="${c}" s="${s}"><v>${x}</v></c>`, date = d => Date.parse(d + 'T00:00Z') / 864e5 + 25569;
  const line = (cells, i) => `<row r="${i + 1}">${cells.map((f, k) => f('ABCDEFGHI'[k] + (i + 1))).join('')}</row>`;
  const data = [head.map(h => S(h, 1)), ...rows.map(a => [S(a.code), N(date(a.date), 2), N(mins(a.time) / 1440, 3), S(a.name), N(a.age), S(a.phone), S(ty[a.ptype] || ''), S(st[a.status]), N((a.created + 6 * HR) / 864e5 + 25569, 4)])].map(line).join('');
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006', T = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  return zip([['[Content_Types].xml', `${X}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${T}sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${T}worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${T}styles+xml"/></Types>`],
    ['_rels/.rels', `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${X}<workbook xmlns="${M}" xmlns:r="${R}"><sheets><sheet name="Appointments" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${R}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `${X}<styleSheet xmlns="${M}"><numFmts count="3"><numFmt numFmtId="164" formatCode="dd\\ mmm\\ yyyy"/><numFmt numFmtId="165" formatCode="h:mm\\ AM/PM"/><numFmt numFmtId="166" formatCode="dd\\ mmm\\ yyyy\\ h:mm\\ AM/PM"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF06264F"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>${[164, 165, 166].map(n => `<xf numFmtId="${n}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`).join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ['xl/worksheets/sheet1.xml', `${X}<worksheet xmlns="${M}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${[10, 14, 11, 28, 7, 15, 14, 22, 22].map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${data}</sheetData><autoFilter ref="A1:I${rows.length + 1}"/></worksheet>`]]);
}

async function api(q, url, res) {
  const p = url.pathname, post = q.method === 'POST', up = p === '/api/staff/photo', b = post && !up ? await body(q) : {}; let m;
  if (p === '/api/days' && !post) { const s = settings(); return { days: days(), hours: s.hours, slot: s.slot, smsOn, voiceOn, auto: s.auto }; }
  if (p === '/api/gallery' && !post) return gallery();
  if (p === '/api/book' && post) { limit('b' + ipOf(q), 8); return publicView(book(b)); }
  if (m = /^\/api\/a\/([\w-]{20})(?:\/(cancel|move))?$/.exec(p)) {
    const a = byToken(m[1]); if (!m[2] && !post) return publicView(a); if (!post || !m[2]) throw new Bad('Not found.', 404);
    limit('c' + a.id, 10); if (!isOpen(a) || at(a.date, a.time) <= Date.now()) throw new Bad('This appointment can no longer be changed online.', 409);
    if (m[2] === 'cancel') { setStatus(a, 'cancelled'); tick(); } else move(a, b.date, b.time); return publicView(byToken(m[1]));
  }
  if (p === '/api/login' && post) {
    limit('l' + ipOf(q), 10); if (!same(String(b.password || ''), E.ADMIN_PASSWORD)) throw new Bad('Wrong password.', 401);
    res.setHeader('set-cookie', `s=${sign(String(Date.now() + 12 * HR))}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200${SITE.startsWith('https') ? '; Secure' : ''}`); return { ok: 1 };
  }
  if (p === '/api/logout' && post) { res.setHeader('set-cookie', 's=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'); return { ok: 1 }; }
  if (!p.startsWith('/api/staff')) throw new Bad('Not found.', 404);
  if (!staffOk(q)) throw new Bad('Please sign in.', 401);
  if (p === '/api/staff/day' && !post) {
    const d = isDate(url.searchParams.get('date') || '') ? url.searchParams.get('date') : day(Date.now());
    return { date: d, today: day(Date.now()), closed: !!db.prepare('SELECT 1 FROM closed WHERE date=?').get(d), slots: slotsFor(d, settings(), true), smsOn, voiceOn, newest: db.prepare('SELECT max(id) i FROM appts').get().i || 0,
      appts: db.prepare('SELECT * FROM appts WHERE date=? ORDER BY time,id').all(d).map(({ token, ...a }) => ({ ...a, notices: db.prepare("SELECT channel,kind,due,status,error FROM notices WHERE appt=? AND channel<>'online' ORDER BY due,id").all(a.id) })),
      counts: db.prepare("SELECT date,count(*) n FROM appts WHERE status<>'cancelled' AND date>=? GROUP BY date").all(addDays(day(Date.now()), -1)),
      failed: db.prepare("SELECT n.id,n.channel,n.kind,n.error,a.name,a.phone,a.date,a.time FROM notices n JOIN appts a ON a.id=n.appt WHERE n.status='failed' AND a.date>=? ORDER BY n.id DESC LIMIT 20").all(day(Date.now())) };
  }
  if (p === '/api/staff/summary' && !post) return summary();
  if (p === '/api/staff/list' && !post) return list(url.searchParams);
  if (p === '/api/staff/confirm' && post) {
    let done = 0, skipped = 0;
    for (const id of idsOf(b)) { const a = byId(id); if (a.status !== 'pending' || at(a.date, a.time) <= Date.now()) { skipped++; continue; } tx(() => { db.prepare("UPDATE appts SET status='booked' WHERE id=?").run(a.id); notify({ ...a, status: 'booked' }, 'booked'); }); done++; }
    tick(); return { done, skipped };
  }
  if (p === '/api/staff/message' && post) {
    const text = String(b.text || '').trim(), ids = idsOf(b), l = b.lang === 'en' ? 'en' : 'bn'; if (!text) throw new Bad('Write a message first.'); if (text.length > 600) throw new Bad('Keep the message under 600 characters.');
    if (b.opened) { const a = byId(ids[0]); db.prepare("INSERT INTO notices(appt,channel,kind,text,due,status) VALUES(?,?,'custom',?,?,'opened')").run(a.id, b.channel === 'sms' ? 'sms' : 'whatsapp', fill(text, a, l), Date.now()); return { done: 1 }; }
    if (!smsOn) throw new Bad('SMS is not switched on.', 409);
    const all = ids.map(byId); tx(() => all.forEach(a => addNotice.run(a.id, 'sms', 'custom', fill(text, a, l), Date.now()))); tick(); return { done: all.length };
  }
  if (p === '/api/staff/book' && post) { book(b, true); return { ok: 1 }; }
  if (p === '/api/staff/status' && post) {
    const a = byId(b.id); if (!['booked', 'seen', 'missed', 'cancelled'].includes(b.status) || a.status === 'cancelled') throw new Bad('A cancelled appointment cannot be changed. Book a new one.');
    if (b.status === 'booked') tx(() => { db.prepare("UPDATE appts SET status='booked' WHERE id=?").run(a.id); }); else setStatus(a, b.status); tick(); return { ok: 1 };
  }
  if (p === '/api/staff/move' && post) { const a = byId(b.id); if (!isOpen(a)) throw new Bad('Only a booked appointment can be moved.'); move(a, b.date, b.time, true); return { ok: 1 }; }
  if (p === '/api/staff/close' && post) {
    if (!isDate(b.date)) throw new Bad('Choose a date.');
    if (b.open) { db.prepare('DELETE FROM closed WHERE date=?').run(b.date); return { ok: 1 }; }
    db.prepare('INSERT OR IGNORE INTO closed(date) VALUES(?)').run(b.date); const l = db.prepare(`SELECT * FROM appts WHERE date=? AND status IN ${OPEN}`).all(b.date);
    if (b.cancelAll) { l.forEach(a => setStatus(a, 'cancelled')); tick(); } return { booked: b.cancelAll ? 0 : l.length };
  }
  if (up && post) {
    if (q.headers['content-type'] !== 'image/jpeg') throw new Bad('Choose a photo.', 415);
    const buf = await photoBody(q); if (!(buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)) throw new Bad('Choose a photo.');
    if (gallery().photos.length >= 200) throw new Bad('The gallery is full. Remove a photo first.');
    const ref = crypto.randomBytes(10).toString('hex') + '.jpg'; fs.writeFileSync(path.join(MEDIA, ref), buf);
    addMedia('photo', ref, cap(url.searchParams.get('en')), cap(url.searchParams.get('bn'))); return gallery();
  }
  if (p === '/api/staff/gallery' && post) {
    if (b.do === 'video') {
      const id = /^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/|embed\/))([\w-]{11})(?![\w-])/.exec(String(b.url || '').trim())?.[1];
      if (!id) throw new Bad('Paste a YouTube video link.'); if (!cap(b.en) && !cap(b.bn)) throw new Bad('Enter a title.');
      if (db.prepare('SELECT 1 FROM media WHERE ref=?').get(id)) throw new Bad('That video is already in the gallery.'); addMedia('video', id, cap(b.en), cap(b.bn), cap(b.by)); return gallery();
    }
    const m = db.prepare('SELECT * FROM media WHERE id=?').get(+b.id || 0); if (!m) throw new Bad('Not found.', 404);
    if (b.do === 'remove') { db.prepare('DELETE FROM media WHERE id=?').run(m.id); db.prepare("DELETE FROM flags WHERE k='portrait' AND v=?").run(m.ref); if (m.kind === 'photo') fs.rmSync(path.join(MEDIA, m.ref), { force: true }); }
    else if (b.do === 'first') db.prepare('UPDATE media SET pos=(SELECT min(pos)-1 FROM media) WHERE id=?').run(m.id);
    else if (b.do === 'portrait' && m.kind === 'photo') db.prepare("INSERT OR REPLACE INTO flags VALUES('portrait',?)").run(m.ref);
    else throw new Bad('Not found.', 404); return gallery();
  }
  if (p === '/api/staff/settings') {
    if (!post) return settings(); const h = {};
    for (let i = 0; i < 7; i++) { const v = b.hours?.[i]; if (!v) continue; if (!isTime(v[0]) || !isTime(v[1]) || v[0] >= v[1]) throw new Bad('Each closing time must be after its opening time.'); h[i] = [v[0], v[1]]; }
    const n = (v, lo, hi, w) => { v = Math.round(+v); if (!(v >= lo && v <= hi)) throw new Bad(`${w} must be between ${lo} and ${hi}.`); return v; };
    const s = { hours: h, slot: n(b.slot, 5, 120, 'Minutes per patient'), auto: !!b.auto, lead: n(b.lead, 0, 2880, 'Minimum notice'), horizon: n(b.horizon, 1, 120, 'Days open for booking') };
    db.prepare('UPDATE settings SET json=? WHERE id=1').run(JSON.stringify(s)); return s;
  }
  throw new Bad('Not found.', 404);
}
// Search engines are asked to stay away until the draft notes are switched off in index.html.
const DRAFT = /<body class="draft">/.test(file('index.html'));
/* ---- daily backup: a clean copy of the database, the newest 7 are kept ---- */
function backup() {
  if (!E.BACKUP_DIR) return;
  try {
    fs.mkdirSync(E.BACKUP_DIR, { recursive: true }); const to = path.join(E.BACKUP_DIR, `appointments-${day(Date.now())}.db`);
    if (fs.existsSync(to)) return;
    fs.rmSync(to + '.part', { force: true }); db.prepare('VACUUM INTO ?').run(to + '.part'); fs.renameSync(to + '.part', to);
    fs.readdirSync(E.BACKUP_DIR).filter(f => /^appointments-\d{4}-\d\d-\d\d\.db$/.test(f)).sort().slice(0, -7).forEach(f => fs.rmSync(path.join(E.BACKUP_DIR, f)));
  } catch (e) { console.error('Backup failed: ' + e.message); }
}
http.createServer(async (q, res) => {
  if (DRAFT) res.setHeader('x-robots-tag', 'noindex');
  const H = (s, t, d) => { res.writeHead(s, { 'content-type': t, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY',
    'content-security-policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob: https://i.ytimg.com; frame-src https://www.youtube-nocookie.com; frame-ancestors 'none'; base-uri 'none'" }); res.end(d); };
  try {
    const url = new URL(q.url, 'http://x'), p = url.pathname;
    if (p === '/api/staff/appointments.xlsx') {
      if (!staffOk(q)) throw new Bad('Please sign in.', 401);
      res.setHeader('content-disposition', `attachment; filename="appointments-${day(Date.now())}.xlsx"`); return H(200, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', excel(url.searchParams));
    }
    if (p.startsWith('/api/')) return H(200, 'application/json', JSON.stringify(await api(q, url, res)));
    if (p === '/healthz') { db.prepare('SELECT 1 FROM settings').get(); return H(200, 'text/plain', 'ok'); }
    if (p === '/') return H(200, 'text/html; charset=utf-8', file('index.html'));
    if (p === '/admin') return H(200, 'text/html; charset=utf-8', file('admin.html'));
    if (/^\/a\/[\w-]{20}$/.test(p)) return H(200, 'text/html; charset=utf-8', file('my.html'));
if (/^\/media\/[a-f0-9]{20}\.jpg$/.test(p) && fs.existsSync(path.join(MEDIA, p.slice(7)))) return H(200, 'image/jpeg', fs.readFileSync(path.join(MEDIA, p.slice(7))));
    H(404, 'text/plain', 'Page not found');
  } catch (e) { if (!e.s) console.error(e); if (!res.headersSent) H(e.s || 500, 'application/json', JSON.stringify({ error: e.s ? e.message : 'Something went wrong. Please call the chamber.' })); }
}).listen(PORT, E.HOST || '0.0.0.0', () => console.log(`Running at ${SITE}  SMS ${smsOn ? 'on' : 'off'}, voice calls ${voiceOn ? 'on' : 'off'}`));
setInterval(tick, +(E.TICK_MS || 15000)); tick();
backup(); setInterval(backup, HR);
