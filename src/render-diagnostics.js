class Ring {
  constructor(capacity=3600){this.capacity=capacity;this.slots=new Array(capacity);this.count=0;this.cursor=0;}
  push(item){this.slots[this.cursor]=item;this.cursor=(this.cursor+1)%this.capacity;this.count=Math.min(this.capacity,this.count+1);}
  get length(){return this.count;}
  values(){return Array.from({length:this.count},(_,i)=>this.slots[(this.cursor-this.count+i+this.capacity)%this.capacity]);}
  map(fn){return this.values().map(fn);}
}
// Opt-in only: no synchronous GPU readback or gl.finish in the measurement path.
export function createRenderDiagnostics(renderer, profiler, state, enabled = false) {
  const gl = renderer.getContext(), canvas = renderer.domElement;
  let recording = false, label = '', started = 0, initialPrograms = 0;
  let frames = new Ring(), events = new Ring(), longTasks = new Ring(), lost = 0, initialIds=new Set();

  const append=(list,item)=>{list.push(item);};
  const record = event => append(events,{time:performance.now(),...state(),cpuMs:profiler.cpuMs,gpuMs:profiler.gpuMs,...event});
  let restored=0;
  const fatal=event=>record({type:'fatal',message:String(event.message ?? event.reason)});
  globalThis.addEventListener?.('error',fatal);
  globalThis.addEventListener?.('unhandledrejection',fatal);
  const contextRestored=()=>{restored++;record({type:'webglcontextrestored'});};
  canvas.addEventListener('webglcontextrestored',contextRestored);
  const observer = typeof PerformanceObserver !== 'undefined' && PerformanceObserver.supportedEntryTypes?.includes('longtask')
    ? new PerformanceObserver(list => {
      if (recording) for (const e of list.getEntries()) if (e.startTime >= started)
        append(longTasks,{ time: e.startTime, duration: e.duration });
    }) : null;
  const contextLost = e => { e.preventDefault();lost++;record({type:'webglcontextlost',status:e.statusMessage}); };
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
    setEnabled, record,
    start(name) { setEnabled(true); label=name; frames=new Ring(); events=new Ring(); longTasks=new Ring(); lost=0;
      started=performance.now(); initialPrograms=renderer.info.programs.length; initialIds=new Set(renderer.info.programs.map(p=>p.id)); recording=true; },
    mark(type) { record({type,programs:renderer.info.programs.length}); },
    frame(frameMs) {
      if(!enabled || !recording) return;
      const errors=[];
      for(let i=0;i<8;i++){const error=gl.getError();if(error===gl.NO_ERROR)break;errors.push(error);}
      append(frames,{time:performance.now(),frameMs,cpuMs:profiler.cpuMs,gpuMs:profiler.gpuMs,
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
        contextLost:lost,contextRestored:restored,fenceTimeouts:events.values().filter(e=>e.type==='gpu-fence' && e.timeout).length,lastRebuild:events.values().findLast(e=>e.type==='resources-rebuilt')?.reason,longTasks:longTasks.values(),events:events.values(),frames:frames.values()};
    },
    dispose(){globalThis.removeEventListener?.('error',fatal);globalThis.removeEventListener?.('unhandledrejection',fatal);canvas.removeEventListener('webglcontextrestored',contextRestored);observer?.disconnect();canvas.removeEventListener('webglcontextlost',contextLost);},
  };
}
