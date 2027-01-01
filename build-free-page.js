// Makes the free GitHub Pages version in docs/ from index.html: same page, but patients call or send an SMS instead of booking online.
// Run again after changing index.html:  node build-free-page.js
const fs = require('node:fs'), path = require('node:path'), D = path.join(__dirname, 'docs');
let s = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const swap = (a, b) => { if (s.split(a).length !== 2) throw Error('Expected once in index.html: ' + a.slice(0, 80)); s = s.replace(a, () => b); };
const cut = (from, to, b) => { const i = s.indexOf(from), j = s.indexOf(to, i); if (i < 0 || j < 0) throw Error('Not found in index.html: ' + from.slice(0, 80)); s = s.slice(0, i) + b + s.slice(j); };

// Photos on the free page. Two more are in starter-photos (4-event, 5-chattogram) and wait for Tanvir's answer.
const PHOTOS = [['3-portrait', 'Prof. Dr. Gobinda Chandra Das', 'অধ্যাপক ডা. গোবিন্দ চন্দ্র দাস'], ['1-lecture', 'Giving a lecture', 'বক্তৃতা দিচ্ছেন'],
  ['2-conference', 'At an American College for Advancement in Medicine conference', 'আমেরিকান কলেজ ফর অ্যাডভান্সমেন্ট ইন মেডিসিনের সম্মেলনে']];

// Public page: no draft notes.
s = s.replace(/<!-- Before going live:.*?-->\n/, '').replace(/<p class="note" >.*?<\/p>\n/, '');
swap('<body class="draft">', '<body>');
swap('Book an appointment online or call 01721-868606.', 'Call 01721-868606 for an appointment.');
// The sources disagree on whether the post is current or past, so the page says only what both support.
swap('<span class="check">Retired founding head, Allergy', '<span class="check">Founding head, Allergy');
swap('<dl id="hrs" data-dyn></dl>', '<dl id="hrs" data-dyn></dl><p style="margin-top:8px">Please call before you come.</p>');
swap('<div class="next" id="next" data-dyn></div>', '<div class="next"><div><small>For an appointment</small><b>01721-868606</b></div><a class="btn" data-sms href="sms:+8801721868606">Send an SMS</a></div>');
swap('px">Choose a time, fill in four details and send. The chamber confirms your appointment.', 'px">Call or send an SMS to the chamber. Your appointment is set only when the chamber confirms it.');
swap('<p>Prefer to book by phone?</p><a class="tel" href="tel:+8801721868606">01721-868606</a>', '');
cut('    <p id="demo" hidden>', '  </div>\n</div></section>\n</main>', `    <h3>Call the chamber</h3><a class="tel" href="tel:+8801721868606">01721-868606</a>
    <p style="margin:14px 0 8px"><b>Keep these ready</b></p>
    <ul style="margin:0 0 22px;padding-left:22px"><li>Patient's name and age</li><li>Mobile number</li><li>New patient, old patient or report</li><li>The day you prefer</li></ul>
    <div class="acts" style="margin-top:0"><a class="btn" href="tel:+8801721868606">Call now</a><a class="btn b" data-sms href="sms:+8801721868606">Send an SMS</a></div>
`);
swap('<a class="btn" href="#book">Book now</a></div>\n<footer>', '<a class="btn" data-sms href="sms:+8801721868606">Send an SMS</a></div>\n<footer>');

swap('const B={', `const B={
"Please call before you come.":"আসার আগে অনুগ্রহ করে ফোন করুন।","For an appointment":"অ্যাপয়েন্টমেন্টের জন্য","Send an SMS":"এসএমএস পাঠান","Call now":"এখনই কল করুন","Call the chamber":"চেম্বারে ফোন করুন",
"Call or send an SMS to the chamber. Your appointment is set only when the chamber confirms it.":"চেম্বারে কল করুন বা এসএমএস পাঠান। চেম্বার নিশ্চিত করলেই অ্যাপয়েন্টমেন্ট চূড়ান্ত হবে।",
"Keep these ready":"এই তথ্যগুলো হাতের কাছে রাখুন","Patient's name and age":"রোগীর নাম ও বয়স","New patient, old patient or report":"নতুন রোগী, পুরাতন রোগী, নাকি রিপোর্ট","The day you prefer":"যে দিন আসতে চান",
"Founding head, Allergy and Clinical Immunology, Shaheed Suhrawardy Medical College Hospital":"প্রতিষ্ঠাতা প্রধান, অ্যালার্জি ও ক্লিনিক্যাল ইমিউনোলজি, শহীদ সোহরাওয়ার্দী মেডিকেল কলেজ হাসপাতাল",`);
// Photos sit beside the page, because GitHub serves it from a subfolder.
swap("src=m=>'/media/'+encodeURIComponent(m.ref)", "src=m=>'photos/'+encodeURIComponent(m.ref)");
swap("u='/media/'+encodeURIComponent(G.portrait)", "u='photos/'+encodeURIComponent(G.portrait)");
swap("let G={photos:[],portrait:''", `let G={photos:${JSON.stringify(PHOTOS.map(([f, en, bn]) => ({ ref: f + '.jpg', en, bn })))},portrait:'3-portrait.jpg'`);
// No server here: drop the booking code and keep the services, hours and language switch.
swap("const demo=location.protocol==='file:',WD=", 'const WD=');
cut('function sample()', 'function hours(h)', '');
cut('const next=()=>', 'function draw(){', '');
cut('hours(data?.hours||HOURS);', "document.querySelectorAll('.lang button').forEach(b=>b.onclick", `hours(HOURS);
const m=lang==='bn'?'অ্যাপয়েন্টমেন্ট চাই। রোগীর নাম: , বয়স: , ধরন (নতুন/পুরাতন/রিপোর্ট): , পছন্দের দিন: ':'Appointment request. Name: , Age: , Type (New/Old/Report): , Preferred day: ';
document.querySelectorAll('[data-sms]').forEach(a=>a.href='sms:+8801721868606?body='+encodeURIComponent(m))}
`);
cut("$('demo').hidden=!demo;", '}</script>', 'translate();draw();gal();\n');
if (/\/api\/|\/admin|class="draft"/.test(s)) throw Error('Server-only parts are still in the page.');

fs.rmSync(D, { recursive: true, force: true }); fs.mkdirSync(path.join(D, 'photos'), { recursive: true });
fs.writeFileSync(path.join(D, 'index.html'), s); fs.writeFileSync(path.join(D, '.nojekyll'), '');
for (const [f] of PHOTOS) fs.copyFileSync(path.join(__dirname, 'starter-photos', f + '.jpg'), path.join(D, 'photos', f + '.jpg'));
console.log('Made docs/');
