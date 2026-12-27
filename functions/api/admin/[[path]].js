import {createHash, timingSafeEqual} from 'node:crypto';
import {Buffer} from 'node:buffer';

const COOKIE='bookkhar_session';
const now=()=>Math.floor(Date.now()/1000);
const hash=s=>createHash('sha256').update(s).digest('hex');
const query=(db,sql,...args)=>args.length?db.prepare(sql).bind(...args):db.prepare(sql);
function respond(status,data) {
 return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'}});
}
function sessionToken(request) {
 const item=(request.headers.get('Cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(COOKIE+'='));
 const token=item?item.slice(COOKIE.length+1):'';
 return /^[a-f0-9]{64}$/.test(token)?token:'';
}
function allowedEmail(env,email) {
 // Only a server-side allowlist grants admin rights, never a client flag or ordinary signup.
 const list=String(env.ADMIN_EMAILS||'').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);
 return list.includes(email.toLowerCase());
}
async function authorize(env,request) {
 if(!env.DB||!env.ADMIN_EMAILS)return null;
 const token=sessionToken(request);
 if(!token)return null;
 const user=await query(env.DB,`SELECT u.id,u.email,u.name,u.session_version FROM users u
 JOIN sessions s ON s.user_id=u.id WHERE s.token_hash=? AND s.expires_at>?
 AND s.session_version=u.session_version`,hash(token),now()).first();
 return user&&allowedEmail(env,user.email)?user:null;
}
async function bodyJSON(request){
 if(!(request.headers.get('Content-Type')||'').toLowerCase().startsWith('application/json'))return null;
 if(Number(request.headers.get('Content-Length')||0)>2048)return null;
 const raw=await request.text();
 if(raw.length>2048)return null;
 try{return JSON.parse(raw)}catch{return null}
}
export async function onRequest(context){
 const {request,env}=context;
 const url=new URL(request.url),path=(context.params.path||[]).join('/');
 if(request.method==='POST'&&request.headers.get('Origin')!==url.origin)return respond(403,{error:'Forbidden.'});
 if(!['GET','POST'].includes(request.method))return respond(405,{error:'Method not allowed.'});
 try {
  const admin=await authorize(env,request);
  if(!admin)return respond(403,{error:'Admin access required. Sign in with your approved admin account.'});
  if(request.method==='GET'&&path==='me')return respond(200,{admin:{name:admin.name,email:admin.email}});
  if(request.method==='GET'&&path==='users'){
   const page=Math.max(1,Math.min(100000,Number.parseInt(url.searchParams.get('page')||'1',10)||1));
   const search=(url.searchParams.get('search')||'').trim().slice(0,100);
   const limit=25,offset=(page-1)*limit,like='%'+search.replace(/[\\%_]/g,'\\$&')+'%';
   const where=search?"WHERE (u.name LIKE ? ESCAPE '\\' OR u.email LIKE ? ESCAPE '\\')":'';
   const args=search?[like,like]:[];
   const total=await query(env.DB,`SELECT COUNT(*) AS n FROM users u ${where}`,...args).first();
   const data=await query(env.DB,`SELECT u.id,u.name,u.email,u.created_at,u.email_verified_at,
   (SELECT COUNT(*) FROM sessions s WHERE s.user_id=u.id AND s.expires_at>? AND s.session_version=u.session_version) AS active_sessions
   FROM users u ${where} ORDER BY u.created_at DESC,u.id DESC LIMIT ? OFFSET ?`,now(),...args,limit,offset).all();
   const all=await query(env.DB,'SELECT COUNT(*) AS total, SUM(CASE WHEN created_at>=? THEN 1 ELSE 0 END) AS last7 FROM users',now()-604800).first();
   const sessions=await query(env.DB,'SELECT COUNT(*) AS n FROM sessions WHERE expires_at>?',now()).first();
   return respond(200,{users:data.results||[],page,pages:Math.max(1,Math.ceil(Number(total.n||0)/limit)),matching:Number(total.n||0),
    totals:{users:Number(all.total||0),last7:Number(all.last7||0),sessions:Number(sessions.n||0)}});
  }
  if(request.method==='POST'&&path==='revoke'){
   const data=await bodyJSON(request);
   if(!data||typeof data.userId!=='string'||!/^[a-f0-9]{32}$/.test(data.userId))return respond(400,{error:'Invalid user ID.'});
   if(data.userId===admin.id)return respond(400,{error:'You cannot revoke your own current account.'});
   const target=await query(env.DB,'SELECT id,email FROM users WHERE id=?',data.userId).first();
   if(!target)return respond(404,{error:'User not found.'});
   if(allowedEmail(env,target.email))return respond(403,{error:'Cannot revoke another admin account.'});
   await env.DB.batch([query(env.DB,'UPDATE users SET session_version=session_version+1 WHERE id=?',data.userId),
     query(env.DB,'DELETE FROM sessions WHERE user_id=?',data.userId)]);
   return respond(200,{ok:true});
  }
  return respond(404,{error:'Not found.'});
 }catch(err){
  console.error('Admin request failed:',err?.name||'Error');
  return respond(500,{error:'Admin service error. Verify D1 and permissions.'});
 }
}
