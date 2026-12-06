import {chromium} from 'playwright-core';
import {mkdir} from 'node:fs/promises';
const base = process.env.RANGE_URL || 'http://127.0.0.1:5173/';
const tag = process.argv[2] || 'before';
await mkdir('artifacts/melee-grip', {recursive:true});
const b = await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']});
const p = await b.newPage({viewport:{width:1400,height:900},deviceScaleFactor:1});
p.on('pageerror', e => console.log('PAGEERROR', e.message));
p.on('console', m => { if (m.type()==='error') console.log('CONSOLE', m.text()); });
await p.goto(base + 'weapon-viewer.html');
await p.waitForFunction(()=>window.viewer?.ready, undefined, {timeout:90000});
await p.waitForTimeout(600);
for (const id of ['knife','stiletto','bowie']) {
  await p.evaluate(w=>window.viewer.weapon(w), id);
  await p.waitForTimeout(200);
  for (const v of ['side','gripR','top','front']) {
    await p.evaluate(v=>window.viewer.view(v), v);
    await p.waitForTimeout(220);
    await p.screenshot({path:'artifacts/melee-grip/'+tag+'-'+id+'-'+v+'.png'});
  }
  for (const strike of [.35,.65]) {
    await p.evaluate(s=>{window.viewer.set({strike:s});window.viewer.view('side');}, strike);
    await p.waitForTimeout(220);
    await p.screenshot({path:'artifacts/melee-grip/'+tag+'-'+id+'-strike'+Math.round(strike*100)+'.png'});
  }
  await p.evaluate(()=>window.viewer.set({strike:0}));
}
console.log('melee shots done');
await b.close();
