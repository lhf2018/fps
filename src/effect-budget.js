export function renderHeadroom({p95,cpuMs,gpuMs}) {
  // A 60Hz display cannot report <15ms animation intervals. Use measured work
  // as well as pacing so recovery also works on vsync-limited displays.
  return p95<17.5 && cpuMs<12 && (gpuMs == null || gpuMs<12);
}

export function createEffectBudget(initial, setEffect) {
  const order=['bloom','reflection','ao','grade'];
  const disabled=[];
  let slow=0,fast=0,lastChange=-Infinity;
  return {
    update(now, sample) {
      slow=sample.p95>24 ? slow+1 : 0;
      fast=renderHeadroom(sample) ? fast+1 : 0;
      if(slow>=2 && now-lastChange>=2000) {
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
