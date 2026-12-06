import {chromium} from 'playwright-core';
import {mkdir} from 'node:fs/promises';
await mkdir('artifacts/shotgun',{recursive:true});
const b=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader','--use-gl=angle']});
const p=await b.newPage({viewport:{width:1600,height:1000},deviceScaleFactor:1});
p.on('pageerror',e=>console.log('PAGEERROR',e.message));
p.on('console',m=>{if(m.type()==='error')console.log('CONSOLE',m.text());});
await p.goto('http://127.0.0.1:5173/shotgun-viewer.html');
await p.waitForFunction(()=>window.viewer?.ready,undefined,{timeout:60000});
await p.waitForTimeout(1200);
const tag = process.argv[2] || 'before';
for(const v of ['hero','port','stock','forend','muzzle','trigger','left','top','under']){
  await p.evaluate(v=>window.viewer.view(v),v);
  await p.waitForTimeout(350);
  await p.screenshot({path:'artifacts/shotgun/'+tag+'-'+v+'.png'});
}
await p.evaluate(()=>{window.viewer.hero();window.viewer.camera(window.viewer.length*.72,1.16,.60);});
await p.waitForTimeout(400);
await p.screenshot({path:'artifacts/shotgun/'+tag+'-closeup.png'});
console.log(await p.evaluate(()=>document.querySelector('#stats').textContent));
await b.close();
