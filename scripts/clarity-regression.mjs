import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({headless:true,args:['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist']});
try{
 const page=await browser.newPage({viewport:{width:1280,height:720}});const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.goto('http://127.0.0.1:5173/play.html?debug=1&mode=battle&battleSize=6&quality=high&fullscreen=0');
 await page.waitForFunction(()=>!!window.rangeDebug,null,{timeout:180000});
 const result=await page.evaluate(()=>{
  rangeDebug.startBattle('normal',42);rangeDebug.step(3.2);
  let lane;
  outer:for(let z=-45;z<=5;z+=5)for(let x=-20;x<=20;x+=5){
   if(!rangeDebug.place(x,z))continue;
   try{const enemy=rangeDebug.stageEncounter(45);lane={x,z,enemy};break outer;}catch{}
  }
  if(!lane)throw Error('No clear 45m lane');
  const before={...rangeDebug.getBattleStats(),...rangeDebug.stats()};
  rangeDebug.fireButton(true);
  for(let i=0;i<15;i++){rangeDebug.stageEncounter(45);rangeDebug.step(.12);}
  rangeDebug.fireButton(false);
  return {lane,before:{hits:before.confirmedHits,damage:before.damage},after:{hits:rangeDebug.stats().confirmedHits,damage:rangeDebug.getBattleStats().damage},quality:rangeDebug.getPerformanceStats()};
 });
 const initialScale=await page.evaluate(()=>rangeDebug.getPerformanceStats().scale);
 for(let i=0;i<150;i++) {
  await page.evaluate(()=>{rangeDebug.resume();rangeDebug.step(.25);});
  await page.waitForTimeout(200);
 }
 const finalScale=await page.evaluate(()=>rangeDebug.getPerformanceStats().scale);
 assert.equal(finalScale,initialScale,'extended combat must preserve selected resolution');
 console.log('CLARITY',JSON.stringify({initialScale,finalScale}));
 console.log(JSON.stringify(result,null,2));assert.ok(result.after.hits>result.before.hits);assert.ok(result.after.damage>result.before.damage);assert.deepEqual(errors,[]);
}finally{await browser.close();}
