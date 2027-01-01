// Makes the free GitHub Pages version in docs/ from index.html: same page, but a booking is a request that the patient sends to the chamber by SMS (or WhatsApp). Nothing is stored here.
// Run again after changing index.html:  node build-free-page.js
const fs = require('node:fs'), path = require('node:path'), D = path.join(__dirname, 'docs');
let s = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const swap = (a, b) => { if (s.split(a).length !== 2) throw Error('Expected once in index.html: ' + a.slice(0, 80)); s = s.replace(a, () => b); };
const cut = (from, to, b) => { const i = s.indexOf(from), j = s.indexOf(to, i); if (i < 0 || j < 0) throw Error('Not found in index.html: ' + from.slice(0, 80)); s = s.slice(0, i) + b + s.slice(j); };

// Set to the chamber's WhatsApp number, such as '8801721868606', once it is known to be on WhatsApp. Empty hides the WhatsApp button.
const WHATSAPP = '';
// Photos on the free page. Two more are in starter-photos (4-event, 5-chattogram) and wait for Tanvir's answer.
const PHOTOS = [['3-portrait', 'Prof. Dr. Gobinda Chandra Das', 'অধ্যাপক ডা. গোবিন্দ চন্দ্র দাস'], ['1-lecture', 'Giving a lecture', 'বক্তৃতা দিচ্ছেন'],
  ['2-conference', 'At an American College for Advancement in Medicine conference', 'আমেরিকান কলেজ ফর অ্যাডভান্সমেন্ট ইন মেডিসিনের সম্মেলনে']];

// Public page: no draft notes.
s = s.replace(/<!-- Before going live:.*?-->\n/, '').replace(/<p class="note" >.*?<\/p>\n/, '');
swap('<body class="draft">', '<body>');
swap('Book an appointment online or call 01721-868606.', 'Request an appointment or call 01721-868606.');
// The sources disagree on whether the post is current or past, so the page says only what both support.
swap('<span class="check">Retired founding head, Allergy', '<span class="check">Founding head, Allergy');
swap('<dl id="hrs" data-dyn></dl>', '<dl id="hrs" data-dyn></dl><p style="margin-top:8px">Please call before you come.</p>');
swap('<div class="next" id="next" data-dyn></div>', '<div class="next"><div><small>For an appointment</small><b>01721-868606</b></div><a class="btn" href="#book">Book now</a></div>');
swap('px">Choose a time, fill in four details and send. The chamber confirms your appointment.', 'px">Fill in the form and send it by SMS. Your appointment is set only when the chamber confirms it.');
// The form: same fields as the full site, with a preferred day instead of a time slot.
cut('    <p id="demo" hidden>', '      <label class="w"><span>Patient\'s name', '    <form id="f" novalidate>\n');
cut('      <p id="err" class="w er"', '  </div>\n</div></section>\n</main>', `      <label class="w"><span>Preferred day</span><select id="day" data-dyn></select></label>
      <p id="err" class="w er" role="alert" data-dyn hidden></p>
      <button class="btn w" id="go">Request appointment</button>
      <small class="w">Your message app opens with the request written. Your SMS charge applies.</small>
    </form>
    <div id="done" tabindex="-1" hidden>
      <h3>Last step: send the message</h3>
      <p style="margin:10px 0">Press Send in your message app. The chamber gets your request only after that, and will contact you to confirm.</p>
      <p id="msg" data-dyn style="background:#e6f3fb;border-radius:14px;padding:14px 16px;white-space:pre-line;overflow-wrap:anywhere"></p>
      <div class="acts" style="margin-top:18px"><a class="btn" id="sms">Open SMS</a>${WHATSAPP && '<a class="btn" id="wa" target="_blank" rel="noopener">Open WhatsApp</a>'}<button type="button" class="btn b" id="copy" data-dyn></button></div>
      <p style="margin-top:14px">On a computer? Copy the message and send it from your phone to 01721-868606, or call.</p>
      <button type="button" class="link" id="edit">Change details</button>
    </div>
`);

