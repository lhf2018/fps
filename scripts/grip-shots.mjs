import {chromium} from 'playwright-core';
import {mkdir} from 'node:fs/promises';
await mkdir('artifacts/grips',{recursive:true});
const tag = process.argv[2] || 'x';
const b=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']});
const p=await b.newPage({viewport:{width:1400,height:900},deviceScaleFactor:1});
p.on('pageerror',e=>console.log('PAGEERROR',e.message));
p.on('console',m=>{if(m.type()==='error')console.log('CONSOLE',m.text());});
p.on('framenavigated',f=>{ if(f===p.mainFrame()) console.log('NAV', f.url()); });
await p.goto('http://127.0.0.1:5173/weapon-viewer.html');
await p.waitForFunction(()=>window.viewer?.ready,undefined,{timeout:90000});
await p.waitForTimeout(800);
for (const id of ['carbine','m4a1','l96','shotgun','smg','pistol']) {
  try {
    await p.evaluate(w=>window.viewer.weapon(w), id);
  } catch (e) { console.log('WEAPON FAIL', id, e.message); break; }
  await p.waitForTimeout(300);
  for (const v of ['side','gripR','gripL']) {
    try { await p.evaluate(v=>window.viewer.view(v), v); }
    catch (e) { console.log('VIEW FAIL', id, v, e.message); await b.close(); process.exit(0); }
    await p.waitForTimeout(240);
    await p.screenshot({path:'artifacts/grips/'+tag+'-'+id+'-'+v+'.png'});
  }
}
console.log('done');
await b.close();
