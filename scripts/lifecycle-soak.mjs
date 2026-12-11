import {chromium} from 'playwright-core';
import {writeFile,mkdir} from 'node:fs/promises';
const browser=await chromium.launch({headless:true,args:['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist']});
const page=await browser.newPage({viewport:{width:1280,height:720}});const errors=[];
page.on('console',m=>{if(m.type()==='error' || m.type()==='warning')console.log('BROWSER',m.text());});
page.on('pageerror',e=>{errors.push(String(e));console.log('ERROR',String(e));});
try {
 await page.goto('http://127.0.0.1:5173/play.html?debug=1&diagnostics=1&mode=battle&battleSize=6&quality=high&fullscreen=0');
 await page.waitForFunction(()=>!!window.rangeDebug,null,{timeout:180000});
 console.log('LOADED',await page.evaluate(()=>rangeDebug.getPerformanceStats()));
 await page.evaluate(()=>{rangeDebug.startBattle('normal',42);rangeDebug.step(3.2);});
 const start=Date.now(),samples=[];
 for(let i=0;Date.now()-start<Number(process.env.SOAK_MS ?? 600000);i++) {
  await page.evaluate(i=>{if(rangeDebug.stats().state==='finished')rangeDebug.startBattle('normal',42);rangeDebug.resume();rangeDebug.step(.2);if(i%8===0){rangeDebug.stageEncounter();rangeDebug.fireButton(true);}if(i%16===0)rangeDebug.reload();if(i%100===0){const e=rangeDebug.stageEncounter();if(e)rangeDebug.damageActor(e.id,0,999);}if(i%160===80)rangeDebug.forceKill(0);},i);
  if(i%100===0){const s=await page.evaluate(()=>rangeDebug.stats());samples.push({time:Date.now()-start,...s});console.log('SAMPLE',i,s.shaders,s.state,s.calls);}
  if(i%60===0)await page.keyboard.press('KeyG');
  if(i%150===0)await page.setViewportSize({width:i%300===0?1366:1280,height:720});
  await page.waitForTimeout(200);
 }
 const report=await page.evaluate(()=>rangeDiagnostics.report(false));
 await mkdir('docs/performance',{recursive:true});await writeFile(process.env.SOAK_MS?'docs/performance/lifecycle-short.json':'docs/performance/lifecycle-soak.json',JSON.stringify({elapsed:Date.now()-start,samples,errors,report},null,2));
 console.log('SOAK_COMPLETE',errors.length);
 if(errors.length)throw Error('Browser page errors');
 if(new Set(samples.map(s=>s.shaders)).size!==1)throw Error('Shader count grew during soak');
 if(report.frames.some(f=>f.errors.length))throw Error('WebGL errors during soak');
 // Exercise real driver context lifecycle after sustained combat.
 await page.evaluate(()=>{const gl=rangeDebug.debugViewmodel().renderer.getContext();window.lose=gl.getExtension('WEBGL_lose_context');lose.loseContext();});
 await page.waitForTimeout(500);
 console.log('LOST',await page.getByText('正在恢复图形设备',{exact:true}).isVisible());
 await page.evaluate(()=>lose.restoreContext());
 await page.waitForTimeout(6000);
 const restored=await page.evaluate(()=>rangeDiagnostics.report(false).events.slice(-8));
 console.log('RESTORED',restored);
 if(!restored.some(e=>e.type==='resources-rebuilt'))throw Error('Context restore failed');
 // Repeat loss with an intentionally incomplete framebuffer to test the failure UI.
 await page.evaluate(()=>{const gl=rangeDebug.debugViewmodel().renderer.getContext();gl.checkFramebufferStatus=()=>0;lose.loseContext();});
 await page.waitForTimeout(300);await page.evaluate(()=>lose.restoreContext());await page.waitForTimeout(5000);
 if(!await page.getByText('降低特效重试',{exact:true}).isVisible())throw Error('Missing recovery retry');
 await writeFile('docs/performance/lifecycle-recovery.json',JSON.stringify(await page.evaluate(()=>rangeDiagnostics.report(false)),null,2));
 console.log('RECOVERY_TESTS_COMPLETE');
} finally {await browser.close();}

