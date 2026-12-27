'use strict';
const $=id=>document.getElementById(id);
let page=1,pages=1,search='',timer;
const fmt=t=>t?new Date(t*1000).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'}):'—';
const escaped=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const message=text=>{$('notice').textContent=text;$('notice').hidden=!text};
async function api(path,options={}){const res=await fetch('/api/admin/'+path,{credentials:'same-origin',cache:'no-store',...options});let data;try{data=await res.json()}catch{throw Error('Server response could not be read.')}if(!res.ok)throw Error(data.error||'Request failed.');return data}
async function load(){
 try{
 const d=await api('users?page='+page+'&search='+encodeURIComponent(search));
 $('total').textContent=d.totals.users.toLocaleString();$('new').textContent=d.totals.last7.toLocaleString();$('sessions').textContent=d.totals.sessions.toLocaleString();
 pages=d.pages;
 $('rows').innerHTML=d.users.length?d.users.map(u=>'<tr><td><strong>'+escaped(u.name)+'</strong><span class="email">'+escaped(u.email)+'</span></td><td>'+fmt(u.created_at)+'</td><td><span class="pill">'+(u.email_verified_at?'Verified':'Unverified')+'</span></td><td>'+Number(u.active_sessions||0)+'</td><td><button type="button" class="button" data-revoke="'+escaped(u.id)+'" data-name="'+escaped(u.name)+'" '+(u.active_sessions?'':'disabled')+'>Revoke sessions</button></td></tr>').join(''):'<tr><td colspan="5">No matching registered users.</td></tr>';
 $('pagination').textContent='Page '+page+' of '+pages+' · '+d.matching+' matching users';$('prev').disabled=page<=1;$('next').disabled=page>=pages;message('');
 }catch(err){message(err.message)}
}
async function start(){
 try{const d=await api('me');$('identity').textContent='✦ '+d.admin.email;$('dashboard').hidden=false;await load()}
 catch(err){$('identity').textContent='Access restricted';message(err.message+' Log in through the main app with an email listed in the server-side ADMIN_EMAILS setting.')}
}
$('search').addEventListener('input',e=>{clearTimeout(timer);timer=setTimeout(()=>{search=e.target.value.trim();page=1;load()},260)});
$('prev').addEventListener('click',()=>{if(page>1){page--;load()}});
$('next').addEventListener('click',()=>{if(page<pages){page++;load()}});
$('rows').addEventListener('click',async e=>{
 const btn=e.target.closest('[data-revoke]');if(!btn)return;
 if(!confirm('Sign out all sessions for '+btn.dataset.name+'? This does not delete the account.'))return;
 btn.disabled=true;try{await api('revoke',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId:btn.dataset.revoke})});await load()}catch(err){message(err.message);btn.disabled=false}
});
start();
