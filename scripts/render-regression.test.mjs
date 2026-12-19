import {createEffectBudget} from '../src/effect-budget.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createWarmRegistry} from '../src/warm-registry.js';
import {createThrowables} from '../src/throwables.js';
import {selectQuality} from '../src/render-quality.js';
import {readSettings} from '../src/launch-settings.js';
import {createRenderDiagnostics} from '../src/render-diagnostics.js';
import {clipMirror} from '../src/dock-reflection.js';

test('mirror clips below the waterline without changing screen coordinates',()=>{
  const c=new THREE.PerspectiveCamera(75,1.5,.02,450);
  c.position.set(0,-1.7,4);c.lookAt(0,1,0);c.updateMatrixWorld();
  const p=new THREE.Vector3(1,.2,-3),original=p.clone().project(c);
  const plane=new THREE.Plane(new THREE.Vector3(0,1,0),0).applyMatrix4(c.matrixWorldInverse);
  assert.ok(clipMirror(c,plane,new THREE.Vector4()));
  const mirrored=p.clone().project(c);
  assert.equal(mirrored.x,original.x);
  assert.equal(mirrored.y,original.y);
  assert.ok(mirrored.z>-1 && mirrored.z<1);
  assert.ok(p.setY(-.2).project(c).z< -1);
});

test('warm draw restores each visibility/culling flag after success and failure',async()=>{
  const root=new THREE.Group(),hidden=new THREE.Group(),mesh=new THREE.Mesh();
  hidden.visible=false;mesh.frustumCulled=true;hidden.add(mesh);root.add(hidden);
  const hiddenLight=new THREE.PointLight();hidden.add(hiddenLight);
  const warm=createWarmRegistry();warm.register('world',root);warm.register('duplicate',hidden);
  for(const fail of [false,true]) {
    try {await warm.draw(()=>{
      assert.equal(mesh.visible,true);assert.equal(mesh.frustumCulled,false);
      assert.equal(hidden.visible,true);assert.equal(hiddenLight.visible,false,'dormant light must not change shader defines');
      if(fail)throw Error('draw failed');
    });}catch(error){assert.equal(error.message,'draw failed');}
    assert.equal(hidden.visible,false);assert.equal(mesh.visible,true);
    assert.equal(mesh.frustumCulled,true);assert.equal(hiddenLight.visible,true);
  }
});

test('throwable bursts reuse render resources and keep point-light topology constant',()=>{
  const gradient={addColorStop(){}};
  const ctx=new Proxy({}, {get:(_,name)=>name==='createRadialGradient' ? ()=>gradient : ()=>{},set:()=>true});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  const scene=new THREE.Scene(),fx=createThrowables(scene,[]);
  const resources=()=>{
    const geometry=new Set(),material=new Set();let lights=0;
    fx.root.traverse(n=>{if(n.geometry)geometry.add(n.geometry);if(n.material)material.add(n.material);if(n.isPointLight && n.visible)lights++;});
    return {geometry,material,lights,children:fx.root.children.length};
  };
  const before=resources(),origin=new THREE.Vector3(0,2,0),direction=new THREE.Vector3(0,0,-1);
  for(let burst=0;burst<20;burst++) {
    for(const kind of ['frag','smoke','flash'])for(let i=0;i<12;i++)fx.throwable(kind,origin,direction);
    fx.update(3,performance.now()/1000);
    assert.ok(fx.smokes.length<=6);assert.ok(fx.count<=24);
  }
  fx.clear();
  assert.deepEqual(resources(),before);
  fx.dispose();assert.equal(scene.children.length,0);
  delete globalThis.document;
});

test('MSAA follows the actual resized canvas pixel count without changing tier scale',()=>{
  Object.assign(globalThis,{innerWidth:1920,innerHeight:1080,devicePixelRatio:2});
  const renderer={getContext:()=>({getExtension:()=>({}),getParameter:()=> 'RTX 3080'})};
  const high=selectQuality(renderer,new URLSearchParams('quality=high'));
  const ultra=selectQuality(renderer,new URLSearchParams('quality=ultra'));
  assert.equal(high.msaa,2);assert.equal(high.scale,1);
  assert.equal(ultra.samplesForPixels(1920*1080*1.5**2),4);
  assert.ok(ultra.samplesForPixels(5200000)<=2);
  assert.equal(ultra.samplesForPixels(6000000),2);
  assert.equal(ultra.samplesForPixels(8400000),0);
});

test('disabled diagnostics perform no GL polling and capture bounded frame/error data when enabled',()=>{
  let polls=0;
  const gl={NO_ERROR:0,getError(){polls++;return 0;}};
  const renderer={getContext:()=>gl,domElement:{addEventListener(){},removeEventListener(){}},
    info:{programs:[],render:{calls:12,triangles:345}}};
  const diagnostic=createRenderDiagnostics(renderer,{cpuMs:2,gpuMs:null,supported:false},()=>({scale:1}));
  diagnostic.frame(16.7);assert.equal(polls,0);
  diagnostic.start('combat');diagnostic.frame(16.7);diagnostic.frame(120);
  const result=diagnostic.report();assert.equal(result.frames.length,2);
  assert.equal(result.frame.over100,1);assert.equal(result.frame.max,120);
  assert.equal(result.gpu.p50,null);assert.equal(result.shaderGrowth,0);
  diagnostic.setEnabled(false);const count=polls;
  diagnostic.frame(16.7);assert.equal(polls,count);diagnostic.dispose();
});

test('explicit MSAA override survives launch settings validation',()=>{
  globalThis.localStorage={getItem:()=>null};
  assert.equal(readSettings(new URLSearchParams('quality=ultra&msaa=4')).get('msaa'),'4');
  assert.equal(readSettings(new URLSearchParams('quality=ultra')).get('msaa'),null);
  assert.equal(readSettings(new URLSearchParams('msaa=99')).get('msaa'),null);
  delete globalThis.localStorage;
});

