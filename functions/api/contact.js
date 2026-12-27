import {createHmac} from 'node:crypto';
import {body,json,now,q} from '../lib/control.js';
const RECIPIENT='hello@bookkhar.com';
const TOPICS={support:'Account or technical support',feedback:'Feedback and suggestions',partnership:'Partnerships',general:'General enquiry'};
const emailOK=e=>typeof e==='string'&&e.length<=254&&/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(e)&&!/[\x00-\x1f\x7f]/.test(e);
const clean=v=>typeof v==='string'?v.trim():'';
const error=(status,message)=>json(status,{error:message});
async function limit(env,label,max,seconds){
 const t=now(),key=createHmac('sha256',env.OTP_SECRET).update('contact|'+label).digest('hex');
 const result=await q(env.DB,`INSERT INTO rate_limits(key,count,ends_at) VALUES(?,1,?)
  ON CONFLICT(key) DO UPDATE SET count=CASE WHEN ends_at<=? THEN 1 ELSE count+1 END,
  ends_at=CASE WHEN ends_at<=? THEN excluded.ends_at ELSE ends_at END RETURNING count`,key,t+seconds,t,t).first();
 return result&&Number(result.count)<=max;
}
export async function onRequest({request,env}){
 if(request.method!=='POST')return error(405,'Method not allowed.');
 if(request.headers.get('Origin')!==new URL(request.url).origin)return error(403,'Invalid request origin.');
 let data;try{data=await body(request)}catch{return error(400,'Invalid form submission.')}
 const name=clean(data.name),email=clean(data.email),topic=clean(data.topic),message=clean(data.message);
 if(clean(data.website))return json(200,{ok:true}); // Honeypot for simple bots; never sends mail.
 if(!name||name.length>80||/[\x00-\x1f\x7f]/.test(name)||!emailOK(email)||!Object.hasOwn(TOPICS,topic)||message.length<10||message.length>2000||/\x00/.test(message))return error(400,'Enter a valid name, email, topic and message of 10–2000 characters.');
 const sender=clean(env.BREVO_SENDER_EMAIL);
 if(!env.DB||typeof env.OTP_SECRET!=='string'||env.OTP_SECRET.length<32||!env.BREVO_API_KEY||!emailOK(sender))return error(503,'Contact form unavailable. Please email hello@bookkhar.com directly.');
 try{
  // Fixed limits protect the existing OTP service from contact-form quota abuse.
  const ip=request.headers.get('CF-Connecting-IP')||'unknown';
  if(!await limit(env,'ip|'+ip,3,3600)||!await limit(env,'email|'+email.toLowerCase(),3,3600)||!await limit(env,'global',25,86400))return error(429,'Too many messages. Please try again later or email hello@bookkhar.com directly.');
  const response=await fetch('https://api.brevo.com/v3/smtp/email',{
   method:'POST',headers:{'api-key':env.BREVO_API_KEY,accept:'application/json','content-type':'application/json'},
   body:JSON.stringify({sender:{email:sender,name:env.BREVO_SENDER_NAME||'Bookkhar'},to:[{email:RECIPIENT}],replyTo:{email},subject:'Bookkhar website enquiry: '+TOPICS[topic],textContent:'Name: '+name+'\nEmail: '+email+'\nTopic: '+TOPICS[topic]+'\n\nMessage:\n'+message}),
   signal:AbortSignal.timeout(12000)
  });
  if(!response.ok){console.error('Bookkhar contact provider response:',response.status);return error(503,'Message could not be sent. Please email hello@bookkhar.com directly.')}
  await response.arrayBuffer();
  return json(200,{ok:true});
 }catch(err){console.error('Bookkhar contact failed:',err?.name||'Error');return error(503,'Message could not be sent. Please email hello@bookkhar.com directly.')}
}
