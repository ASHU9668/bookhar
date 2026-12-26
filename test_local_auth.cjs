/* Node-based functional test for the browser-local account module. */
const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),{webcrypto}=require('node:crypto');
const makeStorage=()=>{let vals=new Map();return{getItem:k=>vals.get(k)??null,setItem:(k,v)=>vals.set(k,String(v)),removeItem:k=>vals.delete(k)}};
const events={},nodes={},localStorage=makeStorage(),sessionStorage=makeStorage();
const app={innerHTML:''},error={textContent:'',classList:{add(){}}};nodes.app=app;nodes['auth-error']=error;
let active=null;
const document={getElementById:id=>nodes[id]||null,addEventListener:(name,f)=>events[name]=f};
const ctx=vm.createContext({document,localStorage,sessionStorage,crypto:webcrypto,TextEncoder,URLSearchParams,location:{protocol:'file:',search:'',pathname:'/Bookkhar.html'},console,ic:()=>'',enterWorkspace:(u,ns)=>{active={u,ns}},leaveWorkspace:()=>{active=null},closeDialog:()=>{},toast:()=>{},openDialog:()=>{},btn:()=>'',exportBusy:false,navigator:{},window:{history:{replaceState(){}}}});
vm.runInContext(fs.readFileSync('dist/auth.js','utf8')+';globalThis.auth=Auth',ctx);
const auth=ctx.auth;
function click(a){return events.click({preventDefault(){},target:{closest:()=>({dataset:{auth:a}})}})}
async function submit(fields){error.textContent='';for(let [k,v]of Object.entries(fields))nodes['auth-'+k]={value:v};await events.submit({target:{id:'auth-form'},preventDefault(){}})}
function code(){return app.innerHTML.match(/id="recovery-code">(BK-[A-Z0-9-]+)<\/code>/)?.[1]}
(async()=>{
 await auth.init();assert.match(app.innerHTML,/Welcome back/);await click('signup');assert.match(app.innerHTML,/Email verification is not connected yet/);await click('local-signup');assert.match(app.innerHTML,/Create local account/);
 await submit({name:'Local Test',email:'local@example.test',password:'Original-password',confirm:'Original-password'});let r=code();assert.ok(r);assert.match(app.innerHTML,/recovery code/);assert.equal(active,null);
 nodes['saved-code']={checked:true};await click('continue');assert.match(active.ns,/^local:/);let ns=active.ns;
 let raw=localStorage.getItem('bookkhar-local-accounts-v1');assert.ok(raw.includes('verifier'));assert.ok(!raw.includes('Original-password'));assert.ok(!raw.includes(r));
 await auth.logout();assert.equal(active,null);
 await submit({email:'local@example.test',password:'incorrect'});assert.match(error.textContent,/incorrect/);
 await submit({email:'local@example.test',password:'Original-password'});assert.equal(active.ns,ns);
 await auth.logout();await click('forgot');assert.match(app.innerHTML,/Email verification is not connected yet/);await click('local-recover');assert.match(app.innerHTML,/Recovery code/);
 await submit({email:'local@example.test',recovery:r,password:'Replacement-password',confirm:'Replacement-password'});let r2=code();assert.ok(r2);assert.notEqual(r,r2);
 await click('continue');await submit({email:'local@example.test',password:'Original-password'});assert.match(error.textContent,/incorrect/);
 await submit({email:'local@example.test',password:'Replacement-password'});assert.equal(active.ns,ns);
 await auth.logout();await click('guest');assert.equal(active.ns,null);
 auth.openLogin();await click('signup');await click('local-signup');await submit({name:'Another user',email:'second@example.test',password:'Second-password',confirm:'Second-password'});assert.ok(code());nodes['saved-code']={checked:true};await click('continue');assert.notEqual(active.ns,ns);
 console.log('Local signup, password hashing, recovery code rotation, login, logout, guest access and account-isolated namespace: passed.');
})().catch(e=>{console.error(e);process.exitCode=1})
