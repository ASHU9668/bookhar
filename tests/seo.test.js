import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
const read=path=>readFileSync(new URL('../dist/'+path,import.meta.url),'utf8');
test('Public pages are crawlable and app/admin are excluded from sitemap',()=>{
 const home=read('index.html'),guide=read('journal-prompts.html'),app=read('app.html'),robots=read('robots.txt'),map=read('sitemap.xml'),headers=read('_headers');
 assert.match(home,/<h1>[^<]+<em>/);assert.match(guide,/<h1>20 journal prompts/);
 assert.match(home,/<link rel="canonical" href="https:\/\/bookhar\.pages\.dev\/">/);
 assert.match(guide,/<link rel="canonical" href="https:\/\/bookhar\.pages\.dev\/journal-prompts">/);
 for(const html of [home,guide]){
  assert.match(html,/<meta name="description" content="[^"]+">/);
  assert.match(html,/href="\/app\?view=signup"/);
  assert.match(html,/property="og:image" content="https:\/\/bookhar\.pages\.dev\/social-preview\.png"/);
  assert.doesNotMatch(html,/name="robots" content="noindex/);
 }
 assert.ok(existsSync(new URL('../dist/social-preview.png',import.meta.url)));
 assert.match(map,/<loc>https:\/\/bookhar\.pages\.dev\/<\/loc>/);assert.match(map,/<loc>https:\/\/bookhar\.pages\.dev\/journal-prompts<\/loc>/);
 assert.doesNotMatch(map,/\/admin|\/app/);assert.match(robots,/Disallow: \/api\//);
 assert.match(headers,/\/admin\/\*\s+X-Robots-Tag: noindex/);
 assert.match(app,/name="robots" content="noindex,follow"/);assert.match(app,/id="app"/);
 for(const name of ['prompts.js','auth.js','app.js','pdf.js','community.js','boot.js'])assert.ok(app.includes('src="'+name+'"'));
 assert.match(read('auth.js'),/params.get\('view'\)==='signup'/);
 assert.match(read('landing.js'),/location.replace\('\/app\?reset=1'\)/);
 assert.match(read('admin/index.html'),/href="\/app"/);
 assert.match(read('sw.js'),/caches.match\('\/app'\)/);
});