test('effect budget sheds before scale changes, skips absent passes and recovers on a 60Hz display with hysteresis',()=>{
  const changes=[],budget=createEffectBudget({bloom:true,reflection:true,ao:true},(name,enabled)=>changes.push([name,enabled]));
  const slow={p95:28,cpuMs:20,gpuMs:18},fast={p95:16.7,cpuMs:8,gpuMs:7};
  assert.equal(budget.update(0,slow),null);
  assert.deepEqual(budget.update(1000,slow),{name:'reflection',enabled:false});
  assert.equal(budget.update(2000,slow),null);
  assert.deepEqual(budget.update(3000,slow),{name:'bloom',enabled:false});
  budget.update(4000,slow);
  assert.deepEqual(budget.update(5000,slow),{name:'ao',enabled:false});
  for(let t=6000;t<25000;t+=1000)assert.equal(budget.update(t,fast),null);
  assert.deepEqual(budget.update(25000,fast),{name:'ao',enabled:true});
  for(let t=26000;t<45000;t+=1000)assert.equal(budget.update(t,fast),null);
  assert.deepEqual(budget.update(45000,fast),{name:'bloom',enabled:true});
  assert.deepEqual(changes.slice(0,3),[['reflection',false],['bloom',false],['ao',false]]);
  const noBloom=createEffectBudget({bloom:false,reflection:true,ao:true},()=>true);
  noBloom.update(0,slow);assert.equal(noBloom.update(1000,slow).name,'reflection');
  // A frame that is late because of draw submission sheds the mirror first: it is the
  // only pass that doubles the draw calls, while bloom only costs fill rate.
  const cpuChanges=[],cpuBound=createEffectBudget({bloom:true,reflection:true,ao:true},(name,enabled)=>cpuChanges.push([name,enabled]));
  const cpuSlow={p95:28,cpuMs:19,gpuMs:4};
  cpuBound.update(0,cpuSlow);
  assert.deepEqual(cpuBound.update(1000,cpuSlow),{name:'reflection',enabled:false});
  cpuBound.update(2000,cpuSlow);
  assert.deepEqual(cpuBound.update(3000,cpuSlow),{name:'bloom',enabled:false});
});

test('late presentation without sustained CPU/GPU pressure keeps effects',()=>{
 const changes=[];const budget=createEffectBudget({reflection:true,bloom:true,ao:true,grade:true},(name,enabled)=>changes.push({name,enabled}));
 for(let t=0;t<30000;t+=1000)budget.update(t,{p95:45,cpuMs:8,gpuMs:7});
 assert.equal(changes.length,0);
 budget.update(31000,{p95:30,cpuMs:22,gpuMs:19});
 assert.deepEqual(budget.update(32000,{p95:30,cpuMs:22,gpuMs:19}),{name:'reflection',enabled:false});
});


test('effects recover with sustained realistic gameplay headroom',()=>{
 const changes=[];const budget=createEffectBudget({reflection:true},(name,enabled)=>changes.push({name,enabled}));
 budget.update(0,{p95:30,cpuMs:22,gpuMs:20});budget.update(1000,{p95:30,cpuMs:22,gpuMs:20});
 assert.deepEqual(changes,[{name:'reflection',enabled:false}]);
 for(let t=2000;t<=21000;t+=1000)budget.update(t,{p95:20,cpuMs:14,gpuMs:13});
 assert.deepEqual(changes.at(-1),{name:'reflection',enabled:true});
});


test('sleeve normals preserve Three area weighting through repeated deformation and degenerate triangles', async () => {
  const {updateSurfaceNormals} = await import('../src/surface-normals.js');
  const geometry = new THREE.PlaneGeometry(2, 3, 36, 80);
  const positions = geometry.attributes.position, normals = geometry.attributes.normal;
  for (let pose = 0; pose < 4; pose++) {
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i), y = positions.getY(i);
      positions.setZ(i, Math.sin(x * 3 + pose) * Math.cos(y * 2) * .2);
    }
    positions.setXYZ(0, 0, 0, 0); positions.setXYZ(1, 0, 0, 0);
    geometry.computeVertexNormals();
    const expected = normals.array.slice();
    updateSurfaceNormals({geometry, positions, normals});
    for (let i = 0; i < expected.length; i++) {
      assert.ok(Number.isFinite(normals.array[i]));
      assert.ok(Math.abs(normals.array[i] - expected[i]) < 1e-6);
    }
  }
  geometry.dispose();
});


test('frame pacing caps high refresh displays without accumulating drift', async () => {
  const {createFramePacer} = await import('../src/frame-pacing.js');
  for (const hz of [60, 120, 144, 165, 240]) for (const limit of [0, 30, 60, 120]) {
    const render = createFramePacer();
    let count = 0;
    for (let i = 0; i < hz * 10; i++) if (render(i * 1000 / hz, limit)) count++;
    const expected = Math.min(limit || hz, hz) * 10;
    assert.ok(Math.abs(count - expected) <= 2, `${hz}Hz/${limit}: ${count} vs ${expected}`);
  }
});
test('frame pacing responds immediately to a changed limit, forced redraw and long stall', async () => {
  const {createFramePacer} = await import('../src/frame-pacing.js');
  const render = createFramePacer();
  assert.equal(render(0, 30), true);
  assert.equal(render(5, 30), false);
  assert.equal(render(6, 120), true);
  assert.equal(render(7, 120, true), true);
  assert.equal(render(10000, 120), true);
  assert.equal(render(10001, 120), false);
  assert.equal(render(10002, 0), true);
});
