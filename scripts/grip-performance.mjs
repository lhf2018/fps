import {chromium} from 'playwright-core';
import {writeFile} from 'node:fs/promises';
const b=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling']});
const report=[];
try{for(const size of [6,12]){
 const p=await b.newPage({viewport:{width:1280,height:720}});p.on('pageerror',e=>console.error(e));
 await p.goto(`http://127.0.0.1:5173/play.html?mode=battle&battleSize=${size}&quality=performance&light=day&debug=1&fullscreen=0`);
 await p.locator('#action:enabled').waitFor({timeout:120000});
  await p.waitForFunction(()=>!!window.rangeDebug,undefined,{timeout:120000});
 await p.evaluate(()=>{rangeDebug.startBattle('normal',42);rangeDebug.stepTicks(2)});
 await p.waitForTimeout(2000);
 const result=await p.evaluate(()=>new Promise(resolve=>{
  const frames=[];let start,last;
  requestAnimationFrame(function tick(now){start??=now;if(last!==undefined)frames.push(now-last);last=now;
   if(now-start<20000 || frames.length<60){requestAnimationFrame(tick);return;}
   frames.sort((a,b)=>a-b);resolve({n:frames.length,p95:frames[Math.floor((frames.length-1)*.95)],stats:rangeDebug.stats(),navigation:rangeDebug.navigation()});
  });
 }));
 report.push({size,...result});await p.close();
}
await writeFile('artifacts/grip-route/performance.json',JSON.stringify(report,null,2));
console.log(JSON.stringify(report.map(({size,n,p95,stats})=>({size,n,p95,gpu:stats.gpu})),null,2));
}finally{await b.close()}
