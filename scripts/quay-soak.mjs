import {chromium} from 'playwright-core';
import {mkdir,writeFile} from 'node:fs/promises';
const dir=process.env.QUAY_OUTPUT || 'docs/quay';
await mkdir(dir,{recursive:true});
const b=await chromium.launch({channel:'chromium',args:[...(process.platform==='win32'?['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']:[]),'--disable-background-timer-throttling']});
const p=await b.newPage({viewport:{width:1280,height:720}});
const errors=[],samples=[];
p.on('pageerror',e=>{errors.push(String(e));console.error(e)});
p.on('console',m=>{if(m.type()==='error'||m.text().includes('failed')){errors.push(m.text());console.log(m.text())}});
try{
 await p.goto(new URL('play.html?mode=battle&battleSize=6&fullscreen=0&debug=1&weather=storm&quality=high&light=night&diagnostics=1',process.env.RANGE_URL||'http://127.0.0.1:5173/').href);
 await p.waitForFunction(()=>window.rangeDebug!==undefined||!document.querySelector('#load-error').hidden,null,{timeout:450000});
 if(!await p.evaluate(()=>!!window.rangeDebug))throw Error('Load failed');
 await p.locator('#action').click();
 await p.waitForFunction(()=>!!document.pointerLockElement);
 await p.evaluate(()=>document.addEventListener('webglcontextlost',()=>console.error('context lost during soak'),true));
 const gpu=await p.evaluate(()=>rangeDebug.getPerformanceStats().gpu);
 console.log('START',gpu,new Date());
 const start=Date.now();
 await p.evaluate(()=>{
   const d=rangeDebug,{renderer}=d.debugViewmodel(),gl=renderer.getContext();
   let last,cycle=-1,paused=false,mode,frames=0,max=0,slow=0,pauses=0,light=null;
   window.sample=()=>{
     const s=d.stats(),audio=d.getAudioState();
     const r={cycle,mode,pauses,frames,max,slow,light,gl:gl.getError(),lost:gl.isContextLost(),...renderer.info.memory,shaders:s.shaders,state:s.state,voices:audio.activeVoices,coast:audio.coastActive,audioError:audio.error,heap:performance.memory?.usedJSHeapSize};
     frames=max=slow=0;return r;
   };
   const begin=performance.now();
   requestAnimationFrame(function loop(t){
     const age=t-begin, n=Math.floor(age/26000), phase=age%26000;
     if(cycle!==n){
       cycle=n; mode=['battle','mission','training'][n%3];
       d.reset(mode,'normal',42);d.setWeather(['storm','afterrain','clear','overcast'][n%4]);paused=false;
     }
     if(phase>=11000&&phase<12700){
       if(!paused){d.pause();paused=true;pauses++}
     }else{
       if(paused){d.resume();paused=false}
       if(mode==='training' && phase<40 && d.stats().grounded)d.jump();
       d.move('KeyW',phase%4000<2000);d.move('KeyS',phase%4000>=2000);
       d.stepTicks(Math.min(5,Math.max(0,Math.floor(age*.06)-Math.floor(((last??t)-begin)*.06))));
       if(last){frames++;max=Math.max(max,t-last);if(t-last>50)slow++}
     }
     last=t;requestAnimationFrame(loop);
   });
 });
 do{
   await p.waitForTimeout(10000);
   const row={elapsed:Date.now()-start,...await p.evaluate(()=>sample())};samples.push(row);
   const jpg=await p.screenshot({type:'jpeg',quality:50});
   row.light=await p.evaluate(async data=>{
     const img=new Image();img.src='data:image/jpeg;base64,'+data;await img.decode();
     const c=document.createElement('canvas');c.width=32;c.height=18;
     const ctx=c.getContext('2d');
     ctx.drawImage(img,0,0,32,18);
     const pixels=ctx.getImageData(0,0,32,18).data;
     let light=0;for(let i=1;i<pixels.length;i+=4)light+=pixels[i]/576;return light;
   },jpg.toString('base64'));
   if(samples.length===1||row.light<4)await writeFile(dir+'/sample-'+row.elapsed+'.jpg',jpg);
   console.log(row.elapsed,row.mode,row.shaders,row.textures,row.geometries,row.light,row.gl,row.max);
   await writeFile(dir+'/soak.json',JSON.stringify({gpu,samples,errors},null,2));
 }while(Date.now()-start<900000);
 if(errors.length||samples.some(s=>s.lost||s.gl||!s.frames||s.light<4||s.audioError))throw Error('Review soak results');
}finally{await b.close()}
