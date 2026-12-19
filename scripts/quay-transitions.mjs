import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';

const out=process.env.QUAY_OUTPUT || 'docs/quay';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chromium',args:process.platform==='win32'?['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist']:[]});
const p=await browser.newPage({viewport:{width:1280,height:720}});
const errors=[],observations=[];
await p.addInitScript(()=>document.addEventListener('webglcontextlost',()=>console.error('WebGL context lost'),true));
p.on('pageerror',e=>{console.log(e);errors.push(String(e))});
p.on('console',m=>{if(m.type()==='error'||m.text().includes('loading failed')){console.log(m.text());errors.push(m.text())}});
try{
 const base=process.env.RANGE_URL || 'http://127.0.0.1:5173/';
 await p.addInitScript(()=>{let n=1729;Math.random=()=>((n=Math.imul(1664525,n)+1013904223>>>0)/4294967296)});
 await p.goto(base+'?mode=battle&battleType=hardpoint&quality=high&debug=1&weather=clear&light=day&fullscreen=0');
 await p.locator('[data-mission=hardpoint]').click();
 await p.locator('#dockMeta [data-config]').first().click();
 assert.equal(await p.locator('[data-field=weather] button').count(),4);
 await p.locator('[data-field=weather] [data-value=clear]').click();
 await p.locator('#dcClose').click();
 await p.locator('#deploy').click();
 await p.waitForURL('**/play.html?**');
 console.log('deploy',p.url());
 const started=Date.now();
 p.on('console',m=>{if(m.text().startsWith('load '))console.log(Date.now()-started,m.text())});
 await p.evaluate(()=>new MutationObserver(()=>console.log('load',document.querySelector('#load-percent').innerText)).observe(document.querySelector('#load-percent'),{childList:true}));
 await p.waitForFunction(()=>!!window.rangeDebug || !document.querySelector('#load-error').hidden,null,{timeout:600000});
 if(!await p.evaluate(()=>!!window.rangeDebug))throw Error(await p.locator('#load-error').innerText());
 observations.push({loadMs:Date.now()-started});console.log('ready',observations[0].loadMs);
 await p.locator('#action:enabled').click({timeout:90000});
 await p.waitForFunction(()=>document.pointerLockElement&&rangeDebug.stats().state==='playing');
 await p.waitForFunction(()=>rangeDebug.getAudioState().coastActive);
 await p.waitForFunction(()=>rangeDebug.getMatchState().countdown<=0);
 const before=await p.evaluate(()=>rangeDebug.stats().position);
 await p.keyboard.down('w');await p.waitForTimeout(850);await p.keyboard.up('w');
 const current=await p.evaluate(()=>rangeDebug.stats().position);
 assert.ok(Math.hypot(before[0]-current[0],before[2]-current[2])>.1);
 assert.ok(await p.evaluate(()=>!!rangeDebug.getMatchState().hardpoint));
 assert.equal(await p.evaluate(()=>rangeDebug.getAudioState().rainActive),false);
 const take=async name=>{
   await p.waitForTimeout(650);
   const s=await p.evaluate(()=>{
     const d=rangeDebug,a=d.getAudioState(),{shaders,position,state,grounded}=d.stats();
     return {...d.presence(),rainActive:a.rainActive,coast:a.coastActive,error:a.error,shaders,position,state,grounded,
       hall:d.surfaceAt(-20,-36),office:d.surfaceAt(23,-4),road:d.surfaceAt(0,-1)};
   });
   await p.screenshot({path:out+'/'+name+'.jpg',quality:88,timeout:120000});
   observations.push({name,...s});
   console.log(name,s.shaders,s.weather,s.rainActive,s.road,s.hall);
   return s;
 };
 await take('hardpoint');
 await p.keyboard.press('Escape');
 await p.evaluate(()=>document.exitPointerLock?.());
 await p.waitForFunction(()=>rangeDebug.stats().state==='paused');
 if(await p.locator('#exit-confirm').isVisible())await p.locator('#exit-cancel').click();
 await p.locator('#action').click();
 await p.waitForFunction(()=>!!document.pointerLockElement);
 for(const mode of ['training','mission','battle','mission','training']){
   const t=Date.now();
   await p.evaluate(m=>{const d=rangeDebug;d.reset(m,'normal',42);d.step(.3)},mode);
   await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
   observations.push({mode,wallMs:Date.now()-t,shaders:await p.evaluate(()=>rangeDebug.stats().shaders)});
   console.log(observations.at(-1));
 }
 await p.evaluate(()=>{const d=rangeDebug;d.reset('training');d.move('KeyW',true);d.jump();d.step(.2);});
 const jump=await take('jump');
 assert.equal(jump.grounded,false);assert.equal(jump.steps,0);
 await p.evaluate(()=>{const d=rangeDebug;d.move('KeyW',false);d.step(1);d.setWeather('storm');d.step(16);d.place(-20,-36);d.lookAt(-22,1.55,-39);d.step(.5)});
 await p.waitForFunction(()=>rangeDebug.presence().rain<1700 && rangeDebug.getAudioState().context==='running');
 const hall=await take('covered');
 assert.equal(hall.rainActive,true);assert.equal(hall.hall,'concrete');assert.equal(hall.road,'water');
 assert.ok(hall.sheltered && hall.rain<1700);
 await p.evaluate(()=>{const d=rangeDebug;d.place(23,-4);d.lookAt(21.7,1,-6);d.step(1)});
 const office=await take('office');assert.ok(office.sheltered);assert.equal(office.office,'concrete');
 await p.evaluate(()=>{const d=rangeDebug;d.place(0,3);d.lookAt(0,1,-9);d.setWeather('afterrain');d.step(15)});
 const quiet=await take('drying');assert.equal(quiet.rainActive,false);assert.equal(quiet.road,'water');
 assert.deepEqual(errors,[]);
}finally{
 await writeFile(out+'/transitions.json',JSON.stringify({observations,errors},null,2));
 await browser.close();
}
