import {chromium} from 'playwright-core';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const phase=process.env.PERF_PHASE || 'after';
const base=process.env.RANGE_URL || 'http://127.0.0.1:5173/';
const browser=await chromium.launch({headless:true,args:['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist']});
const cases=[['HIGH all','high',''],['HIGH no Bloom','high','&bloom=0'],
  ['HIGH no AO','high','&ssao=0'],['HIGH no Reflection','high','&reflection=0'],
  ['HIGH no Bloom AO','high','&bloom=0&ssao=0'],['ULTRA 4x','ultra','&msaa=4']];
const sizes=process.env.PERF_QUICK ? [[1920,1080]] : [[1920,1080],[3840,2160]];
let results=[];
if(process.env.PERF_CASE)try {results=JSON.parse(await readFile(`docs/performance/${phase}.json`,'utf8'));}catch{}

try {
  for(const [width,height] of sizes) for(const [name,quality,flags] of cases.filter(c=>!process.env.PERF_CASE || c[0]===process.env.PERF_CASE)) {
    const page=await browser.newPage({viewport:{width,height}}), errors=[];
    page.on('pageerror',e=>errors.push(String(e)));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    const start=Date.now();
    await page.goto(`${base}play.html?debug=1&diagnostics=1&mode=battle&battleType=tdm&battleSize=6&fullscreen=0&quality=${quality}${flags}`);
    try {await page.waitForFunction(()=>!!window.rangeDebug,null,{timeout:300000});} catch(e){console.error(errors);throw e;}
    const loadMs=Date.now()-start;
    const hardware=await page.evaluate(()=>rangeDebug.getPerformanceStats());
    console.log(phase,name,width,height,'loaded',Date.now()-start,hardware.gpu);
    if(quality==='ultra')assert.equal(hardware.msaa ?? (await page.evaluate(()=>rangeDebug.stats())).msaa,4,'ULTRA explicit 4x must reach settings');
    await page.evaluate(()=>{rangeDebug.startBattle('normal',42);rangeDebug.step(3.2);rangeDiagnostics.start('idle');});
    await page.waitForTimeout(4000);
    const idle=await page.evaluate(()=>rangeDiagnostics.report());
    await page.evaluate(()=>{rangeDiagnostics.start('30 visible shots');rangeDiagnostics.mark('first-enemy');rangeDebug.stageEncounter();rangeDebug.fireButton(true);});
    const before=await page.evaluate(()=>({shots:rangeDebug.stats().shots,hits:rangeDebug.stats().confirmedHits,kills:rangeDebug.getBattleStats().kills}));
    for(let i=0;i<30;i++) {
      if(i===0)await page.evaluate(()=>{rangeDebug.fireButton(true);rangeDiagnostics.mark('first-hit');});
      await page.evaluate(()=>rangeDebug.step(.14));
      await page.waitForTimeout(100);
    }
    await page.evaluate(()=>rangeDebug.fireButton(false));
    const after=await page.evaluate(()=>({shots:rangeDebug.stats().shots,hits:rangeDebug.stats().confirmedHits,kills:rangeDebug.getBattleStats().kills}));
    await page.waitForTimeout(500);
    const combat=await page.evaluate(()=>rangeDiagnostics.report());
    await page.evaluate(()=>{rangeDiagnostics.start('enemy death');const e=rangeDebug.stageEncounter();rangeDebug.damageActor(e.id,0,999);rangeDiagnostics.mark('first-death');rangeDebug.step(.2);});
    await page.waitForTimeout(1200);
    const death=await page.evaluate(()=>rangeDiagnostics.report());
    await page.evaluate(()=>{rangeDiagnostics.start('killcam');rangeDebug.forceKill(0);rangeDebug.step(.1);});
    await page.waitForFunction(()=>rangeDebug.getReplayState().playing,null,{timeout:30000});
    await page.evaluate(()=>rangeDiagnostics.mark('killcam-enter'));
    await page.waitForTimeout(2000);
    const killcam=await page.evaluate(()=>rangeDiagnostics.report());
    const result={phase,name,width,height,loadMs,hardware,before,after,idle,combat,death,killcam,errors};
    results=results.filter(r=>!(r.name===name&&r.width===width&&r.height===height));results.push(result);
    await mkdir('docs/performance',{recursive:true});
    await writeFile(`docs/performance/${phase}.json`,JSON.stringify(results,null,2));
    console.log(JSON.stringify({name,width,height,combat:combat.frame,shaders:combat.shaderGrowth,long:combat.longTasks.map(t=>t.duration),errors}));
    assert.ok(after.shots-before.shots>=30,'30 real player shots');
    assert.ok(after.hits>before.hits,'visible enemy must take pellet hits');
    assert.ok(after.kills>before.kills,'player must kill through shooting');
    if(phase==='after') for(const report of [idle,combat,death,killcam]) {
      assert.equal(report.shaderGrowth,0,`${name} ${report.label} shader growth`);
      assert.equal(report.contextLost,0);
      assert.ok(report.frames.every(f=>f.errors.length===0),'WebGL errors');
      assert.ok(report.longTasks.every(t=>t.duration<=500),'combat long task >500ms');
    }
    assert.deepEqual(errors,[]);
    await page.close();
  }
} finally {await browser.close();}
