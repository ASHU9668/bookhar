import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {onRequest} from '../functions/api/contact.js';
const form={name:'Test reader',email:'reader@example.test',topic:'feedback',message:'I have a suggestion for Bookkhar.'};
test('Contact form validates, rate limits and sends only to the support inbox',async()=>{
 const sql=new DatabaseSync(':memory:');
 sql.exec('CREATE TABLE rate_limits (key TEXT PRIMARY KEY,count INTEGER NOT NULL DEFAULT 0,ends_at INTEGER NOT NULL)');
 const DB={prepare(query){return {bind(...args){return {async first(){return sql.prepare(query).get(...args)}}}}}};
 const env={DB,OTP_SECRET:'test-secret-at-least-32-characters-long',BREVO_API_KEY:'test-key',BREVO_SENDER_EMAIL:'sender@example.test'};
 const sent=[],orig=globalThis.fetch;
 let providerOK=true;
 globalThis.fetch=async(url,options)=>{assert.equal(url,'https://api.brevo.com/v3/smtp/email');assert.equal(options.headers['api-key'],'test-key');sent.push(JSON.parse(options.body));return new Response('{}',{status:providerOK?201:401})};
 const call=(data=form,ip='203.0.113.1',origin='https://bookkhar.com',settings=env)=>onRequest({env:settings,request:new Request('https://bookkhar.com/api/contact',{method:'POST',headers:{'Content-Type':'application/json','Origin':origin,'CF-Connecting-IP':ip},body:JSON.stringify(data)})});
 try{
  assert.equal((await call()).status,200);
  assert.equal(sent.length,1);assert.deepEqual(sent[0].to,[{email:'hello@bookkhar.com'}]);assert.deepEqual(sent[0].replyTo,{email:form.email});assert.equal(sent[0].sender.email,env.BREVO_SENDER_EMAIL);assert.ok(sent[0].textContent.includes(form.message));
  assert.equal((await call({...form,email:'bad\r\n@example.test'})).status,400);
  assert.equal((await call({...form,topic:'__proto__'})).status,400);
  assert.equal((await call({...form,website:'spam'})).status,200);assert.equal(sent.length,1);
  assert.equal((await call(form,'203.0.113.1','https://other.example')).status,403);
  assert.equal((await call({...form,message:'a'.repeat(9000)})).status,400);
  assert.equal((await call({...form,to:'attacker@example.test'})).status,200);assert.deepEqual(sent[1].to,[{email:'hello@bookkhar.com'}]);
  assert.equal((await call()).status,200);assert.equal((await call()).status,429);assert.equal(sent.length,3);
  providerOK=false;assert.equal((await call({...form,email:'second@example.test'},'203.0.113.2')).status,503);
  assert.equal((await call(form,'203.0.113.3','https://bookkhar.com',{})).status,503);
 }finally{globalThis.fetch=orig;sql.close()}
});

import {readFileSync} from 'node:fs';
test('Contact page is linked, indexable and routed to the server function',()=>{
 const read=p=>readFileSync(new URL('../dist/'+p,import.meta.url),'utf8');
 assert.match(read('contact.html'),/<link rel="canonical" href="https:\/\/bookkhar\.com\/contact">/);
 assert.match(read('contact.html'),/method="post" action="\/api\/contact"/);
 assert.match(read('index.html'),/href="\/contact"/);
 assert.match(read('journal-prompts.html'),/href="\/contact"/);
 assert.match(read('sitemap.xml'),/<loc>https:\/\/bookkhar\.com\/contact<\/loc>/);
 assert.ok(JSON.parse(read('_routes.json')).include.includes('/api/contact'));
});
