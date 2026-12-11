export async function waitForGpuFence(gl, fence, {timeoutMs=3000,maxPolls=240,now=()=>performance.now(),yieldTask=()=>new Promise(r=>setTimeout(r,16)),record=()=>{}}={}) {
  const started=now(),deadline=started+Math.max(0,timeoutMs);let polls=0,reason='timeout';
  try {
    if(!fence) reason='missing-fence';
    else while(polls<maxPolls && now()<deadline) {
      if(gl.isContextLost()){reason='context-lost';break;}
      const status=gl.clientWaitSync(fence,0,0);polls++;
      if(status===gl.WAIT_FAILED){reason='wait-failed';break;}
      if(status===gl.ALREADY_SIGNALED || status===gl.CONDITION_SATISFIED){reason='complete';break;}
      await yieldTask();
    }
  } catch {reason='wait-exception';} finally {if(fence)gl.deleteSync(fence);}
  const result={type:'gpu-fence',reason,degraded:reason!=='complete',timeout:reason==='timeout',polls,elapsed:now()-started,error:gl.getError(),contextLost:gl.isContextLost()};
  record(result);return result;
}

// A single pending task replaces obsolete work; no unbounded death-task backlog.
export function createLatestQueue(schedule=fn=>setTimeout(fn,0)) {
  let pending=null,running=false;
  const drain=()=>{const task=pending;pending=null;try{if(task)task();}finally{if(pending)schedule(drain);else running=false;}};
  return {submit(task){pending=task;if(!running){running=true;schedule(drain);}},get size(){return Number(running)+Number(!!pending);}};
}
