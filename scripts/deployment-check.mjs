import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';

const base=process.env.RANGE_URL || 'http://127.0.0.1:5173/';
const out='artifacts/deployment';
await mkdir(out,{recursive:true});
for(const size of process.argv.slice(2).length?process.argv.slice(2):[6,12]){
  const browser=await chromium.launch({channel:'chromium',args:process.platform==='win32'?['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist']:[]});
  try {
    const page=await browser.newPage({viewport:{width:1280,height:720}});
    const errors=[];
    page.on('pageerror',e=>{console.error(e);errors.push(e.message)});
    page.on('console',m=>{if(m.type()==='error'){console.error(m.text());errors.push(m.text())}});
    await page.routeWebSocket('**/*',()=>{}); // isolate measurements from dev reloads
    const url=new URL('play.html',base);
    url.search=new URLSearchParams({mode:'battle',battleType:'tdm',battleSize:size,quality:'high',
      weather:'afterrain',light:'day',debug:1,fullscreen:0,sector:process.env.SECTOR || 'yard'});
    await page.goto(url.href);
    await page.waitForFunction(()=>!!window.rangeDebug,null,{timeout:240000});
    console.log(size,await page.evaluate(()=>performance.getEntriesByType('mark')
      .filter(m=>m.name.startsWith('range:load:')).map(m=>[m.name,Math.round(m.startTime)])));
    await page.locator('#action:enabled').click();
    await page.waitForFunction(()=>document.pointerLockElement && rangeDebug.getMatchState().countdown<=0);
    assert.equal(await page.evaluate(()=>rangeDebug.getMatchState().actors.length),2*size);
    await page.mouse.down();
    await page.waitForFunction(()=>rangeDebug.stats().burstShots>=3);
    await page.mouse.up();
    await page.keyboard.press('r');
    await page.waitForFunction(()=>rangeDebug.stats().reloadProgress>0);
    const before=await page.evaluate(()=>rangeDebug.stats());
    await page.waitForFunction(()=>rangeDebug.stats().reloadProgress===0);
    const after=await page.evaluate(()=>rangeDebug.stats());
    assert.equal(before.reserve+before.ammo,after.reserve+after.ammo);
    assert.ok(after.ammo>before.ammo);
    await page.keyboard.press('2');
    await page.waitForFunction(()=>rangeDebug.stats().weapon==='pistol');
    await page.screenshot({path:out+'/'+size+'-play.jpg'});
    for(let i=0;i<2;i++){
      const report=await page.evaluate(async()=>{
        const d=rangeDebug,groups={live:[],fall:[],replay:[],respawn:[]};
        const start=performance.now();
        let last=start,dead=false,revived=0,stage='live';
        while(performance.now()-start<18000){
          const now=await new Promise(requestAnimationFrame);
          if(now>last)groups[stage].push(now-last);
          last=now;
          const r=d.getReplayState(),alive=d.getMatchState().actors[0].alive;
          if(!dead && now-start>2500 && alive)d.forceKill(0);
          if(!alive)dead=true;
          if(dead && alive && !r.playing && !r.falling)revived ||= now;
          stage=r.falling?'fall':r.playing?'replay':revived?'respawn':'live';
          if(revived && now-revived>750)break;
        }
        return {shaders:d.stats().shaders,revived:!!revived,frames:Object.entries(groups).map(([phase,list])=>{
          list.sort((a,b)=>a-b);
          return [phase,list.length,Math.round(1000*list.length/list.reduce((a,b)=>a+b,0)),list[Math.floor(list.length*.99)],list.at(-1)];
        })};
      });
      console.log('phase, samples, FPS, p99, max',report);
      assert.ok(report.revived && report.frames.every(row=>row[1]>0));
    }
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
}
