import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=path=>readFileSync(new URL('../dist/'+path,import.meta.url),'utf8');
test('Every public page uses shared accessible navigation and retains app links',()=>{
 for(const [file,route] of [['index.html','/'],['about.html','/about'],['contact.html','/contact'],['journal-prompts.html','/journal-prompts']]){
  const html=read(file);
  assert.match(html,/<button class="nav-toggle" type="button" aria-label="Open navigation" aria-expanded="false" aria-controls="site-nav" hidden>/);
  assert.match(html,/<nav id="site-nav" aria-label="Main navigation">/);
  assert.ok(html.includes('href="'+route+'" aria-current="page"'));
  assert.match(html,/href="\/app\?view=signup"/);
  assert.match(html,/src="\/navigation.js" defer/);
  assert.match(html,/href="\/polish.css"/);
 }
 assert.match(read('polish.css'),/prefers-reduced-motion:reduce/);
 assert.match(read('sw.js'),/\/navigation.js/);
});
test('Mobile menu toggles, closes with Escape and restores desktop navigation',()=>{
 const events={},attrs={},mobile={matches:true,addEventListener(name,fn){events.resize=fn}};
 const toggle={hidden:true,setAttribute(key,value){attrs[key]=value},addEventListener(name,fn){events.toggle=fn},focus(){events.focus=true}};
 const menu={hidden:false,contains(){return false},addEventListener(name,fn){events.menu=fn}};
 const header={classList:{add(){},toggle(){}},contains(){return false}};
 const document={querySelector(s){return s==='.site-header'?header:toggle},getElementById(){return menu},addEventListener(name,fn){events[name]=fn},activeElement:null};
 const window={matchMedia(q){return q.includes('max-width')?mobile:{matches:true}},addEventListener(){},scrollY:0};
 vm.runInNewContext(read('navigation.js'),{document,window});
 assert.equal(toggle.hidden,false);assert.equal(menu.hidden,true);
 events.toggle();assert.equal(attrs['aria-expanded'],'true');assert.equal(menu.hidden,false);
 events.keydown({key:'Escape'});assert.equal(menu.hidden,true);assert.equal(events.focus,true);
 events.toggle();events.pointerdown({target:{}});assert.equal(menu.hidden,true);
 mobile.matches=false;events.resize();assert.equal(toggle.hidden,true);assert.equal(menu.hidden,false);assert.equal(attrs['aria-expanded'],'false');
});
