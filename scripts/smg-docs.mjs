import {chromium} from 'playwright-core';
import {mkdir} from 'node:fs/promises';
await mkdir('artifacts/smg/docs',{recursive:true});
const b=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader','--use-gl=angle']});
const p=await b.newPage({viewport:{width:1920,height:1200},deviceScaleFactor:1});
p.on('pageerror',e=>console.log('PAGEERROR',e.message));
await p.goto('http://127.0.0.1:5173/smg-viewer.html?clean=1');
await p.waitForFunction(()=>window.viewer?.ready,undefined,{timeout:60000});
await p.waitForTimeout(1200);
// hero: slightly tighter than the inspection view
await p.evaluate(()=>{const v=window.viewer;v.view('hero');v.camera(v.length*1.32,1.19,2.28);});
await p.waitForTimeout(500);
await p.screenshot({path:'artifacts/smg/docs/hero-clean.png'});
for(const [name,r] of [['port',.205],['optic',.205],['grip',.20],['muzzle',.255],['stock',.40]]){
  await p.evaluate(({name,r})=>{const v=window.viewer;v.view(name);v.camera(r, name==='port'?1.27:name==='grip'?1.74:name==='stock'?1.34:1.12, name==='port'?1.38:name==='grip'?1.60:name==='stock'?.42:name==='muzzle'?3.02:.56);}, {name,r});
  await p.waitForTimeout(350);
  await p.screenshot({path:'artifacts/smg/docs/'+name+'-clean.png'});
}
console.log(await p.evaluate(()=>document.querySelector('#stats')?.textContent || 'clean'));
await b.close();
