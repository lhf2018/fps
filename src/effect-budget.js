export function renderHeadroom({p95,cpuMs,gpuMs}) {
  // A 60Hz display cannot report <15ms animation intervals. Use measured work
  // as well as pacing so recovery also works on vsync-limited displays.
  return p95<22 && cpuMs<15 && (gpuMs == null || gpuMs<15);
}

export function createEffectBudget(initial, setEffect) {
  // When the GPU is the limit, dropping the most expensive fill pass helps first.
  // When the CPU is the limit the frame is dominated by draw submission, and the
  // puddle mirror is the only pass that doubles it - shed that before bloom, which
  // saves fill rate the CPU-bound frame never waits for.
  const gpuOrder=['reflection','bloom','ao','grade'];
  const cpuOrder=['reflection','bloom','ao','grade'];
  const disabled=[];
  let slow=0,fast=0,lastChange=-Infinity;
  return {
    update(now, sample) {
      slow=((sample.p95>24 && (sample.cpuMs>14 || sample.gpuMs>14)) || sample.cpuMs>20 || sample.gpuMs>20) ? slow+1 : 0;
      fast=renderHeadroom(sample) ? fast+1 : 0;
      if(slow>=2 && now-lastChange>=2000) {
        const cpuBound=sample.gpuMs!=null && sample.cpuMs>12 && sample.gpuMs<sample.cpuMs-3;
        const order=cpuBound ? cpuOrder : gpuOrder;
        const name=order.find(name=>initial[name] && !disabled.includes(name));
        if(name && setEffect(name,false)!==false) {
          disabled.push(name);lastChange=now;slow=fast=0;
          return {name,enabled:false};
        }
      }
      if(fast>=12 && disabled.length && now-lastChange>=20000) {
        const name=disabled.at(-1);
        if(setEffect(name,true)!==false) {
          disabled.pop();lastChange=now;slow=fast=0;
          return {name,enabled:true};
        }
      }
      return null;
    },
  };
}
