// Does "New version, tap to refresh" show up, clear of the iPhone's clock area, and work?
// Covers opening the app, coming back to it, and phones that announce updates late or never.
//   node tests/update.mjs
import { createRequire } from 'node:module'; import {spawn,execFileSync} from 'node:child_process'; import {cpSync,appendFileSync,mkdtempSync} from 'node:fs'; import {tmpdir} from 'node:os'; import {join} from 'node:path'; import {fileURLToPath} from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
let fails=0;
const R=fileURLToPath(new URL('../',import.meta.url)), src=process.argv[2]||R+'app';
await Promise.all(['launch','resume','late waiting','missed events'].map(async(kind,n)=>{
 const d=mkdtempSync(join(tmpdir(),'greenroom-u-'))+'/app'; cpSync(src,d,{recursive:true}); const st=()=>execFileSync('node',[R+'tools/stamp.mjs',d]); st();
 const port=9500+n+Math.floor(Math.random()*90)*4, s=spawn('node',[R+'tools/serve.mjs',port,d]); await new Promise(r=>s.stdout.once('data',r));
 const b=await chromium.launch(), p=await (await b.newContext()).newPage();
 if(kind==='late waiting') await p.addInitScript(()=>{const g=Object.getOwnPropertyDescriptor(ServiceWorkerRegistration.prototype,'waiting'); let t0=0; Object.defineProperty(ServiceWorkerRegistration.prototype,'waiting',{get(){const w=g.get.call(this); if(!w)return null; t0||=performance.now(); return performance.now()-t0>400?w:null}})});
 if(kind==='missed events') await p.addInitScript(()=>{const a=ServiceWorkerRegistration.prototype.addEventListener; ServiceWorkerRegistration.prototype.addEventListener=function(t,...x){if(t!=='updatefound')return EventTarget.prototype.addEventListener.call(this,t,...x)}});
 await p.goto(`http://localhost:${port}/`); await p.click('[data-act=welcomeDone]'); await p.evaluate(()=>navigator.serviceWorker.ready); await p.reload(); await p.waitForTimeout(500);
 appendFileSync(d+'/css/app.css','/* new */'); st();
 if(kind==='launch') await p.reload(); else await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
 const seen=await p.waitForSelector('#update:not([hidden])',{timeout:9000}).then(()=>true,()=>false);
 let after=''; if(seen){if((await p.locator('#update').boundingBox()).y<100)after='hidden behind the clock';await Promise.all([p.waitForNavigation({timeout:8000}).catch(()=>{after='tap did nothing'}),p.click('#update')]); await p.waitForTimeout(800); after||=(await p.evaluate(async()=>(await (await fetch('css/app.css')).text()).includes('/* new */')))?'new version running, notice gone: '+await p.isHidden('#update'):'still old';}
 if(!after.endsWith('gone: true'))fails++; console.log(kind+':',seen?'notice shown; '+after:'NO NOTICE'); await b.close(); s.kill();
}));
process.exit(fails?1:0);
