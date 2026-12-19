import { chromium } from 'playwright-core';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const out=process.env.QUAY_OUTPUT || 'docs/quay/modes';
const base=process.env.RANGE_URL || 'http://127.0.0.1:5173/';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chromium',args:process.platform==='win32'?
  ['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']:[]});
const results=[],errors=[];
try {
  for (const key of (process.argv[2]||'control,survival,chapter,fxaa,msaa2,msaa4').split(',')){
    const samples={fxaa:0,msaa2:2,msaa4:4}[key];
    const aa=samples!==undefined;
    const p=await browser.newPage({viewport:aa?{width:1920,height:1080}:{width:1280,height:720}});
    p.on('pageerror',e=>errors.push(String(e)));
    p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
    try {
      await p.addInitScript(()=>{
        let n=1729;
        Math.random=()=>((n=Math.imul(1664525,n)+1013904223>>>0)/4294967296);
        document.addEventListener('webglcontextlost',()=>console.error('context lost'),true);
      });
      const mode=aa?'training':'battle';
      const extra=aa?'&msaa='+samples:'&battleType='+key+'&battleSize=3';
      const t=Date.now();
      await p.goto(new URL('play.html?debug=1&mode='+mode+extra+'&fullscreen=0&light=day&weather=clear&quality=high',base).href);
      await p.locator('#action:enabled').click({timeout:480000});
      await p.waitForFunction(()=>document.pointerLockElement && rangeDebug.stats().state==='playing');
      const loadMs=Date.now()-t;
      const a=await p.evaluate(mode=>{
        const d=rangeDebug;
        d.reset(mode,'normal',42);
        if(mode==='training'){d.place(0,3);d.lookAt(0,1.5,-12);d.step(.5)}
        else {
          // Keep the spawn camera for the HUD shots. Walking straight ahead
          // for the whole interval would fill the view with the first barrier.
          d.step(2.2);
        }
        const m=d.getMatchState(),s=d.getPerformanceStats();
        return {rule:m?.rule,time:m?.time,actors:m?.actors.length,quality:s.quality,scale:s.scale,msaa:s.msaa,fxaa:s.effects.fxaa,gpu:s.gpu};
      },mode);
      console.log(key,loadMs,JSON.stringify(a));
      await p.waitForTimeout(1300);
      await p.screenshot({path:out+'/'+key+'.jpg',quality:96});
      if(!aa){
        assert.equal(a.rule,key);
        assert.ok(a.time>2);
        if(key==='control'){
          for(const preset of ['minimal','immersive','competitive']){
            await p.locator('#range [data-opt=preset]').evaluate((el,value)=>{
              el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));
            },preset);
            assert.equal(await p.locator('body').getAttribute('data-hud'),preset);
            const radar=await p.locator('.battle-radar').first().isVisible();
            assert.equal(radar,preset!=='minimal');
            await p.waitForTimeout(300);
            await p.screenshot({path:out+'/'+preset+'.jpg',quality:90});
          }
        }
      }else{
        assert.equal(a.msaa,samples);
        assert.equal(a.fxaa,!samples);
        const timing=await p.evaluate(()=>new Promise(resolve=>{
          let first,last,i=0;
          const intervals=[],gpu=[],cpu=[];
          const d=rangeDebug;
          requestAnimationFrame(function tick(t){
            first??=t;
            if(last!==undefined)intervals.push(t-last);
            last=t;
            const x=Math.sin(i++*.021)*2;
            d.lookAt(x,1.5,-12);
            d.stepTicks();
            const s=d.stats();
            if(Number.isFinite(s.gpuMs))gpu.push(s.gpuMs);
            if(Number.isFinite(s.cpuMs))cpu.push(s.cpuMs);
            if(t-first<5500)return requestAnimationFrame(tick);
            const at=(arr,k)=>arr.sort((a,b)=>a-b)[Math.floor(k*arr.length)]??null;
            resolve({frames:intervals.length,fps:1000*intervals.length/(t-first),p95:at(intervals,.95),gpuMs:at(gpu,.5),cpuMs:at(cpu,.5)});
          });
        }));
        Object.assign(a,timing);
        console.log(key,timing);
      }
      results.push({key,loadMs,...a});
    } catch(error) {
      console.error(key,error);
      errors.push(key+' '+error.message);
    } finally {
      await writeFile(out+'/results.json',JSON.stringify({results,errors},null,2));
      await p.close();
    }
  }
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
}
