import {Buffer} from 'node:buffer';
import {createHash,randomBytes} from 'node:crypto';
export const now=()=>Math.floor(Date.now()/1000);
export const day=t=>Math.floor(t/86400);
export const id=()=>randomBytes(16).toString('hex');
export const q=(db,sql,...args)=>args.length?db.prepare(sql).bind(...args):db.prepare(sql);
export const adminEmail=(env,email)=>typeof email==='string'&&String(env.ADMIN_EMAILS||'').split(',').some(s=>s.trim().toLowerCase()===email.toLowerCase());
export const maintenance=async env=>(await q(env.DB,"SELECT value FROM app_settings WHERE key='maintenance'").first())?.value==='1';
export const suspended=async (env,uid)=>Boolean((await q(env.DB,'SELECT suspended FROM account_controls WHERE user_id=?',uid).first())?.suspended);
export async function sessionUser(env,request){
 const token=(request.headers.get('Cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('bookkhar_session='))?.slice('bookkhar_session='.length)||'';
 if(!/^[a-f0-9]{64}$/.test(token))return null;
 return q(env.DB,`SELECT u.id,u.name,u.email FROM users u JOIN sessions s ON s.user_id=u.id
 LEFT JOIN account_controls c ON c.user_id=u.id WHERE s.token_hash=? AND s.expires_at>? AND s.session_version=u.session_version AND COALESCE(c.suspended,0)=0`,createHash('sha256').update(token).digest('hex'),now()).first();
}
export function activityStatement(db,uid,t=now()){
 return q(db,'INSERT OR IGNORE INTO activity_days(user_id,day) SELECT id,? FROM users WHERE id=? AND NOT EXISTS (SELECT 1 FROM account_controls WHERE user_id=? AND suspended=1)',day(t),uid,uid);
}
export function loginStatement(db,uid,t=now()){
 return q(db,`INSERT INTO account_controls(user_id,last_login) SELECT id,? FROM users WHERE id=? ON CONFLICT(user_id) DO UPDATE SET last_login=excluded.last_login`,t,uid);
}
export const json=(status,data)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'}});
export async function body(request){
 if(!/^application\/json\b/i.test(request.headers.get('Content-Type')||''))throw Error('Invalid JSON');
 const reader=request.body?.getReader();if(!reader)throw Error('Invalid JSON');
 let size=0,chunks=[];try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>8192){await reader.cancel();throw Error('Request too large')}chunks.push(value)}}finally{reader.releaseLock()}
 const data=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Invalid JSON');return data;
}
