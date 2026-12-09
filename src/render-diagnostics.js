// Opt-in only: no synchronous GPU readback or gl.finish in the measurement path.
export function createRenderDiagnostics(renderer, profiler, state, enabled = false) {
  const gl = renderer.getContext(), canvas = renderer.domElement;
  let recording = false, label = '', started = 0, initialPrograms = 0;
  let frames = [], events = [], longTasks = [], lost = 0, initialIds=new Set();
  const limit = 36000;
  const observer = typeof PerformanceObserver !== 'undefined' && PerformanceObserver.supportedEntryTypes?.includes('longtask')
    ? new PerformanceObserver(list => {
      if (recording) for (const e of list.getEntries()) if (e.startTime >= started)
        longTasks.push({ time: e.startTime, duration: e.duration });
    }) : null;
  const contextLost = e => { if (enabled) { lost++; events.push({type:'webglcontextlost',time:performance.now(),status:e.statusMessage}); } };
  canvas.addEventListener('webglcontextlost', contextLost);
  function setEnabled(value) {
    enabled = !!value;
    if (enabled) observer?.observe({type:'longtask',buffered:false});
    else { recording = false; observer?.disconnect(); }
  }
  const summary = values => {
    const sorted = values.filter(Number.isFinite).sort((a,b)=>a-b);
    return {p50:sorted[Math.floor((sorted.length-1)*.5)] ?? null,
      p95:sorted[Math.floor((sorted.length-1)*.95)] ?? null,max:sorted.at(-1) ?? null,
      over100:sorted.filter(x=>x>100).length};
  };
  setEnabled(enabled);
  return {
    setEnabled,
    start(name) { setEnabled(true); label=name; frames=[]; events=[]; longTasks=[]; lost=0;
      started=performance.now(); initialPrograms=renderer.info.programs.length; initialIds=new Set(renderer.info.programs.map(p=>p.id)); recording=true; },
    mark(type) { if(recording) events.push({type,time:performance.now(),programs:renderer.info.programs.length}); },
    frame(frameMs) {
      if(!enabled || !recording) return;
      const errors=[];
      for(let i=0;i<8;i++){const error=gl.getError();if(error===gl.NO_ERROR)break;errors.push(error);}
      if(frames.length<limit) frames.push({time:performance.now(),frameMs,cpuMs:profiler.cpuMs,gpuMs:profiler.gpuMs,
        calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,programs:renderer.info.programs.length,
        ...state(),errors});
    },
    report(stop = true) {
      if(stop) recording=false;
      const finalPrograms=renderer.info.programs.length;
      return {label,started,ended:performance.now(),gpuTimerSupported:profiler.supported,
        frame:summary(frames.map(f=>f.frameMs)),cpu:summary(frames.map(f=>f.cpuMs)),
        gpu:summary(frames.map(f=>f.gpuMs)),initialPrograms,finalPrograms,shaderGrowth:finalPrograms-initialPrograms,
        newPrograms:renderer.info.programs.filter(p=>!initialIds.has(p.id)).map(p=>({name:p.name,key:p.cacheKey})),
        contextLost:lost,longTasks,events,frames};
    },
    dispose(){observer?.disconnect();canvas.removeEventListener('webglcontextlost',contextLost);},
  };
}
