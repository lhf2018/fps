import {chromium} from 'playwright-core';
import {writeFile} from 'node:fs/promises';
const b=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']});
const p=await b.newPage({viewport:{width:1280,height:720}});const errors=[];
p.on('pageerror',e=>errors.push(e.message));
try{
 await p.goto('http://127.0.0.1:5173/?mode=battle&quality=performance&light=day&debug=1&fullscreen=0');
 await p.getByRole('button',{name:'单人游戏'}).click();await p.locator('[data-battle-type=tdm]').click();await p.locator('#launch').click();
 await p.waitForFunction(()=>!!window.rangeDebug,undefined,{timeout:120000});await p.locator('#action').click();
 await p.evaluate(()=>{rangeDebug.startBattle('normal',42);rangeDebug.stepTicks(2)});
 await p.keyboard.press('Digit2');
 const frames=[];
 for(const [name,ticks] of [['old-exit',7],['replacement',4],['new-contact',16]]){
  frames.push(await p.evaluate(ticks=>{rangeDebug.stepTicks(ticks);rangeDebug.pause();return rangeDebug.stats()},ticks));
  await p.screenshot({path:`artifacts/grip-route/switch-${name}.png`});
  await p.evaluate(()=>rangeDebug.resume());
 }
 const inventory=[];
 for(let i=0;i<3;i++)inventory.push(await p.evaluate(()=>{rangeDebug.drop();rangeDebug.stepTicks(40);return rangeDebug.getLoadout()}));
 inventory.push(await p.evaluate(()=>{rangeDebug.pickup();rangeDebug.stepTicks(40);return rangeDebug.getLoadout()}));
 await writeFile('artifacts/grip-route/switch-check.json',JSON.stringify({frames,inventory,errors},null,2));
 console.log(JSON.stringify({weapons:frames.map(f=>f.weapon),inventory:inventory.map(i=>i.weapon),errors}));
}finally{await b.close()}
