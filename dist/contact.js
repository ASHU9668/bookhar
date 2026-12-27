'use strict';
const contactForm=document.getElementById('contact-form');
const contactStatus=document.getElementById('contact-status');
const sendMessage=document.getElementById('send-message');
contactForm.addEventListener('submit',async e=>{
 e.preventDefault();if(sendMessage.disabled)return;
 sendMessage.disabled=true;sendMessage.textContent='Sending…';contactStatus.hidden=true;contactStatus.classList.remove('error');
 try{
  const fields=Object.fromEntries(new FormData(contactForm));
  const response=await fetch('/api/contact',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(fields)});
  let result;try{result=await response.json()}catch{throw Error('Unable to send. Please email hello@bookkhar.com directly.')}
  if(!response.ok||!result.ok)throw Error(result.error||'Unable to send. Please try again.');
  contactForm.reset();contactStatus.textContent='Thank you! Your message has been submitted to Bookkhar.';
 }catch(err){contactStatus.classList.add('error');contactStatus.textContent=err.message||'Unable to send. Please email hello@bookkhar.com directly.'}
 finally{sendMessage.disabled=false;sendMessage.textContent='Send message';contactStatus.hidden=false;}
});
