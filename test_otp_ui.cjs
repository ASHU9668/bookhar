/* Frontend OTP flow test: browser API/DOM stubs, no real network or email. */
const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),{webcrypto}=require('node:crypto');
const makeStorage=()=>{let vals=new Map();return{getItem:k=>vals.get(k)??null,setItem:(k,v)=>vals.set(k,String(v)),removeItem:k=>vals.delete(k)}};
const events={},nodes={},localStorage=makeStorage(),sessionStorage=makeStorage();
const app={innerHTML:''},error={textContent:'',classList:{add(){},remove(){}}};nodes.app=app;nodes['auth-error']=error;
let active=null,requests=[],clock=Date.now(),challengeCount=0,allowOtp=true;
const document={getElementById:id=>nodes[id]||null,addEventListener:(name,f)=>events[name]=f};
const mockFetch=async(url,opts={})=>{let route=url.split('/').at(-1),body=opts.body?JSON.parse(opts.body):null;requests.push({route,body});let data={},status=200;
 if(route==='status')data={mode:'server',emailOtpEnabled:allowOtp,user:null};
 else if(route==='signup'||route==='forgot'||route==='resend'){data={challengeId:'c'+(++challengeCount),expiresIn:600,resendAfter:60};status=202}
 else if(route==='verify-signup')data={user:{id:'verified-1',name:'Test User',email:'test@example.test'}};
 else if(route==='reset')data={ok:true};
 else if(route==='login')data={user:{id:'verified-1',name:'Test User',email:'test@example.test'}};
 else if(route==='logout')data={ok:true};
 return {ok:status<400,status,headers:{get:()=> 'application/json'},json:async()=>data};
};
class MockDate extends Date{static now(){return clock}}
const ctx=vm.createContext({document,localStorage,sessionStorage,crypto:webcrypto,TextEncoder,URLSearchParams,AbortController,fetch:mockFetch,setTimeout:()=>1,clearTimeout:()=>{},setInterval:()=>1,clearInterval:()=>{},Date:MockDate,location:{protocol:'https:',search:'',pathname:'/'},console,ic:()=>'',enterWorkspace:(u,ns)=>{active={u,ns}},leaveWorkspace:()=>{active=null},closeDialog:()=>{},toast:()=>{},openDialog:()=>{},btn:()=>'',exportBusy:false,navigator:{},window:{history:{replaceState(){}}}});
vm.runInContext(fs.readFileSync('dist/auth.js','utf8')+';globalThis.auth=Auth',ctx);
const auth=ctx.auth;
function click(a){return events.click({preventDefault(){},target:{closest:()=>({dataset:{auth:a}})}})}
async function submit(fields){error.textContent='';for(let [k,v]of Object.entries(fields))nodes['auth-'+k]={value:v};await events.submit({target:{id:'auth-form'},preventDefault(){}})}
(async()=>{
 await auth.init();assert.match(app.innerHTML,/Welcome back/);assert.equal(auth.mode,'server');
 await click('signup');assert.match(app.innerHTML,/Send verification code/);
 await submit({name:'Test User',email:'test@example.test',password:'Password-12345',confirm:'Password-12345'});assert.equal(requests.at(-1).route,'signup');assert.match(app.innerHTML,/Verify your email/);assert.equal(active,null);assert.match(app.innerHTML,/one-time-code/);
 await click('resend');assert.equal(requests.at(-1).route,'signup');clock+=61000;await click('resend');assert.equal(requests.at(-1).route,'resend');
 await submit({otp:'123456'});assert.equal(requests.at(-1).route,'verify-signup');assert.equal(active.ns,'server:verified-1');assert.ok(!('password' in requests.at(-1).body));
 await auth.logout();await click('forgot');assert.match(app.innerHTML,/Send reset code/);
 await submit({email:'test@example.test'});assert.equal(requests.at(-1).route,'forgot');assert.match(app.innerHTML,/Verify code &amp; reset password/);
 await submit({otp:'654321',password:'New-Password-1234',confirm:'New-Password-1234'});assert.equal(requests.at(-1).route,'reset');assert.equal(requests.at(-1).body.otp,'654321');assert.match(app.innerHTML,/Password changed/);
 console.log('Server-mode frontend signup OTP, resend cooldown, verification, reset and sign-out flow passed.');
})().catch(e=>{console.error(e);process.exitCode=1})
