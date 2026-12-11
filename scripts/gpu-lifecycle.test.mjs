import test from 'node:test';
import assert from 'node:assert/strict';
import {waitForGpuFence,createLatestQueue} from '../src/gpu-lifecycle.js';
for(const reason of ['timeout','wait-failed','context-lost','complete'])test('fence cleanup: '+reason,async()=>{
 let time=0,deleted=0,polls=0;
 const gl={WAIT_FAILED:1,ALREADY_SIGNALED:2,CONDITION_SATISFIED:3,isContextLost:()=>reason==='context-lost',getError:()=>0,
 clientWaitSync(f,flags,timeout){assert.equal(timeout,0);polls++;return reason==='wait-failed'?1:reason==='complete'?2:0;},deleteSync(){deleted++;}};
 const r=await waitForGpuFence(gl,{}, {timeoutMs:30,maxPolls:5,now:()=>time,yieldTask:async()=>{time+=10;}});
 assert.equal(r.reason,reason);assert.equal(deleted,1);assert.ok(polls<=5);assert.ok(time<=30);
});
test('death burst coalesces pending clip tasks',()=>{
 const scheduled=[];const q=createLatestQueue(fn=>scheduled.push(fn));let built=0;
 for(let i=0;i<10000;i++)q.submit(()=>built=i);
 assert.equal(scheduled.length,1);assert.ok(q.size<=2);scheduled.shift()();assert.equal(built,9999);assert.equal(q.size,0);
});
import {createRenderDiagnostics} from '../src/render-diagnostics.js';
test('context diagnostics always prevent default and retain bounded records without URL opt-in',()=>{
 const handlers=new Map();let prevented=0;
 const renderer={getContext:()=>({NO_ERROR:0,getError:()=>0}),domElement:{addEventListener(n,fn){handlers.set(n,fn);},removeEventListener(n){handlers.delete(n);}},info:{programs:[],render:{calls:1,triangles:2}}};
 const d=createRenderDiagnostics(renderer,{cpuMs:3,gpuMs:4},()=>({scale:1,effects:{bloom:true}}));
 handlers.get('webglcontextlost')({preventDefault(){prevented++;},statusMessage:'driver reset'});
 handlers.get('webglcontextrestored')();
 assert.equal(prevented,1);assert.equal(d.report(false).contextLost,1);assert.equal(d.report(false).contextRestored,1);
 for(let i=0;i<10000;i++)d.record({type:'fatal',i});
 const events=d.report(false).events;assert.equal(events.length,3600);assert.equal(events[0].i,6400);assert.equal(events.at(-1).i,9999);
 d.start('frames');for(let i=0;i<4000;i++)d.frame(i);
 assert.equal(d.report().frames.length,3600);d.dispose();assert.equal(handlers.size,0);
});
test('fence poll cap also bounds a clock that never advances',async()=>{
 let polls=0,deleted=0;
 const gl={isContextLost:()=>false,getError:()=>0,clientWaitSync:()=>{polls++;return 0;},deleteSync:()=>deleted++,WAIT_FAILED:1,ALREADY_SIGNALED:2,CONDITION_SATISFIED:3};
 const r=await waitForGpuFence(gl,{}, {now:()=>0,maxPolls:7,yieldTask:async()=>{}});
 assert.equal(r.reason,'timeout');assert.equal(polls,7);assert.equal(deleted,1);
});
