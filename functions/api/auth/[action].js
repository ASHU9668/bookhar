import {adminEmail, maintenance, suspended, activityStatement, loginStatement} from '../../lib/control.js';
import {createHash,createHmac,randomBytes,randomInt,scrypt,timingSafeEqual} from 'node:crypto';
import {Buffer} from 'node:buffer';
const TTL=600,COOLDOWN=60,MAX_TRIES=5,MAX_SENDS=4,SESSION_TTL=604800,COOKIE='bookkhar_session',HASH_SCHEME='scrypt-32768-8-3';
const now=()=>Math.floor(Date.now()/1000);
const rand=n=>randomBytes(n).toString('hex');
const tokenHash=s=>createHash('sha256').update(s).digest('hex');
const keyed=(env,s)=>createHmac('sha256',env.OTP_SECRET).update(s).digest('hex');
const otpDigest=(env,id,email,purpose,code)=>keyed(env,'otp|'+id+'|'+email+'|'+purpose+'|'+code);
const otp=()=>String(randomInt(0,1000000)).padStart(6,'0');
const normEmail=v=>typeof v==='string'?v.trim().toLowerCase():'';
const emailOK=e=>e.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const passwordOK=p=>typeof p==='string'&&p.length>=10&&p.length<=128&&Buffer.byteLength(p,'utf8')<=512;
const challengeOK=x=>typeof x==='string'&&/^[a-f0-9]{48}$/.test(x);
const codeOK=x=>typeof x==='string'&&/^[0-9]{6}$/.test(x);
const safeEq=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const publicUser=u=>({id:u.id,name:u.name,email:u.email});
const ready=env=>Boolean(env.DB&&typeof env.OTP_SECRET==='string'&&env.OTP_SECRET.length>=32);
const mailReady=env=>ready(env)&&typeof env.BREVO_API_KEY==='string'&&env.BREVO_API_KEY.length>0&&emailOK(normEmail(env.BREVO_SENDER_EMAIL));
const q=(db,sql,...args)=>args.length?db.prepare(sql).bind(...args):db.prepare(sql);
const changes=r=>Number(r?.meta?.changes||0);
function json(status,body,cookie){
  const h={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
  if(cookie)h['Set-Cookie']=cookie;
  return new Response(JSON.stringify(body),{status,headers:h});
}
const error=(status,msg)=>json(status,{error:msg});
function cookie(token,age,request){let secure=new URL(request.url).protocol==='https:'?'; Secure':'';return COOKIE+'='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+age+secure}
function sessionToken(request){let value=(request.headers.get('Cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(COOKIE+'='));if(!value)return '';let token=value.slice(COOKIE.length+1);return /^[a-f0-9]{64}$/.test(token)?token:''}
async function hashPassword(password,salt){return await new Promise((resolve,reject)=>{scrypt(password,Buffer.from(salt,'hex'),32,{N:32768,r:8,p:3,maxmem:64*1024*1024},(err,buf)=>err?reject(err):resolve(buf.toString('hex')))})}
async function newPassword(password){const salt=rand(16);return {salt,hash:await hashPassword(password,salt)}}
async function readBody(request){if(!(request.headers.get('Content-Type')||'').toLowerCase().startsWith('application/json'))throw Error('invalid');let declared=Number(request.headers.get('Content-Length')||0);if(declared>16384)throw Error('large');let stream=request.body;if(!stream)throw Error('empty');let reader=stream.getReader(),chunks=[],size=0;try{while(true){let {done,value}=await reader.read();if(done)break;size+=value.length;if(size>16384){await reader.cancel();throw Error('large')}chunks.push(value)}}finally{reader.releaseLock()}let b=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!b||typeof b!=='object'||Array.isArray(b))throw Error('invalid');return b}
async function rate(env,label,max,windowSec){const k=keyed(env,'rate|'+label),t=now();let r=await q(env.DB,`INSERT INTO rate_limits(key,count,ends_at) VALUES(?,1,?)
  ON CONFLICT(key) DO UPDATE SET count=CASE WHEN ends_at<=? THEN 1 ELSE count+1 END, ends_at=CASE WHEN ends_at<=? THEN excluded.ends_at ELSE ends_at END RETURNING count`,k,t+windowSec,t,t).first();return Number(r.count)<=max}
async function clean(env){const t=now();await env.DB.batch([q(env.DB,'DELETE FROM otp_challenges WHERE expires_at<=?',t),q(env.DB,'DELETE FROM sessions WHERE expires_at<=?',t),q(env.DB,'DELETE FROM rate_limits WHERE ends_at<=?',t)])}
async function currentUser(env,request){const token=sessionToken(request);if(!token)return null;return await q(env.DB,`SELECT u.* FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.token_hash=? AND s.expires_at>? AND s.session_version=u.session_version AND NOT EXISTS (SELECT 1 FROM account_controls c WHERE c.user_id=u.id AND c.suspended=1)`,tokenHash(token),now()).first()}
async function sendMail(env,email,code,purpose){
  const signup=purpose==='signup',action=signup?'create your Bookkhar account':'reset your Bookkhar password';
  const html='<!doctype html><html><body style="margin:0;background:#fffbf3;color:#342d53;font:16px Arial,sans-serif;padding:24px"><div style="margin:0 auto;max-width:520px;padding:32px;background:#fff;border:1px solid #e3dedb;border-radius:16px"><h1 style="font:32px Georgia,serif;font-weight:400;color:#342d53">bookkhar</h1><h2 style="font:24px Georgia,serif">Your verification code</h2><p>Enter this code to '+action+'.</p><div style="background:#eee9fa;padding:24px;text-align:center;border-radius:12px;font-size:36px;font-weight:bold;letter-spacing:9px">'+code+'</div><p>This one-time code expires in 10 minutes.</p><p style="color:#716984">Never share this code. If you did not request it, you can ignore this email.</p></div></body></html>';
  const res=await fetch('https://api.brevo.com/v3/smtp/email',{method:'POST',headers:{'api-key':env.BREVO_API_KEY,'accept':'application/json','content-type':'application/json'},body:JSON.stringify({sender:{email:normEmail(env.BREVO_SENDER_EMAIL),name:env.BREVO_SENDER_NAME||'Bookkhar'},to:[{email}],subject:signup?'Your Bookkhar verification code':'Your Bookkhar password reset code',htmlContent:html}),signal:AbortSignal.timeout(12000)});
  if(!res.ok){console.error('Bookkhar email provider response:',res.status);throw Error('Email provider rejected message')}
  // Drain response without logging any addresses, codes or provider credentials.
  await res.arrayBuffer();
}
async function deliver(context,record,code,hash){
  try{await sendMail(context.env,record.email,code,record.purpose);return true}
  catch{await q(context.env.DB,'DELETE FROM otp_challenges WHERE id=? AND code_hash=?',record.id,hash).run();return false}
}
async function issue(context,email,purpose,name=null,password=null){
  const env=context.env,db=env.DB;
  if(!mailReady(env))return error(503,'Email verification is not configured. Connect Brevo in Cloudflare first.');
  if(!(await rate(env,'mail|'+purpose+'|'+email,5,600)))return error(429,'Too many code requests. Try again in a few minutes.');
  const t=now(),existing=await q(db,'SELECT * FROM otp_challenges WHERE email=? AND purpose=?',email,purpose).first();
  const user=await q(db,'SELECT id FROM users WHERE email=?',email).first();
  if(purpose==='signup'&&user)return error(409,'An account already exists. Log in or reset your password.');
  if(existing&&existing.expires_at>t&&existing.sent_at+COOLDOWN>t)return error(429,'Please wait before requesting another code.');
  if(existing&&existing.expires_at>t&&existing.send_count>=MAX_SENDS)return error(429,'Resend limit reached. Wait until the code expires.');
  let h=purpose==='signup'?await newPassword(password):{salt:null,hash:null},id=rand(24),code=otp(),hash=otpDigest(env,id,email,purpose,code),send=purpose==='signup'||Boolean(user);
  let r=await q(db,`INSERT INTO otp_challenges(id,email,purpose,code_hash,expires_at,sent_at,attempts,send_count,deliver,name,password_salt,password_hash,consumed_by)
    VALUES(?,?,?,?,?,?,0,1,?,?,?,?,NULL)
    ON CONFLICT(email,purpose) DO UPDATE SET id=excluded.id,code_hash=excluded.code_hash,expires_at=excluded.expires_at,sent_at=excluded.sent_at,attempts=CASE WHEN otp_challenges.expires_at<=? THEN 0 ELSE otp_challenges.attempts END,send_count=CASE WHEN otp_challenges.expires_at<=? THEN 1 ELSE otp_challenges.send_count+1 END,deliver=excluded.deliver,name=excluded.name,password_salt=excluded.password_salt,password_hash=excluded.password_hash,consumed_by=NULL
    WHERE otp_challenges.expires_at<=? OR (otp_challenges.sent_at+?<=? AND otp_challenges.send_count<? AND otp_challenges.consumed_by IS NULL)`,id,email,purpose,hash,t+TTL,t,send?1:0,name,h.salt,h.hash,t,t,t,COOLDOWN,t,MAX_SENDS).run();
  if(changes(r)!==1)return error(429,'Please wait before requesting another code.');
  const record={id,email,purpose};
  if(send){
    if(purpose==='signup'){if(!await deliver(context,record,code,hash))return error(503,'Could not send verification email. Please try again later.')}
    else context.waitUntil(deliver(context,record,code,hash));
  }
  return json(202,{challengeId:id,expiresIn:TTL,resendAfter:COOLDOWN});
}
async function resend(context,id){
  const env=context.env,db=env.DB,t=now();if(!mailReady(env))return error(503,'Email verification is not configured.');
  if(!challengeOK(id))return error(400,'Invalid verification request.');
  let r=await q(db,'SELECT * FROM otp_challenges WHERE id=? AND expires_at>? AND consumed_by IS NULL',id,t).first();
  if(!r||r.attempts>=MAX_TRIES)return error(400,'This code has expired or is locked. Start again for a new code.');
  if(r.sent_at+COOLDOWN>t)return error(429,'Please wait before resending.');
  if(r.send_count>=MAX_SENDS)return error(429,'Resend limit reached. Wait until your code expires.');
  if(!(await rate(env,'mail|'+r.purpose+'|'+r.email,5,600)))return error(429,'Too many code requests. Try again later.');
  let code=otp(),hash=otpDigest(env,id,r.email,r.purpose,code);while(safeEq(hash,r.code_hash)){code=otp();hash=otpDigest(env,id,r.email,r.purpose,code)}
  let out=await q(db,`UPDATE otp_challenges SET code_hash=?,expires_at=?,sent_at=?,send_count=send_count+1 WHERE id=? AND code_hash=? AND expires_at>? AND sent_at+?<=? AND send_count<? AND attempts<? AND consumed_by IS NULL`,hash,t+TTL,t,id,r.code_hash,t,COOLDOWN,t,MAX_SENDS,MAX_TRIES).run();
  if(changes(out)!==1)return error(429,'Please wait before resending.');
  if(r.deliver){
    if(r.purpose==='signup'){if(!await deliver(context,r,code,hash))return error(503,'Could not resend the code. Please start again.')}
    else context.waitUntil(deliver(context,r,code,hash))
  }
  return json(202,{challengeId:id,expiresIn:TTL,resendAfter:COOLDOWN});
}
async function validOtp(env,id,code,purpose){
 const db=env.DB,t=now();if(!challengeOK(id)||!codeOK(code))return null;
 let r=await q(db,'SELECT * FROM otp_challenges WHERE id=? AND purpose=? AND expires_at>? AND attempts<? AND consumed_by IS NULL',id,purpose,t,MAX_TRIES).first();if(!r)return null;
 let expected=otpDigest(env,id,r.email,purpose,code);
 if(!r.deliver||!safeEq(expected,r.code_hash)){await q(db,`UPDATE otp_challenges SET attempts=attempts+1 WHERE id=? AND code_hash=? AND expires_at>? AND attempts<? AND consumed_by IS NULL`,id,r.code_hash,t,MAX_TRIES).run();return null}
 return r;
}
const invalidOtp=()=>error(400,'The code is invalid or expired. Check your inbox or request a new code.');
function consume(db,r,nonce){return q(db,`UPDATE otp_challenges SET consumed_by=? WHERE id=? AND purpose=? AND code_hash=? AND expires_at>? AND attempts<? AND deliver=1 AND consumed_by IS NULL`,nonce,r.id,r.purpose,r.code_hash,now(),MAX_TRIES)}
async function verifySignup(context,id,code){
 const env=context.env,db=env.DB;if(!mailReady(env))return error(503,'Email verification is not configured.');
 let r=await validOtp(env,id,code,'signup');if(!r)return invalidOtp();
 const nonce=rand(24),uid=rand(16),session=rand(32),t=now();
 const b=await db.batch([
   consume(db,r,nonce),
   q(db,`INSERT OR IGNORE INTO users(id,email,name,password_salt,password_hash,hash_scheme,session_version,created_at,email_verified_at)
      SELECT ?,email,name,password_salt,password_hash,?,0,?,? FROM otp_challenges WHERE id=? AND consumed_by=?`,uid,HASH_SCHEME,t,t,id,nonce),
   q(db,`INSERT INTO sessions(token_hash,user_id,session_version,expires_at) SELECT ?,id,session_version,? FROM users WHERE id=?`,tokenHash(session),t+SESSION_TTL,uid),
   loginStatement(db,uid,t),activityStatement(db,uid,t),
   q(db,'DELETE FROM otp_challenges WHERE id=? AND consumed_by=?',id,nonce)
 ]);
 if(changes(b[0])!==1)return invalidOtp();
 if(changes(b[1])!==1)return error(409,'An account already exists. Log in instead.');
 return json(201,{user:{id:uid,name:r.name,email:r.email}},cookie(session,SESSION_TTL,context.request));
}
async function resetPassword(context,id,code,password){
 const env=context.env,db=env.DB;if(!mailReady(env))return error(503,'Email verification is not configured.');
 if(!passwordOK(password))return error(400,'Choose a new password between 10 and 128 characters.');
 let r=await validOtp(env,id,code,'reset');if(!r)return invalidOtp();let h=await newPassword(password),nonce=rand(24),t=now();
 // Consume the verified code and change the password atomically in one D1 batch.
 const b=await db.batch([
   consume(db,r,nonce),
   q(db,`UPDATE users SET password_salt=?,password_hash=?,hash_scheme=?,session_version=session_version+1,email_verified_at=? WHERE email=(SELECT email FROM otp_challenges WHERE id=? AND consumed_by=?)`,h.salt,h.hash,HASH_SCHEME,t,id,nonce),
   q(db,`DELETE FROM sessions WHERE user_id IN (SELECT u.id FROM users u JOIN otp_challenges c ON c.email=u.email WHERE c.id=? AND c.consumed_by=?)`,id,nonce),
   q(db,'DELETE FROM otp_challenges WHERE id=? AND consumed_by=?',id,nonce)
 ]);
 if(changes(b[0])!==1||changes(b[1])!==1)return invalidOtp();
 return json(200,{ok:true},cookie('',0,context.request));
}
async function login(context,email,password){
 const db=context.env.DB;if(!emailOK(email)||!passwordOK(password))return error(400,'Enter your email address and password.');
 const user=await q(db,'SELECT * FROM users WHERE email=?',email).first();
 const calculated=await hashPassword(password,user?.password_salt||'00'.repeat(16));
 if(!user||user.hash_scheme!==HASH_SCHEME||!safeEq(calculated,user.password_hash))return error(401,'Email or password is incorrect.');
 if(await suspended(context.env,user.id))return error(403,'This account is suspended. Contact support.');
 if(await maintenance(context.env)&&!adminEmail(context.env,user.email))return error(503,'Bookkhar is temporarily undergoing maintenance.');
 const session=rand(32),t=now(),old=sessionToken(context.request);
 // The hash/version check prevents a login racing a password reset from establishing a valid session.
 const statements=[q(db,`INSERT INTO sessions(token_hash,user_id,session_version,expires_at) SELECT ?,id,session_version,? FROM users WHERE id=? AND password_hash=? AND session_version=? AND NOT EXISTS (SELECT 1 FROM account_controls WHERE user_id=users.id AND suspended=1)`,tokenHash(session),t+SESSION_TTL,user.id,user.password_hash,user.session_version)];
 statements.push(loginStatement(db,user.id,t),activityStatement(db,user.id,t));
 if(old)statements.push(q(db,'DELETE FROM sessions WHERE token_hash=?',tokenHash(old)));
 const result=await db.batch(statements);if(changes(result[0])!==1)return error(401,'Password changed. Please log in again.');
 return json(200,{user:publicUser(user)},cookie(session,SESSION_TTL,context.request));
}
export async function onRequest(context){
 const {request,env}=context,action=String(context.params.action||'');
 if(request.method==='GET'&&action==='status'){
   let setup=ready(env),emailOtpEnabled=mailReady(env),user=null,maintenanceMode=false;
   if(setup){try{await q(env.DB,'SELECT id FROM users LIMIT 1').first();user=await currentUser(env,request);maintenanceMode=await maintenance(env);if(maintenanceMode&&user&&!adminEmail(env,user.email))user=null;if(user)await activityStatement(env.DB,user.id).run()}catch{return error(503,'Account service unavailable. Check database migration.')}}
   return json(200,{mode:'server',emailOtpEnabled:setup&&emailOtpEnabled,user:user?publicUser(user):null,...(maintenanceMode?{maintenance:true}:{} )});
 }
 if(request.method!=='POST')return error(405,'Method not allowed.');
 if(request.headers.get('Origin')!==new URL(request.url).origin)return error(403,'This request did not originate from Bookkhar.');
 if(!ready(env))return error(503,'Bookkhar backend is not configured. Set the D1 binding and OTP secret.');
 let body;try{body=await readBody(request)}catch{return error(400,'Invalid request.')}
 const email=normEmail(body.email),ip=request.headers.get('CF-Connecting-IP')||'local';
 try{
   if(!(await rate(env,'ip|'+action+'|'+ip,action==='logout'?40:15,300)))return error(429,'Too many attempts. Try again in a few minutes.');
   if(['login','forgot','signup'].includes(action)&&emailOK(email)&&!(await rate(env,'email|'+action+'|'+email,8,300)))return error(429,'Too many attempts. Try again in a few minutes.');
   if(randomInt(0,50)===0)context.waitUntil(clean(env).catch(()=>{}));
   if(['signup','verify-signup'].includes(action)&&await maintenance(env))return error(503,'Bookkhar is temporarily undergoing maintenance.');
   if(action==='signup'){if(typeof body.name!=='string'||!body.name.trim()||body.name.trim().length>80||!emailOK(email)||!passwordOK(body.password))return error(400,'Enter your name, a valid email and a password of 10–128 characters.');return await issue(context,email,'signup',body.name.trim(),body.password)}
   if(action==='verify-signup')return await verifySignup(context,body.challengeId,body.otp);
   if(action==='forgot'){if(!emailOK(email))return error(400,'Enter a valid email address.');return await issue(context,email,'reset')}
   if(action==='resend')return await resend(context,body.challengeId);
   if(action==='reset')return await resetPassword(context,body.challengeId,body.otp,body.password);
   if(action==='login')return await login(context,email,body.password);
   if(action==='logout'){let t=sessionToken(request);if(t)await q(env.DB,'DELETE FROM sessions WHERE token_hash=?',tokenHash(t)).run();return json(200,{ok:true},cookie('',0,request))}
   if(action==='recover')return error(410,'Server accounts use email OTP. Request a password reset from Bookkhar.');
   return error(404,'Not found.');
 }catch(err){console.error('Bookkhar account request failed:',err?.name||'Error');return error(500,'The account service could not complete this request. Check database setup or try again later.')}
}
