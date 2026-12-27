import {now,id,q,sessionUser,adminEmail,maintenance,json,body} from '../../lib/control.js';
export async function onRequest({request,env,params}){
 try{
 const db=env.DB;if(!db)return json(503,{error:'Not configured.'});
 if(request.method==='GET'&&params.action==='announcements'){
  const items=(await q(db,'SELECT id,title,message FROM announcements WHERE published=1 ORDER BY updated_at DESC LIMIT 10').all()).results||[];
  return json(200,{items});
 }
 if(request.method==='POST'&&params.action==='feedback'){
  if(request.headers.get('Origin')!==new URL(request.url).origin)return json(403,{error:'Forbidden.'});
  const user=await sessionUser(env,request);if(!user)return json(401,{error:'Sign in to submit feedback.'});
  if(await maintenance(env)&&!adminEmail(env,user.email))return json(503,{error:'Maintenance in progress.'});
  let data;try{data=await body(request)}catch{return json(400,{error:'Invalid request.'})}
  const msg=typeof data.message==='string'?data.message.trim():'';
  if(!msg||msg.length>2000||!['bug','idea','other'].includes(data.category))return json(400,{error:'Provide feedback up to 2000 characters.'});
  const result=await q(db,`INSERT INTO feedback(id,user_id,category,message,created_at) SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM feedback WHERE user_id=? AND created_at>=?)<5`,id(),user.id,data.category,msg,now(),user.id,now()-86400).run();
  return result.meta.changes?json(201,{ok:true}):json(429,{error:'Daily feedback limit reached.'});
 }
 return json(404,{error:'Not found.'});
 }catch{return json(500,{error:'Community service unavailable.'})}
}
