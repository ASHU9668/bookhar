'use strict';
(() => {
 const header=document.querySelector('.site-header'),menu=document.getElementById('site-nav'),toggle=document.querySelector('.nav-toggle');
 if(!header||!menu||!toggle)return;
 const mobile=window.matchMedia('(max-width: 900px)'),reduce=window.matchMedia('(prefers-reduced-motion: reduce)');
 let expanded=false;
 function update(open=false){
  expanded=Boolean(open&&mobile.matches);
  toggle.hidden=!mobile.matches;
  toggle.setAttribute('aria-expanded',String(expanded));
  toggle.setAttribute('aria-label',expanded?'Close navigation':'Open navigation');
  menu.hidden=mobile.matches&&!expanded;
 }
 const close=(returnFocus=false)=>{if(!expanded)return;update(false);if(returnFocus)toggle.focus()};
 header.classList.add('nav-enhanced');update();
 toggle.addEventListener('click',()=>update(!expanded));
 menu.addEventListener('click',e=>{if(e.target.closest('a[href]'))close()});
 document.addEventListener('keydown',e=>{if(e.key==='Escape')close(true)});
 document.addEventListener('pointerdown',e=>{if(expanded&&!header.contains(e.target))close()});
 const onResize=()=>{const focused=menu.contains(document.activeElement);update(false);if(focused&&mobile.matches)toggle.focus()};
 if(mobile.addEventListener)mobile.addEventListener('change',onResize);else mobile.addListener(onResize);
 const scroll=()=>header.classList.toggle('is-scrolled',window.scrollY>12);
 window.addEventListener('scroll',scroll,{passive:true});scroll();
 // Content is always visible without JS or IntersectionObserver. Once-only reveal on entry.
 if(!reduce.matches&&'IntersectionObserver' in window){
  const observer=new IntersectionObserver(entries=>{
   for(const entry of entries)if(entry.isIntersecting){entry.target.classList.add('reveal-in');observer.unobserve(entry.target)}
  },{threshold:.12});
  document.querySelectorAll('main .section-title,main .features article,main .split,main .about-editorial,main .about-community,main .closing,main .article h2').forEach(el=>observer.observe(el));
 }
})();
