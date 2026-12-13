import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

// Run against the local Vite dev server. Use the actual movement loop so
// changes to radius, step height and jump clearance exercise the same map.
const browser = await chromium.launch({ headless:true, args:['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({viewport:{width:640,height:360}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',msg=>{if(msg.type()==='error') errors.push(msg.text());});
  const url=new URL('play.html',process.env.RANGE_URL || 'http://127.0.0.1:5173/');
  url.search='?mode=battle&debug=1&quality=performance&light=day&fullscreen=0';
  await page.goto(url.href);
  await page.waitForFunction(()=>!!window.rangeDebug,null,{timeout:240000});
  await page.locator('#action:enabled').click({timeout:150000});
  const checks=await page.evaluate(()=>{
    const d=window.rangeDebug;
    // Isolate static scenery from roaming bots and mode-specific cover.
    d.reset('training');
    const results=[];
    function check(name,ok,value) {results.push({name,ok,value});}
    for(const [name,x,z] of [
      ['west wall',-26.6,-30.2],['west shutter',-18,-25.12],
      ['east shutter',18,-28.31],['loading bumper',-12.89,-22.7],
      ['office door',17.35,6.24],['office sill',21.57,4],
      ['shed column',-19.32,4.02],['workbench',-22,.46],
      ['cabinet',-20.18,.44],['pump base',32.24,-40],
      ['pump header',34.3,-38.09],['east stair rail',29.55,-3.8],
    ]) check(name,!d.place(x,z),[x,z]);
    function walk(name,x,z,ticks,test,jump=false) {
      if(!d.place(x,z)) {check(name,false,'start occupied');return;}
      d.lookAt(x,1.7,z-4);
      if(jump) d.jump();
      else d.move('KeyW',true);
      d.stepTicks(ticks);
      d.move('KeyW',false);
      const {position,feet}=d.stats();
      check(name,test(position[2],feet),[position[2],feet]);
    }
    // Bench front = 2 - 1.54 + .94/2. Allow one 60 Hz movement step.
    const benchStop=2-1.54+.94/2+.30;
    walk('enter shed and stop at bench',-22,5,62,z=>z>=benchStop && z<benchStop+5/60);
    walk('office awning clearance',17.35,6.46,15,(_,h)=>h>.49 && h<.61,true);
    walk('cross former seawall',0,-39,44,z=>z< -42);
    walk('climb inspection deck',31,-2,83,(z,h)=>z< -8 && Math.abs(h-2.16)<.01);
    d.move('KeyW',true);
    d.stepTicks(170);
    d.move('KeyW',false);
    const descent=d.stats();
    check('descend north stairs',descent.position[2]< -22 && descent.feet===0,descent.position);
    walk('stop at pump pipe',34.3,-36,40,z=>z> -37.68 && z< -37.54);
    check('warehouse west exit',d.place(-24.9,-37),null);
    check('office west exit',d.place(20.06,-4.2),null);
    walk('warehouse open shutter',-20,-32,60,z=>z< -36.8);
    walk('warehouse entry turn',-20,-32,34,z=>z< -34.7);
    d.move('KeyD',true);
    d.stepTicks(47);
    d.move('KeyD',false);
    check('warehouse stair access',d.stats().position[0]>-16.3,d.stats().position);
    d.move('KeyW',true);
    d.stepTicks(52);
    d.move('KeyW',false);
    const mezz=d.stats();
    check('warehouse mezzanine',mezz.position[2]< -39 && Math.abs(mezz.feet-2.88)<.01,mezz.position);
    walk('office lobby',23,.25,44,z=>z< -3.3);
    walk('office landing',25,-1.22,68,(z,h)=>z< -6.7 && Math.abs(h-2.88)<.01);
    d.move('KeyS',true);
    d.stepTicks(68);
    d.move('KeyS',false);
    check('return to lobby',d.stats().feet===0,d.stats().position);
    d.startBattle();
    check('battle shed aisle',d.place(-22,3),null);
    check('battle shed wall',!d.place(-22,0),null);
    d.place(-20,9);
    d.lookAt(-22,1.6,2);
    d.stepTicks(1);
    return results;
  });
  console.table(checks);
  if(process.env.DOCK_SCREENSHOT) await page.screenshot({path:process.env.DOCK_SCREENSHOT,timeout:120000});
  assert.deepEqual(checks.filter(c=>!c.ok),[]);
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
}
