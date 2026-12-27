'use strict';
(() => {
 if(location.protocol==='file:')return;
 const tray=document.createElement('aside');tray.id='community-tray';tray.setAttribute('aria-label','Bookkhar updates and feedback');tray.hidden=true;
 const updates=document.createElement('button'),feedback=document.createElement('button');
 updates.type=feedback.type='button';updates.textContent='Updates';feedback.textContent='Feedback';
 tray.append(updates,feedback);document.body.append(tray);
 const dialog=document.createElement('dialog');dialog.className='community-dialog';document.body.append(dialog);
 const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n};
 function open(title){dialog.replaceChildren();dialog.append(el('h2',title));const close=el('button','Close');close.type='button';close.addEventListener('click',()=>dialog.close());dialog.append(close);dialog.showModal()}
 async function request(path,data){const r=await fetch('/api/community/'+path,{credentials:'same-origin',cache:'no-store',...(data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})});const result=await r.json();if(!r.ok)throw Error(result.error||'Request failed.');return result}
 updates.addEventListener('click',async()=>{
  open('Bookkhar updates');try{const r=await request('announcements');if(!r.items.length)dialog.append(el('p','No announcements yet.'));for(const item of r.items){dialog.append(el('h3',item.title),el('p',item.message))}}catch(err){dialog.append(el('p',err.message))}
 });
 feedback.addEventListener('click',()=>{
  open('Share feedback');const form=el('form'),label=el('label','Category'),select=el('select');
  for(const [v,n] of [['bug','Bug'],['idea','Feature suggestion'],['other','Other']]){const opt=el('option',n);opt.value=v;select.append(opt)}
  label.append(select);const textLabel=el('label','Message'),text=el('textarea');text.maxLength=2000;text.required=true;text.rows=5;text.placeholder='Please do not include personal journal content.';textLabel.append(text);
  const send=el('button','Send feedback');send.type='submit';const status=el('p');status.setAttribute('role','status');form.append(label,textLabel,send,status);dialog.append(form);
  form.addEventListener('submit',async e=>{e.preventDefault();send.disabled=true;try{await request('feedback',{category:select.value,message:text.value});text.value='';status.textContent='Thank you for sharing your feedback.'}catch(err){status.textContent=err.message}finally{send.disabled=false}})
 });
 function sync(){const workspace=typeof activeWorkspace!=='undefined'&&activeWorkspace;tray.hidden=!workspace;feedback.hidden=!Auth.user||Auth.mode!=='server';if(!workspace&&dialog.open)dialog.close()}
 setInterval(sync,1000);sync();
})();
