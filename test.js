// Run: node test.js   Uses stand-in SMS and call services, so nothing real is sent.
// With BASE=http://localhost:8787 it runs the parts that need no direct database access against a local Cloudflare copy.
const http=require('node:http'),{spawn}=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert');
const {DatabaseSync}=require('node:sqlite'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'appt-')),DB=path.join(dir,'t.db'),CF=process.env.BASE||'',B=CF||'http://localhost:3999',SITE='https://public.example';
const got=[];let failNext=0;const mock=http.createServer((q,r)=>{let s='';q.on('data',c=>s+=c).on('end',()=>{const b=Object.fromEntries(new URLSearchParams(s));got.push({url:q.url,...b});r.setHeader('content-type','application/json');if(q.url==='/sms'&&failNext>0){failNext--;return r.end('{"error":417,"msg":"Insufficient balance"}')}r.end(q.url==='/sms'?'{"error":0,"msg":"ok"}':'{"sid":"CA1"}')})});
const wait=ms=>new Promise(r=>setTimeout(r,ms));let ck='',ip=0;
const call=async(p,b,h={})=>{const r=await fetch(B+p,b?{method:'POST',headers:{'content-type':'application/json',cookie:ck,...h},body:JSON.stringify(b)}:{headers:{cookie:ck,...h}});return{s:r.status,j:await r.json(),c:r.headers.get('set-cookie'),h:r.headers}};
const from=x=>({'x-forwarded-for':x,'cf-connecting-ip':x}),book=b=>call('/api/book',{name:'Test Patient',phone:'01712345678',age:'34',type:'new',lang:'en',...b},from('10.0.0.'+(++ip)));
let n=0;const t=(m,c)=>{assert(c,m);n++;console.log('ok  '+m)};
mock.listen(3998,async()=>{let p,db;
if(!CF)p=spawn(process.execPath,[path.join(__dirname,'server.js')],{env:{...process.env,PORT:3999,ADMIN_PASSWORD:'test-password-1',DB_FILE:DB,TICK_MS:200,SMS_URL:'http://localhost:3998/sms',TWILIO_SID:'AC1',TWILIO_TOKEN:'t',TWILIO_FROM:'+15550100',TWILIO_URL:'http://localhost:3998',TRUST_PROXY:'1',PUBLIC_SITE:SITE},stdio:['ignore','ignore','inherit']});
try{for(let i=0;i<50;i++){try{await fetch(B+'/healthz');break}catch{await wait(100)}}
if(!CF){db=new DatabaseSync(DB);db.exec('PRAGMA busy_timeout=2000')}
// sign in
t('staff pages need sign-in',(await call('/api/staff/day')).s===401&&(await fetch(B+'/api/staff/appointments.xlsx')).status===401);t('wrong password refused',(await call('/api/login',{password:'x'},from('9.9.9.9'))).s===401);
t('forged session refused',(await fetch(B+'/api/staff/day',{headers:{cookie:'s=9999999999999.abc'}})).status===401);const me=(await call('/api/login',{password:'test-password-1'},from('9.9.9.8'))).c.split(';')[0];
const H={0:['17:00','21:00'],1:['17:00','21:00'],2:['17:00','21:00'],3:['17:00','21:00'],6:['09:00','15:00']},set=async x=>{ck=me;const r=await call('/api/staff/settings',{hours:H,limit:3,lead:60,horizon:30,...x});ck='';return r.s};
// daily limit
t('daily limit saved',await set({})===200&&await set({limit:0})===400);let d=(await call('/api/days')).j.days;const D=d[2].date,E=d[3].date,F=d[4].date;t('open days listed',d.length>10&&d.every(x=>x.full===false));
const r=await Promise.all(Array.from({length:10},(_,i)=>book({date:D,phone:'0171234560'+i})));t('ten people at once, limit of three holds',r.filter(x=>x.s===200).length===3&&r.filter(x=>x.s===409&&/full/.test(x.j.error)).length===7);
t('full day is marked',(await call('/api/days')).j.days.find(x=>x.date===D).full);const a=r.find(x=>x.s===200).j,own='/api'+a.link;
ck=me;let day=(await call('/api/staff/day?date='+D)).j;t('staff see the count',day.booked===3&&day.limit===3&&day.open===0);t('staff can go over the limit',(await call('/api/staff/book',{date:D,name:'=1+1 <b>&',phone:'01512345678',age:'৭',type:'report',lang:'bn'})).s===200);ck='';
await set({limit:5});t('higher limit opens the day again',!(await call('/api/days')).j.days.find(x=>x.date===D).full);
// form checks
t('age and type required',(await book({date:E,age:'200'})).s===400&&(await book({date:E,type:'x'})).s===400);t('bad phone refused',(await book({date:E,phone:'12345'})).s===400);t('past day, closed weekday and missing day refused',(await book({date:'2020-01-04'})).s===409&&(await book({date:[...Array(7)].map((_,i)=>new Date(Date.now()+(i+1)*864e5).toISOString().slice(0,10)).find(x=>new Date(x).getUTCDay()===5)})).s===409&&(await book({})).s===409);
t('Bangla digits accepted',(await book({date:E,phone:'০১৮১২৩৪৫৬৭৮',lang:'bn',age:'৪৫'})).s===200);
// confirm, with SMS from the chamber's own phone
ck=me;const row=(await call('/api/staff/list?q='+a.code)).j.rows[0];t('request waits for the chamber',(await call(own)).j.status==='pending'&&row.status==='pending'&&/5 PM to 9 PM|9 AM to 3 PM/.test(row.when.en));
const cf=await call('/api/staff/confirm',{ids:[row.id]}),cg=await call('/api/staff/confirm',{ids:[row.id]});t('staff confirm once only',cf.j.done===1&&cg.j.done===0);await wait(600);t('patient page shows it is confirmed',(await call(own)).j.status==='booked');t('nothing is sent without an SMS account',!got.some(x=>x.url==='/sms'));
await call('/api/staff/message',{ids:[row.id],channel:'sms',text:'Hello',lang:'en',opened:true});t('own-phone SMS logged as opened, hidden from patient',(await call('/api/staff/list?q='+a.code)).j.rows[0].notices.some(x=>x.status==='opened')&&!(await call(own)).j.notices.some(x=>x.status==='opened'));
t('list finds by phone, type and status',(await call('/api/staff/list?q=%2B88'+row.phone+'&type=new&status=booked')).j.total===1&&(await call('/api/staff/list?type=old')).j.total===0);const su=(await call('/api/staff/summary')).j;t('summary counts',su.week.length===7&&su.limit===5);
const xr=await fetch(B+'/api/staff/appointments.xlsx?lang=en',{headers:{cookie:ck}}),xb=Buffer.from(await xr.arrayBuffer());fs.writeFileSync(process.env.XLSX||path.join(dir,'a.xlsx'),xb);t('Excel file made',xr.status===200&&xb.readUInt32LE(0)===0x04034b50);
// connecting the SMS account later
t('SMS key needed to connect',(await call('/api/staff/sms',{})).s===400);const k=await call('/api/staff/sms',{key:'secret-key'});t('SMS account connected, key not shown',k.j.on===true&&!JSON.stringify((await call('/api/staff/sms')).j).includes('secret'));ck='';
if(!CF){const b2=(await book({date:F,phone:'01612345678'})).j;ck=me;await call('/api/staff/confirm',{ids:[(await call('/api/staff/list?q='+b2.code)).j.rows[0].id]});ck='';await wait(500);
t('one confirmation SMS sent',got.filter(x=>x.url==='/sms').length===1&&got.find(x=>x.url==='/sms').msg.includes('appointment confirmed')&&got.find(x=>x.url==='/sms').api_key==='secret-key');const o2='/api'+b2.link;t('reminder SMS and call planned',(await call(o2)).j.notices.filter(x=>x.status==='waiting'&&x.kind==='reminder').length===3);
db.exec("UPDATE notices SET due=0 WHERE status='waiting'");await wait(700);const v=got.filter(x=>x.url.endsWith('/Calls.json')&&x.To==='+8801612345678');t('reminder SMS and call go out once',v.length===1&&v[0].Twiml.includes('<Say')&&got.filter(x=>x.msg?.includes('reminder')&&x.to==='8801612345678').length===1);
failNext=9;const b3=(await book({date:F,phone:'01912345678'})).j;ck=me;await call('/api/staff/confirm',{ids:[(await call('/api/staff/list?q='+b3.code)).j.rows[0].id]});for(let i=0;i<3;i++){await wait(400);db.exec("UPDATE notices SET due=0 WHERE status='waiting' AND channel='sms' AND kind='booked'")}await wait(400);failNext=0;t('failed SMS shown to staff after 3 tries',(await call('/api/staff/summary')).j.failed.some(x=>/balance/.test(x.error)));ck=''}
ck=me;t('SMS account disconnected',(await call('/api/staff/sms',{off:1})).j.on===false);ck='';
// patient's own page
let m=await call(own+'/move',{date:E});t('patient changes the day',m.s===200&&m.j.date===E);t('same day refused',(await call(own+'/move',{date:E})).s===400);m=await call(own+'/cancel',{});t('patient cancels once',m.j.status==='cancelled'&&(await call(own+'/cancel',{})).s===409);
// closing a day
ck=me;await call('/api/staff/close',{date:E,cancelAll:1});day=(await call('/api/staff/day?date='+E)).j;t('closing a day cancels its bookings',day.closed&&!day.open&&!day.booked);ck='';t('closed day is not offered',!(await call('/api/days')).j.days.some(x=>x.date===E)&&(await book({date:E})).s===409);ck=me;
t('bad hours refused',(await call('/api/staff/settings',{hours:{1:['17:00','09:00']},limit:20,lead:60,horizon:30})).s===400);
// gallery
let g=(await call('/api/gallery')).j;const N=g.photos.length;t('starting gallery',g.videos.length===5&&g.videos[0].ref==='JG_JHum3oQY'&&N===(CF?3:5)&&g.portrait===g.photos[2].ref);const pr=await fetch(B+'/media/'+g.portrait),pb=Buffer.from(await pr.arrayBuffer());t('photo served',pr.headers.get('content-type')==='image/jpeg'&&pb.equals(fs.readFileSync(path.join(__dirname,'starter-photos/3-portrait.jpg'))));
const jpg=Buffer.concat([Buffer.from([255,216,255,224]),Buffer.alloc(500)]),up=(b,k=ck)=>fetch(B+'/api/staff/photo?en=Talk',{method:'POST',headers:{'content-type':'image/jpeg',cookie:k},body:b});
t('photo upload needs sign-in',(await up(jpg,'')).status===401);t('non-photo refused',(await up(Buffer.from('<html>'))).status===400);t('oversized photo refused',await up(Buffer.alloc(4e6,255)).then(r=>r.status===413,()=>true));
g=await (await up(jpg)).json();const mine=g.photos.at(-1),ref=mine.ref;t('photo added and served',(await (await fetch(B+'/media/'+ref)).arrayBuffer()).byteLength===504);t('path tricks refused',(await fetch(B+'/media/..%2ft.db')).status===404);
t('main photo set',(await call('/api/staff/gallery',{do:'portrait',id:mine.id})).j.portrait===ref);t('video added by link',(await call('/api/staff/gallery',{do:'video',url:'https://youtu.be/abcdefghijk?t=3',en:'x'})).j.videos.length===6);t('other links refused',(await call('/api/staff/gallery',{do:'video',url:'https://evil.example/watch?v=abcdefghijk',en:'x'})).s===400);
g=(await call('/api/staff/gallery',{do:'remove',id:mine.id})).j;t('photo removed with its file',g.photos.length===N&&!g.portrait&&(await fetch(B+'/media/'+ref)).status===404);ck='';
// the public page on another address
const P=CF?process.env.PUBLIC:SITE,o=new URL(P).origin,pf=await fetch(B+'/api/book',{method:'OPTIONS',headers:{origin:o,'access-control-request-method':'POST'}});t('public page may book',pf.status===204&&pf.headers.get('access-control-allow-origin')===o);
t('other sites may not, and staff pages are never shared',!(await call('/api/days',null,{origin:'https://evil.example'})).h.get('access-control-allow-origin')&&!(await call('/api/staff/day',null,{origin:o})).h.get('access-control-allow-origin'));t('front address leads to the public page',(await fetch(B+'/',{redirect:'manual'})).headers.get('location')===P+'/');
if(!CF){let c=0;for(let i=0;i<10;i++)if((await call('/api/book',{},from('8.8.8.8'))).s===429)c++;t('repeat attempts blocked',c===2)}
console.log(n+' checks passed')}catch(e){console.error('FAILED:',e.message,e.stack.split('\n')[1]);process.exitCode=1}finally{p?.kill();mock.close();mock.closeAllConnections()}});
