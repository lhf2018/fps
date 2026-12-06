import {chromium} from 'playwright-core';
import {mkdir} from 'node:fs/promises';
await mkdir('artifacts/smg/final',{recursive:true});
const b=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader','--use-gl=angle']});
async function shot(query, tag){
  const p=await b.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
  p.on('pageerror',e=>console.log(tag,'PAGEERROR',e.message));
  await p.goto('http://127.0.0.1:5173/play.html?debug=1&mode=training&primary=smg&quality=high&'+query);
  await p.waitForFunction(()=>document.querySelector('#range')?.dataset.loading==='false',undefined,{timeout:120000});
  await p.waitForFunction(()=>window.rangeDebug,undefined,{timeout:30000});
await p.waitForTimeout(400);
  await p.evaluate(()=>{window.rangeDebug.reset('training');document.querySelector('#overlay').hidden=true;document.querySelector('#loading').hidden=true;window.rangeDebug.step(.5);});
  await p.waitForTimeout(500);
  await p.screenshot({path:'artifacts/smg/final/'+tag+'-hip.png'});
  await p.evaluate(()=>{window.rangeDebug.ads(true);window.rangeDebug.step(.7);});
  await p.waitForTimeout(350);
  await p.screenshot({path:'artifacts/smg/final/'+tag+'-ads.png'});
  await p.evaluate(()=>{window.rangeDebug.ads(false);window.rangeDebug.step(.25);window.rangeDebug.fire();window.rangeDebug.stepTicks(1);});
  await p.waitForTimeout(20);
  await p.screenshot({path:'artifacts/smg/final/'+tag+'-fire.png'});
  await p.evaluate(()=>{window.rangeDebug.reload();window.rangeDebug.step(.55);});
  await p.waitForTimeout(250);
  await p.screenshot({path:'artifacts/smg/final/'+tag+'-reload.png'});
  console.log(tag, JSON.stringify(await p.evaluate(()=>{const s=window.rangeDebug.stats();return {weapon:s.weapon,ammo:s.ammo,phase:s.phase,recoil:s.recoil,calls:s.calls,tris:s.triangles,gpu:s.gpu};})));
  await p.close();
}
await shot('light=day','day');
await shot('light=night','night');
await b.close();
