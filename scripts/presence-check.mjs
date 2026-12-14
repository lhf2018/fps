import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const base = process.env.RANGE_URL || 'http://127.0.0.1:5173/';
const output = 'artifacts/presence';
await mkdir(output, {recursive:true});
const browser = await chromium.launch({args:['--enable-unsafe-swiftshader']});
try {
  const page = await browser.newPage({viewport:{width:1080,height:620}});
  const errors=[];
  page.on('pageerror', error=>errors.push(error.message));
  page.on('console', msg=>{if(msg.type()==='error') errors.push(msg.text());});
  await page.goto(new URL('play.html?debug=1&mode=training&quality=medium&fullscreen=0&light=night&weather=storm',base).href);
  await page.locator('#action:enabled').click({timeout:300000});
  await page.waitForFunction(()=>!!document.pointerLockElement && rangeDebug.stats().state==='playing');
  async function capture(name,condition){
    await page.waitForFunction(condition,undefined,{timeout:60000});
    await page.screenshot({path:output+'/'+name+'.jpg'});
  }
  await page.evaluate(()=>{rangeDebug.reset(); rangeDebug.step(.1);});
  await capture('night',()=>rangeDebug.presence().shadow);
  const exposure=await page.evaluate(()=>rangeDebug.presence().exposure);
  await page.evaluate(()=>{rangeDebug.lookAt(0,0,3); rangeDebug.step(.05);});
  await capture('boots',()=>rangeDebug.presence().body);
  await page.evaluate(()=>{
    const d=rangeDebug;
    d.place(0,-1);
    d.lookAt(0,1.7,4);
    d.move('KeyW',true);
    d.step(.86);
    d.move('KeyW',false);
    d.lookAt(0,0,1.5);
    d.step(.02);
  });
  await capture('wet',()=>rangeDebug.presence().prints>0);
  assert.ok(await page.evaluate(()=>rangeDebug.place(-20,-36)));
  await page.evaluate(()=>rangeDebug.step(.4));
  await capture('hall',()=>rangeDebug.presence().sheltered && rangeDebug.presence().rain<1500);
  assert.ok(await page.evaluate(()=>rangeDebug.presence().exposure)>exposure);
  await page.evaluate(()=>rangeDebug.step(10));
  await page.waitForFunction(()=>rangeDebug.presence().prints===0);
  for(const mode of ['mission','battle']){
    await page.evaluate(m=>{rangeDebug.reset(m);rangeDebug.step(.2);},mode);
    await capture(mode,()=>!rangeDebug.presence().sheltered && rangeDebug.presence().rain>7000);
  }
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
}
