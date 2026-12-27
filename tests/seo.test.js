import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
const read=path=>readFileSync(new URL('../dist/'+path,import.meta.url),'utf8');
test('Public pages are crawlable and app/admin are excluded from sitemap',()=>{
 const home=read('index.html'),guide=read('journal-prompts.html'),app=read('app.html'),robots=read('robots.txt'),map=read('sitemap.xml'),headers=read('_headers');
 assert.match(home,/<h1>[^<]+<em>/);assert.match(guide,/<h1>20 journal prompts/);
 assert.match(home,/<link rel="canonical" href="https:\/\/bookkhar\.com\/">/);
 assert.match(guide,/<link rel="canonical" href="https:\/\/bookkhar\.com\/journal-prompts">/);
 for(const html of [home,guide]){
  assert.match(html,/<meta name="description" content="[^"]+">/);
  assert.match(html,/href="\/app\?view=signup"/);
  assert.match(html,/property="og:image" content="https:\/\/bookkhar\.com\/social-preview\.png"/);
  assert.doesNotMatch(html,/name="robots" content="noindex/);
 }
 assert.ok(existsSync(new URL('../dist/social-preview.png',import.meta.url)));
 assert.match(map,/<loc>https:\/\/bookkhar\.com\/<\/loc>/);assert.match(map,/<loc>https:\/\/bookkhar\.com\/journal-prompts<\/loc>/);
 assert.doesNotMatch(map,/\/admin|\/app/);assert.match(robots,/Disallow: \/api\//);
 assert.match(headers,/\/admin\/\*\s+X-Robots-Tag: noindex/);
 assert.match(app,/name="robots" content="noindex,follow"/);assert.match(app,/id="app"/);
 for(const name of ['prompts.js','auth.js','app.js','pdf.js','community.js','boot.js'])assert.ok(app.includes('src="'+name+'"'));
 assert.match(read('auth.js'),/params.get\('view'\)==='signup'/);
 assert.match(read('landing.js'),/location.replace\('\/app\?reset=1'\)/);
 assert.match(read('admin/index.html'),/href="\/app"/);
 assert.match(read('sw.js'),/caches.match\('\/app'\)/);
});

test('About page is crawlable, has factual privacy information and internal links',()=>{
 const about=read('about.html');
 assert.match(about,/<title>About Bookkhar \| Digital Journaling &amp; Personal Diaries<\/title>/);
 assert.match(about,/<link rel="canonical" href="https:\/\/bookkhar\.com\/about">/);
 assert.match(about,/<meta name="description" content="[^"]+">/);
 assert.match(about,/local journal storage/);
 assert.match(about,/href="\/contact"/);
 assert.match(about,/href="\/journal-prompts"/);
 assert.match(about,/href="\/app\?view=signup"/);
 for(const p of ['index.html','journal-prompts.html','contact.html'])assert.match(read(p),/href="\/about"/);
 assert.match(read('sitemap.xml'),/<loc>https:\/\/bookkhar\.com\/about<\/loc>/);
 assert.doesNotMatch(about,/name="robots" content="noindex/);
});

test('Editorial palette and branded assets are present on all public pages',()=>{
 const theme=read('editorial.css');
 assert.match(theme,/--wine:#681d23/);
 assert.match(theme,/--bg:#f8f0e3/);
 assert.match(theme,/Baskerville/);
 for(const p of ['index.html','journal-prompts.html','contact.html','about.html']){
  const html=read(p);
  assert.match(html,/href="\/editorial.css"/);
  assert.match(html,/class="footer-band"/);
  assert.match(html,/name="theme-color" content="#F8F0E3"/);
 }
 assert.match(read('index.html'),/class="hero-band"/);
 assert.match(read('sw.js'),/\/editorial.css/);
 for(const p of ['favicon.png','favicon.ico','apple-touch-icon.png','social-preview.png'])assert.ok(existsSync(new URL('../dist/'+p,import.meta.url)));
});
