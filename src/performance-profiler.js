// Poll asynchronous GPU timers from older frames. Disjoint samples are discarded.
export function createFrameProfiler(gl) {
  let ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const available = [], pending = [];
  let active, start, cpuMs=0, gpuMs=null;
  if(ext) for(let i=0;i<4;i++) available.push(gl.createQuery());
  return {
    restore(){
      available.length=pending.length=0;active=null;gpuMs=null;
      ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
      if(ext)for(let i=0;i<4;i++)available.push(gl.createQuery());
    },
    begin(){
      start=performance.now();
      if(!ext) return;
      const disjoint=gl.getParameter(ext.GPU_DISJOINT_EXT);
      if(disjoint) {
        gpuMs=null;
        available.push(...pending.splice(0));
      }
      while(pending.length && gl.getQueryParameter(pending[0],gl.QUERY_RESULT_AVAILABLE)){
        const q=pending.shift();
        gpuMs=gl.getQueryParameter(q,gl.QUERY_RESULT)*1e-6;
        available.push(q);
      }
      active=available.pop();
      if(active) gl.beginQuery(ext.TIME_ELAPSED_EXT,active);
    },
    end(){
      if(active){gl.endQuery(ext.TIME_ELAPSED_EXT);pending.push(active);active=null;}
      cpuMs=performance.now()-start;
    },
    supported: !!ext,
    get cpuMs(){return cpuMs;}, get gpuMs(){return gpuMs;},
    dispose(){for(const q of [...available,...pending]) gl.deleteQuery(q);}
  };
}