swap('const B={', `const B={
"Please call before you come.":"আসার আগে অনুগ্রহ করে ফোন করুন।","For an appointment":"অ্যাপয়েন্টমেন্টের জন্য","Fill in the form and send it by SMS. Your appointment is set only when the chamber confirms it.":"ফর্মটি পূরণ করে এসএমএসে পাঠান। চেম্বার নিশ্চিত করলেই অ্যাপয়েন্টমেন্ট চূড়ান্ত হবে।",
"Appointment request":"অ্যাপয়েন্টমেন্টের অনুরোধ","Preferred day":"যে দিন আসতে চান","Choose a day":"দিন বাছুন","Choose a day.":"একটি দিন বাছুন।","Request appointment":"অ্যাপয়েন্টমেন্টের অনুরোধ করুন","Your message app opens with the request written. Your SMS charge applies.":"আপনার মেসেজ অ্যাপে অনুরোধটি লেখা অবস্থায় খুলবে। এসএমএসের স্বাভাবিক খরচ লাগবে।",
"Last step: send the message":"শেষ ধাপ: মেসেজটি পাঠান","Press Send in your message app. The chamber gets your request only after that, and will contact you to confirm.":"মেসেজ অ্যাপে Send চাপুন। এরপরই চেম্বার আপনার অনুরোধ পাবে এবং নিশ্চিত করতে যোগাযোগ করবে।",
"Open SMS":"এসএমএস খুলুন","Open WhatsApp":"হোয়াটসঅ্যাপ খুলুন","Copy message":"মেসেজ কপি করুন","Copied":"কপি হয়েছে","Change details":"তথ্য পরিবর্তন করুন",
"On a computer? Copy the message and send it from your phone to 01721-868606, or call.":"কম্পিউটারে আছেন? মেসেজটি কপি করে ফোন থেকে 01721-868606 নম্বরে পাঠান, অথবা কল করুন।",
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
const o=$('day').value,now=Date.now()+216e5;$('day').innerHTML='<option value="">'+T('Choose a day')+'</option>';
for(let i=0;i<15;i++){const d=new Date(now+i*864e5).toISOString(),h=HOURS[new Date(d.slice(0,10)+'T00:00Z').getUTCDay()];if(!h||!i&&d.slice(11,16)>=h[1])continue;$('day').add(new Option(dt(d.slice(0,10),long),d.slice(0,10)))}
$('day').value=o;if($('day').selectedIndex<0)$('day').value='';$('copy').textContent=T('Copy message');if(!$('err').hidden)$('err').textContent=T($('err').dataset.m);if(req)write()}
let req;const fail=m=>{$('err').hidden=!m;$('err').dataset.m=m;$('err').textContent=T(m)},latin=v=>v.replace(/[০-৯]/g,c=>'০১২৩৪৫৬৭৮৯'.indexOf(c));
function write(){const K={new:'New',old:'Old',report:'Report'},m=[T('Appointment request'),T('Patient\\'s name')+': '+req.name,T('Age (years)')+': '+num(req.age),T('Mobile number')+': '+req.phone,T('Patient type')+': '+T(K[req.type]),T('Preferred day')+': '+dt(req.day,long)].join('\\n'),e=encodeURIComponent(m);
$('msg').textContent=m;$('copy').textContent=T('Copy message');$('sms').href='sms:+8801721868606?body='+e;if($('wa'))$('wa').href='https://wa.me/WA_NUMBER?text='+e}
$('f').onsubmit=e=>{e.preventDefault();const name=$('name').value.trim(),a=latin($('age').value.trim()),phone=latin($('phone').value).replace(/[\\s()-]/g,'').replace(/^(\\+?88|0088)(?=01)/,''),type=document.querySelector('[name=type]:checked')?.value,day=$('day').value;
const bad=name.length<2?['Enter the patient\\'s name.','name']:!/^\\d{1,3}$/.test(a)||+a>120?['Enter the age in years, from 0 to 120.','age']:!/^01[3-9]\\d{8}$/.test(phone)?['Enter a Bangladeshi mobile number, such as 01712-345678.','phone']:!type?['Choose the patient type.']:!day?['Choose a day.','day']:0;
if(bad){fail(bad[0]);(bad[1]?$(bad[1]):document.querySelector('[name=type]')).focus();return}
fail('');req={name,age:+a,phone,type,day};write();$('f').hidden=true;$('done').hidden=false;$('done').focus({preventScroll:true});$('done').scrollIntoView({block:'center'});if(matchMedia('(pointer:coarse)').matches)location.href=$('sms').href};
$('edit').onclick=()=>{$('done').hidden=true;$('f').hidden=false;$('name').focus()};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('msg').textContent)}catch{const r=document.createRange();r.selectNodeContents($('msg'));getSelection().removeAllRanges();getSelection().addRange(r);if(!document.execCommand('copy'))return}$('copy').textContent=T('Copied')};
`.replace('WA_NUMBER', WHATSAPP));
cut("$('demo').hidden=!demo;", '}</script>', 'translate();draw();gal();\n');
if (/\/api\/|\/admin|class="draft"/.test(s)) throw Error('Server-only parts are still in the page.');

fs.rmSync(D, { recursive: true, force: true }); fs.mkdirSync(path.join(D, 'photos'), { recursive: true });
fs.writeFileSync(path.join(D, 'index.html'), s); fs.writeFileSync(path.join(D, '.nojekyll'), '');
for (const [f] of PHOTOS) fs.copyFileSync(path.join(__dirname, 'starter-photos', f + '.jpg'), path.join(D, 'photos', f + '.jpg'));
console.log('Made docs/');
