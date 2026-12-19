import {chromium} from 'playwright-core';
import {mkdir, writeFile} from 'node:fs/promises';
const out=process.env.QUAY_OUTPUT || 'docs/quay/'+(process.argv[2]||'after');
await mkdir(out,{recursive:true});
const b=await chromium.launch({channel:'chromium',args:[...(process.platform==='win32'?['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']:[]),'--disable-background-timer-throttling']});
const results=[], errors=[];
const holdUntil=Number(process.env.QUAY_START||0);
try {
for(const [light,weather,size=0] of [['day','clear'],['night','storm'],['dusk','clear'],['night','clear'],['day','clear',6],['day','clear',12],...(process.argv[2]?.startsWith('before')?[]:[['day','overcast'],['day','afterrain']])]){
 if(process.argv[3] && !process.argv[3].split(',').includes(light+weather+size))continue; const mode=size?'battle':'training';
 const p=await b.newPage({viewport:{width:1920,height:1080}});
 await p.addInitScript(()=>document.addEventListener('webglcontextlost',()=>console.error('context lost'),true));
 p.on('console',m=>{if(m.text().includes('failed'))console.log(m.text())}); p.on('pageerror',e=>{console.error(e);errors.push(String(e))});
 p.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text())}});
 await p.addInitScript(()=>{let n=1729; Math.random=()=>((n=Math.imul(1664525,n)+1013904223>>>0)/4294967296)});
 const started=Date.now();
 await p.goto(new URL('play.html?debug=1&fullscreen=0&quality=high&mode='+mode+'&light='+light+'&weather='+weather+'&battleSize='+(size||6),process.env.RANGE_URL||'http://127.0.0.1:5173/').href);
 await p.locator('#action:enabled').waitFor({timeout:420000});
 const loadMs=Date.now()-started;
 await p.evaluate(async()=>{
   const {RangeAudio}=await import('/src/synth-audio.js');
   window.events={steps:0,rain:0,thunder:0};
   for(const [key,k] of [['play','steps'],['startRain','rain'],['thunder','thunder']]){
     const fn=RangeAudio.prototype[key];
     RangeAudio.prototype[key]=function(...a){if(key!=='play'||a[0].startsWith('step-'))events[k]++;return fn.apply(this,a)};
   }
 });
 await p.locator('#action').click();
 await p.waitForFunction(()=>!!document.pointerLockElement&&rangeDebug.stats().state==='playing');
 const r=await p.evaluate(({mode,size})=>{
   const d=rangeDebug;d.reset(mode,'normal',42);
   const perf=d.getPerformanceStats();
   if(perf.quality!=='HIGH' || perf.width!==1920 || perf.height!==1080)throw Error('Requested HIGH at native 1080p, got '+JSON.stringify(perf));
   const a={input:d.getInputState(),gpu:perf.gpu,actors:d.getScoreboard()?.length};
   if(!size){
     for(const sprint of [false,true]){
       d.reset();d.move('KeyW',true);d.move('ShiftLeft',sprint);events.steps=0;d.step(1);
       a[sprint?'sprint':'walk']={...events,pos:d.stats().position};
       d.move('KeyW',false);d.move('ShiftLeft',false);
     }
     d.reset();d.place(0,-1);d.step(2);a.outdoor={...d.presence(),surface:d.surfaceAt(0,-1),impacts:d.stats().waterImpacts};
     d.place(-20,-36);d.step(.5);a.hall={...d.presence(),surface:d.surfaceAt(-20,-36)};
     d.reset();
   }
   d.step(size?2:.3);return a;
 },{mode,size});
 r.loadMs=loadMs;
 console.log(light,weather,size,JSON.stringify(r));
 if(!size && process.argv[2]!=='before'){
   const d=await p.evaluate(()=>rangeDebug.getAudioState());
   r.audio={rainActive:d.rainActive,coast:d.coastActive,error:d.error};
 }
 const shot=async(name,pose)=>{
   if(pose)await p.evaluate(([x,z,...at])=>{const d=rangeDebug;d.reset();if(!d.place(x,z))throw Error('bad pose '+x+' '+z);d.lookAt(...at);d.step(.5)},pose);
   await p.waitForTimeout(1200);await p.screenshot({path:out+'/'+name+'.jpg',quality:94});
 };
 if(!size){
   await shot(weather==='clear'?light:weather,[0,3,0,1.5,-12]);
   if(weather==='storm'){await shot('hall',[-20,-36,-22,1.7,-39]);await shot('wet',[0,2,-1,0,-2]);}
   if(weather==='clear'&&light==='day'){await shot('container',[-5.6,-4,-7.5,1.41,-5]);await shot('body',[0,3,0,0,2.78]);}
 }else await shot('team'+size);
 if(size||weather==='storm'||(weather==='clear'&&light==='day')){
   // When a soak is running on the same GPU, wait outside the measurement window.
   while(Date.now()<holdUntil)await p.waitForTimeout(Math.min(5000,holdUntil-Date.now()));
   await p.evaluate(mode=>{rangeDebug.reset(mode,'normal',42);rangeDebug.step(mode==='battle'?3:.2)},mode);
   await p.waitForTimeout(1400);
   r.metrics=await p.evaluate(size=>new Promise(resolve=>{
     const d=rangeDebug,frames=[],samples=[];let prev,start,dir=0,ticks=0;
     requestAnimationFrame(function frame(t){
       start??=t;
       if(prev!==undefined)frames.push(t-prev);prev=t;
       if(!size){let sign=Math.floor((t-start)/1300)%2?1:-1;if(dir!==sign){dir=sign;d.move('KeyW',dir<0);d.move('KeyS',dir>0)}}
       let next=Math.round((t-start)*.06);d.stepTicks(next-ticks);ticks=next;
       const {calls,triangles,shaders,scale,cpuMs,gpuMs,state}=d.stats();samples.push({calls,triangles,shaders,scale,cpuMs,gpuMs,state});
       if(t-start<7000)return requestAnimationFrame(frame);
       let fps=1000*frames.length/(t-start);frames.sort((a,b)=>a-b);
       const pct=q=>frames[Math.ceil(q*frames.length)-1];
       const med=k=>{const v=samples.map(a=>a[k]).filter(Number.isFinite).sort((a,b)=>a-b);return v[v.length>>1]??null};
       resolve({n:frames.length,fps,p50:pct(.5),p95:pct(.95),p99:pct(.99),...Object.fromEntries(['calls','triangles','shaders','scale','cpuMs','gpuMs'].map(k=>[k,med(k)])),state});
     })
   }),size);
   if(r.metrics.scale!==1 || r.metrics.state!=='playing')throw Error('Unusable benchmark');
   console.log(r.metrics);
 }
 results.push({light,weather,size,...r});await writeFile(out+'/results.json',JSON.stringify({results,errors},null,2));await p.close();
}
if(errors.length)throw Error('browser errors');
} finally {await b.close()}
