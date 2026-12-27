import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createHash,scryptSync} from 'node:crypto';
import {onRequest as admin} from '../functions/api/admin/[[path]].js';
import {onRequest as auth} from '../functions/api/auth/[action].js';
import {onRequest as community} from '../functions/api/community/[action].js';
const root=new URL('../',import.meta.url);
const migration=readFileSync(new URL('migrations/0002_admin_v2.sql',root),'utf8');
const schema=readFileSync(new URL('schema.sql',root),'utf8').split('-- Additive and repeatable.')[0];
const ts=Math.floor(Date.now()/1000),A='a'.repeat(32),U='b'.repeat(32),token='c'.repeat(64),userToken='d'.repeat(64),origin='https://bookkhar.example';
const password='Test-password-123!',salt='01'.repeat(16),hash=scryptSync(password,Buffer.from(salt,'hex'),32,{N:32768,r:8,p:3,maxmem:64*1024*1024}).toString('hex');
function fixture(){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec(schema);
 const insert=sqlite.prepare('INSERT INTO users(id,email,name,password_salt,password_hash,created_at,email_verified_at) VALUES(?,?,?,?,?,?,?)');
 insert.run(A,'admin@example.test','Admin',salt,hash,ts-100,ts-100);
 insert.run(U,'reader@example.test','=Reader',salt,hash,ts-100,ts-100);
 for(const [id,t] of [[A,token],[U,userToken]])sqlite.prepare('INSERT INTO sessions VALUES(?,?,0,?)').run(createHash('sha256').update(t).digest('hex'),id,ts+3600);
 sqlite.exec(migration);sqlite.exec(migration); // safe and preserves existing users and sessions
 class Stmt{constructor(sql,args=[]){this.sql=sql;this.args=args}bind(...args){return new Stmt(this.sql,args)}async first(){return sqlite.prepare(this.sql).get(...this.args)??null}async all(){return {results:sqlite.prepare(this.sql).all(...this.args)}}async run(){return {meta:{changes:Number(sqlite.prepare(this.sql).run(...this.args).changes)}}}}
 const DB={prepare:sql=>new Stmt(sql),async batch(statements){sqlite.exec('BEGIN');try{const r=[];for(const s of statements)r.push(await s.run());sqlite.exec('COMMIT');return r}catch(e){sqlite.exec('ROLLBACK');throw e}}};
 return {sqlite,env:{DB,ADMIN_EMAILS:'admin@example.test',OTP_SECRET:'test-only-secret-32-characters-long'}};
}
async function call(env,kind,route,data,cookie=token,requestOrigin=origin){
 const [path]=route.split('?'),handler={admin,auth,community}[kind],pending=[];
 const request=new Request(origin+'/api/'+kind+'/'+route,{method:data===undefined?'GET':'POST',headers:{Cookie:'bookkhar_session='+cookie,Origin:requestOrigin,'Content-Type':'application/json'},...(data===undefined?{}:{body:JSON.stringify(data)})});
 const res=await handler({request,env,params:kind==='admin'?{path:[path]}:{action:path},waitUntil:p=>pending.push(p)});await Promise.all(pending);
 return {status:res.status,body:res.headers.get('Content-Type').includes('json')?await res.json():await res.text(),cookie:res.headers.get('Set-Cookie')?.split(';')[0].split('=')[1]};
}
test('V2 migration, access, moderation, analytics, CSV, community and maintenance',async()=>{
 const {sqlite,env}=fixture();const a=(route,data,cookie=token,from=origin)=>call(env,'admin',route,data,cookie,from);
 const u=(route,data,cookie=userToken)=>call(env,'auth',route,data,cookie);
 try{
  assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM users').get().n,2);
  assert.equal((await a('users',undefined,userToken)).status,403);
  assert.equal((await a('users',undefined,'')).status,403);
  assert.equal((await call({...env,ADMIN_EMAILS:''},'admin','users')).status,403);
  const list=await a('users?search=reader');assert.equal(list.body.matching,1);assert.equal(list.body.users[0].last_login,null);assert.ok(!('password_hash' in list.body.users[0]));
  assert.equal((await a('suspend',{userId:A})).status,403);
  assert.equal((await a('suspend',{userId:U},token,'https://evil.test')).status,403);
  assert.equal((await u('status')).body.user.id,U);
  const analytics=(await a('analytics')).body;assert.equal(analytics.dau,1);assert.equal(analytics.wau,1);assert.equal(analytics.mau,1);
  const day=Math.floor(ts/86400);
  sqlite.prepare("UPDATE app_settings SET value=? WHERE key='tracking_start'").run(String((day-20)*86400));
  sqlite.prepare('UPDATE users SET created_at=? WHERE id=?').run((day-10)*86400,U);
  sqlite.prepare('INSERT OR IGNORE INTO activity_days VALUES(?,?)').run(U,day-9);
  sqlite.prepare('INSERT OR IGNORE INTO activity_days VALUES(?,?)').run(U,day-3);
  const cohort=(await a('analytics')).body.cohorts.find(r=>r.day===day-10);
  assert.equal(cohort.d1,1);assert.equal(cohort.d7,1);assert.equal(cohort.d30,0);
  assert.equal((await a('suspend',{userId:U})).status,200);
  assert.equal((await u('status')).body.user,null);
  assert.equal((await u('login',{email:'reader@example.test',password})).status,403);
  assert.equal((await a('restore',{userId:U})).status,200);
  const login=await u('login',{email:'reader@example.test',password});assert.equal(login.status,200);assert.ok(login.cookie);
  const records=(await a('users')).body.users;assert.ok(records.find(r=>r.id===U).last_login);
  const csv=await a('export');assert.equal(csv.status,200);assert.ok(csv.body.includes("'=Reader"));assert.ok(!csv.body.includes(hash));
  assert.equal((await a('announcements',{title:'Draft',message:'Hidden',published:false})).status,200);
  assert.equal((await a('announcements',{title:'Public',message:'Visible',published:true})).status,200);
  const updates=await call(env,'community','announcements',undefined,'');assert.deepEqual(updates.body.items.map(i=>i.title),['Public']);
  assert.equal((await call(env,'community','feedback',{category:'bug',message:'A bug'},'')).status,401);
  assert.equal((await call(env,'community','feedback',{category:'bug',message:'A bug'},login.cookie)).status,201);
  const feed=(await a('feedback')).body.items[0];assert.equal(feed.status,'open');
  assert.equal((await a('feedback',{id:feed.id,status:'closed'})).status,200);
  assert.equal((await a('settings',{maintenance:true})).status,200);
  assert.equal((await u('status',undefined,login.cookie)).body.user,null);
  assert.equal((await u('login',{email:'reader@example.test',password},'')).status,503);
  assert.equal((await call(env,'auth','login',{email:'admin@example.test',password},'')).status,200);
  assert.equal((await a('settings',{maintenance:false})).status,200);
  assert.equal((await a('delete',{userId:U,confirm:'wrong'})).status,400);
  assert.equal((await a('delete',{userId:U,confirm:'reader@example.test'})).status,200);
  assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM users').get().n,1);
  assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM activity_days WHERE user_id=?').get(U).n,0);
  assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM feedback WHERE user_id=?').get(U).n,0);
  assert.ok((await a('audit')).body.items.some(r=>r.action==='delete'));
 }finally{sqlite.close()}
});
