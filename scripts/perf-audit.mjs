import {chromium} from 'playwright-core';
import {mkdir,writeFile} from 'node:fs/promises';
const browser=await chromium.launch({headless:false,args:['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist']});
try {
const p=await browser.newPage({viewport:{width:1440,height:900}});
const errors=[];p.on('pageerror',e=>errors.push(e.message));
await p.goto((process.env.RANGE_URL||'http://127.0.0.1:5175/')+'play.html?debug=1&mode=battle&battleSize=6&quality=high&fullscreen=0');
await p.locator('#action:enabled').waitFor({timeout:300000});
await p.waitForFunction(()=>!!window.rangeDebug,null,{timeout:300000});
await p.bringToFront();await p.locator('#action').click();
await p.waitForFunction(()=>rangeDebug.stats().state==='playing',null,{timeout:15000});
console.log('PLAYING');await p.waitForTimeout(4000);
const c=await p.context().newCDPSession(p);await c.send('Profiler.enable');await c.send('Performance.enable');await c.send('Profiler.start');const a=await c.send('Performance.getMetrics');await p.waitForTimeout(6000);const z=await c.send('Performance.getMetrics');const {profile}=await c.send('Profiler.stop');
const count=new Map();for(const id of profile.samples||[])count.set(id,(count.get(id)||0)+1);
const result={stats:await p.evaluate(()=>({perf:rangeDebug.getPerformanceStats(),state:rangeDebug.stats().state,time:rangeDebug.getMatchState().time})),metrics:z.metrics.filter(x=>/Duration|Count/.test(x.name)).map(x=>({name:x.name,delta:x.value-(a.metrics.find(y=>y.name===x.name)?.value||0)})),profile:profile.nodes.map(n=>({fn:n.callFrame.functionName,url:n.callFrame.url.split('/').at(-1),line:n.callFrame.lineNumber+1,n:count.get(n.id)||0})).sort((a,b)=>b.n-a.n).slice(0,25),errors};
await mkdir('docs/performance',{recursive:true});
await writeFile('docs/performance/cpu-optimized.json',JSON.stringify(result,null,2));
console.log(JSON.stringify(result,null,2));
await p.screenshot({path:'docs/performance/cpu-optimized.png'});
await p.keyboard.press('KeyW');await p.mouse.move(600,420);await p.mouse.click(600,420);await p.keyboard.press('KeyR');
await p.keyboard.press('Escape');await p.waitForTimeout(500);
result.paused=await p.evaluate(()=>rangeDebug.stats().state);
console.log(JSON.stringify(result,null,2));await writeFile('docs/performance/cpu-optimized.json',JSON.stringify(result,null,2));
}finally{await browser.close()}
