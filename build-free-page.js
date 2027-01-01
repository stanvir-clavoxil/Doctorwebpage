// Makes the public GitHub Pages version in docs/ from index.html.
// Run again after changing index.html:  node build-free-page.js
// BOOKING: the address of the booking server (worker.js on Cloudflare), such as 'https://prof-gc-das.example.workers.dev'.
// While it is empty, the form writes an SMS to the chamber and nothing is stored.
const BOOKING = '';
const fs = require('node:fs'), path = require('node:path'), D = path.join(__dirname, 'docs');
let s = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const swap = (a, b) => { if (s.split(a).length !== 2) throw Error('Expected once in index.html: ' + a.slice(0, 80)); s = s.replace(a, () => b); };

// Photos on the free page. Two more are in starter-photos (4-event, 5-chattogram) and wait for Tanvir's answer.
const PHOTOS = [['1-lecture', 'Giving a lecture', 'বক্তৃতা দিচ্ছেন'],
  ['2-conference', 'At an American College for Advancement in Medicine conference', 'আমেরিকান কলেজ ফর অ্যাডভান্সমেন্ট ইন মেডিসিনের সম্মেলনে'], ['3-portrait', 'Prof. Dr. Gobinda Chandra Das', 'অধ্যাপক ডা. গোবিন্দ চন্দ্র দাস']];

// Public page: no draft notes.
s = s.replace(/<!-- Before going live:.*?-->\n/, '').replace(/<p class="note" >.*?<\/p>\n/, '');
swap('<body class="draft">', '<body>');
swap('Book an appointment online or call 01721-868606.', 'Request an appointment or call 01721-868606.');
// The sources disagree on whether the post is current or past, so the page says only what both support.
swap('<span class="check">Retired founding head, Allergy', '<span class="check">Founding head, Allergy');
swap('<dl id="hrs" data-dyn></dl>', '<dl id="hrs" data-dyn></dl><p style="margin-top:8px">Please call before you come.</p>');
if (!BOOKING) {
  swap('Fill in this short form. Your appointment is set when the chamber confirms it.</p>', 'Fill in the form and send it by SMS. Your appointment is set only when the chamber confirms it.</p>');
  swap('let data,sms=false', 'let data,sms=true'); swap('draw();gal();load();', 'draw();gal();'); swap('API||!G.src', 'API');
}
swap('const B={', `const B={
"Please call before you come.":"আসার আগে অনুগ্রহ করে ফোন করুন।","Fill in the form and send it by SMS. Your appointment is set only when the chamber confirms it.":"ফর্মটি পূরণ করে এসএমএসে পাঠান। চেম্বার নিশ্চিত করলেই অ্যাপয়েন্টমেন্ট চূড়ান্ত হবে।",
"Founding head, Allergy and Clinical Immunology, Shaheed Suhrawardy Medical College Hospital":"প্রতিষ্ঠাতা প্রধান, অ্যালার্জি ও ক্লিনিক্যাল ইমিউনোলজি, শহীদ সোহরাওয়ার্দী মেডিকেল কলেজ হাসপাতাল",`);
swap("const API=''", `const API=${JSON.stringify(BOOKING)}`);
// Photos sit beside the page, so it is complete even before the booking server answers.
swap("let G={photos:[],portrait:''", `let G={src:'photos/',photos:${JSON.stringify(PHOTOS.map(([f, en, bn]) => ({ ref: f + '.jpg', src: 'photos/', en, bn })))},portrait:'3-portrait.jpg'`);
if (/class="draft"/.test(s)) throw Error('Draft notes are still in the page.');

fs.rmSync(D, { recursive: true, force: true }); fs.mkdirSync(path.join(D, 'photos'), { recursive: true });
fs.writeFileSync(path.join(D, 'index.html'), s); fs.writeFileSync(path.join(D, '.nojekyll'), '');
for (const [f] of PHOTOS) fs.copyFileSync(path.join(__dirname, 'starter-photos', f + '.jpg'), path.join(D, 'photos', f + '.jpg'));
console.log('Made docs/');
