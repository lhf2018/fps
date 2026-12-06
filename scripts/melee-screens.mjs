
import {chromium} from 'playwright-core';
import {mkdir} from 'node:fs/promises';
await mkdir('artifacts',{recursive:true});
const b=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']});
const p=await b.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1});
p.on('pageerror',e=>console.log('PAGEERROR',e.message));
p.on('console',m=>{if(m.type()==='error')console.log('CONSOLE',m.text());});
await p.goto((process.env.RANGE_URL || 'http://127.0.0.1:5173/') + 'play.html?mode=mission&primary=carbine&melee=knife&quality=performance&debug=1&fullscreen=0');
await p.locator('#action:enabled').waitFor({timeout:180000});
await p.waitForFunction(()=>!!window.rangeDebug,undefined,{timeout:180000});
for(const id of ['knife','stiletto','bowie']){
 await p.evaluate(id=>{rangeDebug.reset('mission');rangeDebug.setMelee(id);rangeDebug.stepTicks(30);rangeDebug.lookAt(0,1.3,-3);rangeDebug.stepTicks(2);},id);
 await p.screenshot({path:'artifacts/melee-'+id+'-hip.png'});
 await p.evaluate(()=>{rangeDebug.fire();rangeDebug.stepTicks(10);});
 await p.screenshot({path:'artifacts/melee-'+id+'-strike.png'});
 console.log(id, await p.evaluate(()=>{const s=rangeDebug.stats();return JSON.stringify({weapon:s.weapon,phase:s.phase,visible:s.weaponVisible});}));
}
await p.evaluate(()=>{rangeDebug.reset('mission');rangeDebug.stepTicks(2);});
await p.screenshot({path:'artifacts/melee-return-carbine.png'});
await b.close();
