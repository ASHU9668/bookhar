import {now,day,id,q,adminEmail,sessionUser,json,body} from '../../lib/control.js';
const fail=(status,error)=>json(status,{error});
const validId=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
const count=async(db,sql,...args)=>Number((await q(db,sql,...args).first())?.n||0);
const all=async(db,sql,...args)=>(await q(db,sql,...args).all()).results||[];
const audit=(db,actor,action,target=null)=>q(db,'INSERT INTO admin_audit(id,actor_id,action,target_id,created_at) VALUES(?,?,?,?,?)',id(),actor.id,action,target,now());
const usersSQL=`SELECT u.id,u.name,u.email,u.created_at,u.email_verified_at, COALESCE(c.suspended,0) suspended,c.last_login,
 (SELECT COUNT(*) FROM sessions s WHERE s.user_id=u.id AND s.expires_at>? AND s.session_version=u.session_version) active_sessions
 FROM users u LEFT JOIN account_controls c ON c.user_id=u.id`;
const safeCsv=v=>{let s=String(v??'');if(/^\s*[=+\-@]|^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
export async function onRequest({request,env,params}){
 const url=new URL(request.url),path=Array.isArray(params.path)?params.path.join('/'):String(params.path||''),db=env.DB;
 if(!['GET','POST'].includes(request.method))return fail(405,'Method not allowed.');
 if(request.method==='POST'&&request.headers.get('Origin')!==url.origin)return fail(403,'Forbidden.');
 try{
 const admin=db&&await sessionUser(env,request);
 if(!admin||!adminEmail(env,admin.email))return fail(403,'Admin access required. Sign in with your approved admin account.');
 const t=now(),today=day(t);
 if(request.method==='GET'){
  if(path==='me')return json(200,{admin});
  if(path==='users'){
   const page=Math.max(1,Math.min(100000,parseInt(url.searchParams.get('page')||'1',10)||1)),search=(url.searchParams.get('search')||'').trim().slice(0,100);
   const status=url.searchParams.get('status'),conditions=[],args=[];
   if(search){conditions.push('(instr(lower(u.name),lower(?))>0 OR instr(lower(u.email),lower(?))>0)');args.push(search,search)}
   if(status==='suspended'||status==='active'){conditions.push('COALESCE(c.suspended,0)=?');args.push(status==='suspended'?1:0)}
   const where=conditions.length?' WHERE '+conditions.join(' AND '):'';
   const matching=await count(db,'SELECT COUNT(*) n FROM users u LEFT JOIN account_controls c ON c.user_id=u.id'+where,...args);
   const records=await all(db,usersSQL+where+' ORDER BY u.created_at DESC,u.id DESC LIMIT 25 OFFSET ?',t,...args,(page-1)*25);
   return json(200,{users:records.map(u=>({...u,is_admin:adminEmail(env,u.email)})),page,pages:Math.max(1,Math.ceil(matching/25)),matching});
  }
  if(path==='analytics'){
   const tracking=Number((await q(db,"SELECT value FROM app_settings WHERE key='tracking_start'").first())?.value||t);
   const [total,suspendedCount,new7,dau,wau,mau,signups,active,cohorts,weekly,monthly]=await Promise.all([
    count(db,'SELECT COUNT(*) n FROM users'),count(db,'SELECT COUNT(*) n FROM account_controls WHERE suspended=1'),
    count(db,'SELECT COUNT(*) n FROM users WHERE created_at>=?',t-7*86400),
    ...[1,7,30].map(n=>count(db,'SELECT COUNT(DISTINCT user_id) n FROM activity_days WHERE day BETWEEN ? AND ?',today-n+1,today)),
    all(db,'SELECT CAST(created_at/86400 AS INTEGER) day,COUNT(*) n FROM users WHERE created_at>=? GROUP BY day ORDER BY day',(today-89)*86400),
    all(db,'SELECT day,COUNT(*) n FROM activity_days WHERE day BETWEEN ? AND ? GROUP BY day ORDER BY day',today-89,today),
    all(db,`SELECT CAST(u.created_at/86400 AS INTEGER) day,COUNT(*) size,
     SUM(CASE WHEN EXISTS(SELECT 1 FROM activity_days a WHERE a.user_id=u.id AND a.day=CAST(u.created_at/86400 AS INTEGER)+1) THEN 1 ELSE 0 END) d1,
     SUM(CASE WHEN EXISTS(SELECT 1 FROM activity_days a WHERE a.user_id=u.id AND a.day=CAST(u.created_at/86400 AS INTEGER)+7) THEN 1 ELSE 0 END) d7,
     SUM(CASE WHEN EXISTS(SELECT 1 FROM activity_days a WHERE a.user_id=u.id AND a.day=CAST(u.created_at/86400 AS INTEGER)+30) THEN 1 ELSE 0 END) d30
     FROM users u WHERE u.created_at>=? GROUP BY day ORDER BY day DESC`,Math.max(tracking,(today-89)*86400)),
    all(db,"SELECT date(created_at,'unixepoch','weekday 0','-6 days') week,COUNT(*) n FROM users WHERE created_at>=? GROUP BY week ORDER BY week",(today-83)*86400),
    all(db,"SELECT strftime('%Y-%m',created_at,'unixepoch') month,COUNT(*) n FROM users WHERE created_at>=? GROUP BY month ORDER BY month",(today-365)*86400)
   ]);
   return json(200,{total,suspended:suspendedCount,new7,dau,wau,mau,tracking,today,signups,active,cohorts,weekly,monthly});
  }
  if(path==='export'){
   // Paginate internally so export does not silently stop at directory page size.
   const rows=[];let cursor='';
   for(;;){const batch=await all(db,usersSQL+' WHERE u.id>? ORDER BY u.id LIMIT 500',t,cursor);rows.push(...batch);if(batch.length<500)break;cursor=batch.at(-1).id;if(rows.length>=50000)return fail(413,'Export exceeds 50,000 users. Contact your database administrator.')}
   const cols=['id','name','email','created_at','email_verified_at','suspended','last_login','active_sessions'];
   const csv=[cols.join(','),...rows.map(r=>cols.map(k=>safeCsv(['created_at','email_verified_at','last_login'].includes(k)&&r[k]?new Date(r[k]*1000).toISOString():r[k])).join(','))].join('\r\n');
   await audit(db,admin,'export_users').run();
   return new Response(csv,{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="bookkhar-users.csv"','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff'}});
  }
  if(path==='announcements')return json(200,{items:await all(db,'SELECT * FROM announcements ORDER BY updated_at DESC LIMIT 100')});
  if(path==='feedback')return json(200,{items:await all(db,'SELECT f.*,u.name,u.email FROM feedback f LEFT JOIN users u ON u.id=f.user_id ORDER BY f.created_at DESC LIMIT 200')});
  if(path==='audit')return json(200,{items:await all(db,'SELECT a.*,u.email actor_email FROM admin_audit a LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.created_at DESC,a.id DESC LIMIT 200')});
  if(path==='settings')return json(200,{maintenance:(await q(db,"SELECT value FROM app_settings WHERE key='maintenance'").first())?.value==='1'});
 }else{
  let data;try{data=await body(request)}catch{return fail(400,'Invalid request.')}
  if(['suspend','restore','delete','revoke'].includes(path)){
   if(!validId(data.userId))return fail(400,'Invalid user ID.');
   const target=await q(db,'SELECT id,email FROM users WHERE id=?',data.userId).first();
   if(!target)return fail(404,'User not found.');
   if(target.id===admin.id||adminEmail(env,target.email))return fail(403,'Admin accounts are protected.');
   if(path==='delete'&&data.confirm!==target.email)return fail(400,'Type the exact email to confirm deletion.');
   const statements=[];
   if(path==='delete'){
    statements.push(q(db,'DELETE FROM otp_challenges WHERE email=?',target.email),
     q(db,'DELETE FROM sessions WHERE user_id=?',target.id),q(db,'DELETE FROM activity_days WHERE user_id=?',target.id),
     q(db,'DELETE FROM feedback WHERE user_id=?',target.id),q(db,'DELETE FROM account_controls WHERE user_id=?',target.id),
     q(db,'DELETE FROM users WHERE id=?',target.id));
   }else{
    if(path!=='revoke')statements.push(q(db,'INSERT INTO account_controls(user_id,suspended) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET suspended=excluded.suspended',target.id,path==='suspend'?1:0));
    if(path!=='restore')statements.push(q(db,'UPDATE users SET session_version=session_version+1 WHERE id=?',target.id),q(db,'DELETE FROM sessions WHERE user_id=?',target.id));
   }
   await db.batch([...statements,audit(db,admin,path,target.id)]);return json(200,{ok:true});
  }
  if(path==='announcements'){
   const title=typeof data.title==='string'?data.title.trim():'',message=typeof data.message==='string'?data.message.trim():'';
   if(!title||title.length>120||!message||message.length>2000||typeof data.published!=='boolean'||(data.id&&!validId(data.id)))return fail(400,'Provide a title and message (120/2000 characters).');
   const key=data.id||id();
   await db.batch([q(db,'INSERT INTO announcements(id,title,message,published,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,message=excluded.message,published=excluded.published,updated_at=excluded.updated_at',key,title,message,data.published?1:0,t),audit(db,admin,'save_announcement',key)]);
   return json(200,{ok:true});
  }
  if(path==='delete-announcement'){
   if(!validId(data.id))return fail(400,'Invalid ID.');
   await db.batch([q(db,'DELETE FROM announcements WHERE id=?',data.id),audit(db,admin,'delete_announcement',data.id)]);return json(200,{ok:true});
  }
  if(path==='feedback'){
   if(!validId(data.id)||!['open','closed'].includes(data.status))return fail(400,'Invalid feedback update.');
   await db.batch([q(db,'UPDATE feedback SET status=? WHERE id=?',data.status,data.id),audit(db,admin,'feedback_'+data.status,data.id)]);return json(200,{ok:true});
  }
  if(path==='settings'){
   if(typeof data.maintenance!=='boolean')return fail(400,'Invalid setting.');
   await db.batch([q(db,"UPDATE app_settings SET value=? WHERE key='maintenance'",data.maintenance?'1':'0'),audit(db,admin,data.maintenance?'maintenance_on':'maintenance_off')]);return json(200,{ok:true});
  }
 }
 return fail(404,'Not found.');
 }catch(err){console.error('Admin request failed:',err?.name||'Error');return fail(500,'Admin service error. Check D1 migration.')}
}
