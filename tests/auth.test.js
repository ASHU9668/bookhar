import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {onRequest} from '../functions/api/auth/[action].js';
function database(){
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec(readFileSync(new URL('../schema.sql',import.meta.url),'utf8'));
 class Statement {
  constructor(sql,args=[]){this.sql=sql;this.args=args}
  bind(...args){return new Statement(this.sql,args)}
  async first(){return sqlite.prepare(this.sql).get(...this.args)??null}
  async run(){return {meta:{changes:Number(sqlite.prepare(this.sql).run(...this.args).changes)}}}
 }
 return {sqlite,prepare:sql=>new Statement(sql),async batch(statements){sqlite.exec('BEGIN');try{const r=[];for(const s of statements)r.push(await s.run());sqlite.exec('COMMIT');return r}catch(e){sqlite.exec('ROLLBACK');throw e}}};
}
test('Bookkhar Pages authentication, OTP delivery and abuse controls (mock Brevo and SQLite)',async()=>{
 const DB=database();
 const env={DB,OTP_SECRET:'dummy-test-only-secret-at-least-32-characters',BREVO_API_KEY:'dummy-test-only',BREVO_SENDER_EMAIL:'noreply@example.test'};
 const mail=[],oldFetch=globalThis.fetch;
 globalThis.fetch=async(url,opt)=>{
   assert.equal(url,'https://api.brevo.com/v3/smtp/email');assert.equal(opt.method,'POST');assert.equal(opt.headers['api-key'],env.BREVO_API_KEY);
   const msg=JSON.parse(opt.body);
   assert.equal(msg.sender.email,env.BREVO_SENDER_EMAIL);
   const code=msg.htmlContent.match(/>(\d{6})<\/div>/)?.[1];assert.ok(code);
   mail.push({email:msg.to[0].email,code});
   return new Response(JSON.stringify({messageId:'mock'}),{status:201});
 };
 async function call(action,body={},cookie='',origin='https://bookkhar.example',settings=env){
   const pending=[],get=action==='status';
   const headers={'Content-Type':'application/json','Origin':origin,'CF-Connecting-IP':'203.0.113.1'};
   if(cookie)headers.Cookie=cookie;
   const request=new Request('https://bookkhar.example/api/auth/'+action,{method:get?'GET':'POST',headers,...(get?{}:{body:JSON.stringify(body)})});
   const res=await onRequest({request,env:settings,params:{action},waitUntil:p=>pending.push(p)});
   await Promise.all(pending);
   return {status:res.status,body:await res.json(),cookie:res.headers.get('Set-Cookie')?.split(';')[0]||'',rawCookie:res.headers.get('Set-Cookie')};
 }
 const email='hello@example.test',password='Account-test-123!',newPass='New-password-987!';
 try {
   assert.deepEqual((await call('status')).body,{mode:'server',emailOtpEnabled:true,user:null});
   assert.equal((await call('status',{},'','https://bookkhar.example',{DB})).body.emailOtpEnabled,false);
   assert.equal((await call('signup',{email,name:'Tester',password},'','https://other.example')).status,403);
   const sign=await call('signup',{email,name:'Tester',password});assert.equal(sign.status,202);assert.equal(sign.cookie,'');
   assert.equal(DB.sqlite.prepare('SELECT COUNT(*) AS n FROM users').get().n,0);
   let id=sign.body.challengeId,first=mail.at(-1).code;
   const wrong=first==='000000'?'111111':'000000';
   assert.equal((await call('verify-signup',{challengeId:id,otp:wrong})).status,400);
   assert.equal((await call('resend',{challengeId:id})).status,429);
   DB.sqlite.prepare('UPDATE otp_challenges SET sent_at=sent_at-61 WHERE id=?').run(id);
   assert.equal((await call('resend',{challengeId:id})).status,202);
   assert.notEqual(mail.at(-1).code,first);
   assert.equal((await call('verify-signup',{challengeId:id,otp:first})).status,400);
   const signed=await call('verify-signup',{challengeId:id,otp:mail.at(-1).code});assert.equal(signed.status,201);assert.equal(signed.body.user.email,email);
   assert.match(signed.rawCookie,/HttpOnly/);assert.match(signed.rawCookie,/Secure/);
   assert.equal((await call('status',{},signed.cookie)).body.user.email,email);
   assert.equal((await call('verify-signup',{challengeId:id,otp:mail.at(-1).code})).status,400);
   assert.equal((await call('login',{email,password})).status,200);
   const count=mail.length,unknown=await call('forgot',{email:'unknown@example.test'});assert.equal(unknown.status,202);assert.equal(mail.length,count);
   const reset=await call('forgot',{email});assert.equal(reset.status,202);assert.equal(mail.length,count+1);
   id=reset.body.challengeId;
   assert.equal((await call('reset',{challengeId:id,otp:mail.at(-1).code,password:newPass})).status,200);
   assert.equal((await call('status',{},signed.cookie)).body.user,null);
   assert.equal((await call('login',{email,password})).status,401);
   const logged=await call('login',{email,password:newPass});assert.equal(logged.status,200);
   assert.equal((await call('logout',{},logged.cookie)).status,200);
   assert.equal((await call('status',{},logged.cookie)).body.user,null);
   const expired=await call('signup',{email:'expired@example.test',name:'Expired',password});
   DB.sqlite.prepare('UPDATE otp_challenges SET expires_at=0 WHERE id=?').run(expired.body.challengeId);
   assert.equal((await call('verify-signup',{challengeId:expired.body.challengeId,otp:mail.at(-1).code})).status,400);
   const locked=await call('signup',{email:'locked@example.test',name:'Locked',password});
   const actual=mail.at(-1).code,incorrect=actual==='111111'?'000000':'111111';
   for(let i=0;i<5;i++)assert.equal((await call('verify-signup',{challengeId:locked.body.challengeId,otp:incorrect})).status,400);
   assert.equal((await call('verify-signup',{challengeId:locked.body.challengeId,otp:actual})).status,400);
   const missing=await call('signup',{email:'no-mail@example.test',name:'No mail',password},'','https://bookkhar.example',{DB,OTP_SECRET:env.OTP_SECRET});assert.equal(missing.status,503);
 }finally{globalThis.fetch=oldFetch;DB.sqlite.close()}
});
