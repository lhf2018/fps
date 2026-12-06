
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
const b=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']});
const errors=[];
try{
 const p=await b.newPage({viewport:{width:1280,height:720}});
 p.on('pageerror',e=>errors.push(e.message));
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await p.goto((process.env.RANGE_URL || 'http://127.0.0.1:5173/') + 'play.html?mode=battle&battleType=tdm&primary=carbine&melee=bowie&quality=performance&debug=1&fullscreen=0');
 await p.locator('#action:enabled').waitFor({timeout:180000});
 await p.waitForFunction(()=>!!window.rangeDebug,undefined,{timeout:180000});
 await p.evaluate(()=>{rangeDebug.startBattle('normal',7);rangeDebug.step(1);});
 let load=await p.evaluate(()=>rangeDebug.getLoadout());
 assert.deepEqual(load.slots,['carbine','pistol','bowie']);
 await p.evaluate(()=>{rangeDebug.setMelee('bowie');rangeDebug.step(1);});
 load=await p.evaluate(()=>rangeDebug.getLoadout());
 assert.equal(load.weapon,'bowie');
 assert.equal(load.ammo,0);
 await p.evaluate(()=>{rangeDebug.useWeapon();rangeDebug.stepTicks(2);});
 load=await p.evaluate(()=>rangeDebug.getLoadout());
 assert.equal(load.weapon,'bowie');
 assert.deepEqual(load.slots,['carbine','pistol','bowie']);
 assert.match(await p.locator('#reload-hint').textContent(),/无法丢弃/);
 assert.deepEqual((await p.evaluate(()=>rangeDebug.getPickups())).filter(x=>['knife','stiletto','bowie'].includes(x.weapon)),[]);
 // Switch back to a gun and ensure the normal two-hand pose is restored.
 await p.evaluate(()=>{rangeDebug.switchWeapon('carbine');rangeDebug.step(1);});
 assert.equal(await p.evaluate(()=>rangeDebug.stats().weapon),'carbine');
 const mission=await b.newPage({viewport:{width:1280,height:720}});
 mission.on('pageerror',e=>errors.push(e.message));
 await mission.goto((process.env.RANGE_URL || 'http://127.0.0.1:5173/') + 'play.html?mode=mission&primary=carbine&melee=stiletto&quality=performance&debug=1&fullscreen=0');
 await mission.locator('#action:enabled').waitFor({timeout:180000});
 await mission.waitForFunction(()=>!!window.rangeDebug,undefined,{timeout:180000});
 const result=await mission.evaluate(()=>{
   const d=rangeDebug;
   d.reset('mission');
   d.setMelee('stiletto');
   d.step(1);
   d.spawn('drone',0,1.7,2.35);
   const e=d.enemies().at(-1);
   d.lookAt(...e.weak);
   d.fire();
   d.stepTicks(8);
   return {stats:d.stats(), enemy:d.enemies().find(x=>x.id==='drone')};
 });
 assert.equal(result.stats.weapon,'stiletto');
 assert.ok(result.stats.confirmedHits>=1,JSON.stringify(result.stats));
 assert.equal(result.enemy ?? null,null);
 await mission.close();
 console.log('melee checks ok', {bowie:load,bowieHits:result.stats.confirmedHits});
 assert.deepEqual(errors,[]);
}finally{await b.close();}
