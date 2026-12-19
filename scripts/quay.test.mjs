import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Vector3 } from 'three';
import { WeatherState, drains } from '../src/weather-state.js';
import { RangeAudio } from '../src/synth-audio.js';
import { Gait } from '../src/gait.js';
import { bakeQuayLight } from '../src/dock-light.js';
import { readSettings } from '../src/launch-settings.js';

const box=(a,b)=>new Box3(new Vector3(...a),new Vector3(...b));
const boxes=[box([-25,5.6,-40],[-15,5.83,-34]),box([20,5.7,-8],[26,5.97,0]),
  box([20,2.7,-8],[24,2.88,0]),box([-4,0,1],[-2,.21,2]),box([0,0,-4],[2,4,-3])];
const light=bakeQuayLight(boxes,[],[{x:22.54,z:-3.72,y:2.65,room:true,level:0,power:1}]);
function scene(name){
  const w=new WeatherState(name);
  w.bake(boxes,light);
  return w;
}
test('dry forecast produces neither precipitation nor water in basins',()=>{
  for(const name of ['clear','overcast']){
    const w=scene(name);
    for(let i=0;i<3600;i++)w.tick(1/60);
    assert.equal(w.rain.value,0);
    assert.equal(w.depth(0,-1),0);
    assert.equal(w.wetness(0,0),0);
    w.dispose();
  }
});
test('storm respects ceiling bounds, upper floors, exposed tops and drain grates',()=>{
  const w=scene('storm');
  for(const [x,y,z] of [[-20,0,-36],[23,0,-5],[23,2.88,-5]]){
    assert.ok(w.inside(x,y,z));
    assert.equal(w.wetness(x,z,y),0);
  }
  assert.equal(w.inside(23,6,-5),false);
  assert.ok(w.depth(0,-1)>.2);
  for(const [x,z] of drains)assert.equal(w.depth(x,z),0);
  assert.equal(w.support(-3,1.4,0),.21);
  assert.equal(w.support(23,-4,2.88),2.88);
  assert.equal(w.support(23,-4,0),0);
  w.dispose();
});
test('light floors are isolated, probe samples are populated',()=>{
  const {data,width,height}=light.image;
  const i=(Math.floor((-3.72+58)*4)*width+Math.floor((22.54+32)*4))*4;
  assert.ok(data[i+3]>200);
  assert.equal(data[i+width*320*4+3],0);
  assert.equal(height,680);
  assert.ok(data.slice(width*640*4).some((x,i)=>i%4===0&&x>0));
});
test('rain fades smoothly, residual water evaporates faster in the sun',()=>{
  const w=scene('clear');
  w.set('storm'); w.tick(.2);
  assert.ok(w.rain.value>0 && w.rain.value<.5);
  for(let i=0;i<200;i++)w.tick(.1);
  assert.equal(w.rain.value,1);
  w.set('afterrain');
  for(let i=0;i<300;i++)w.tick(.1);
  assert.equal(w.rain.value,0);
  assert.ok(w.water.value.y>w.water.value.x);
  assert.ok(w.depth(0,-1)>0);
  w.set('clear');
  for(let i=0;i<800;i++)w.tick(1);
  assert.equal(w.depth(0,-1),0);
  w.dispose();
});
test('actual travel drives alternating feet at the same cadence at 30/60/120 Hz',()=>{
  for(const hz of [30,60,120]){
    for(const [v,n] of [[5,3],[7.8,4],[2.5,3],[1.55,2]]){
      const g=new Gait(),sides=[];
      for(let i=0;i<hz;i++)if(g.update(0,-v/hz,0,1/hz,true,v===2.5,Number(v>5)))sides.push(g.side);
      assert.equal(g.count,n);
      assert.deepEqual(sides,[-1,1,-1,1].slice(0,n));
      const p=g.phase;
      for(let i=0;i<hz;i++){
        g.update(.1,0,.4,1/hz,false,false,0);
        g.update(0,0,.2,1/hz,true,false,0);
      }
      assert.equal(g.phase,p);
    }
  }
});
test('launcher preserves all climates and allows zero head bob',()=>{
  for(const weather of ['clear','overcast','afterrain','storm']){
    const s=readSettings(new URLSearchParams({weather,bob:'0',shafts:'0'}));
    assert.equal(s.get('weather'),weather);
    assert.equal(s.get('bob'),'0');
    assert.equal(s.get('shafts'),'0');
  }
});

test('jump and landing work before audio warmup in every mode',()=>{
  const hits=[];
  const sound={samples:new Map(), context:{currentTime:0},
    oscillator(...args){hits.push(args)}, filteredNoise(...args){hits.push(args)}};
  for (const key of ['jump','land','foley-jump','foley-land']){
    hits.length=0;
    RangeAudio.prototype.play.call(sound,key,.4);
    assert.ok(hits.length>0);
    for(const args of hits)assert.ok(args.every(x=>typeof x==='string'||Number.isFinite(x)));
  }
});

test('strafing and backing up change reach without a turn producing steps',()=>{
  const phases=[];
  for(const [x,z] of [[0,-1],[1,0],[0,1]]){
    const g=new Gait();
    for(let i=0;i<120;i++)g.update(x/12,z/12,0,1/60,true,false,0);
    phases.push(g.phase);
    const prev=g.phase;
    for(let i=0;i<120;i++)g.update(0,0,i*.1,1/60,true,false,0);
    assert.equal(g.phase,prev);
    assert.ok(g.weight<.01);
  }
  assert.ok(phases[0]<phases[1] && phases[1]<phases[2]);
});

test('one rain loop per storm and a fading tail cannot disconnect the next loop',()=>{
  const nodes=[];
  function createNode(){
    const param=()=>({setTargetAtTime(v){this.value=v},cancelScheduledValues(){}});
    const node={playbackRate:{},gain:param(),frequency:param(),
      start(){this.started=true},stop(){this.stopped=true},
      connect(other){return other},disconnect(){this.closed=true}};
    nodes.push(node);
    return node;
  }
  const audio=Object.create(RangeAudio.prototype);
  audio.context={currentTime:0,createBufferSource:createNode,createBiquadFilter:createNode,createGain:createNode};
  const w=scene('clear');
  for(let i=0;i<30;i++)audio.weather(w,false);
  assert.equal(nodes.length,0);
  w.set('storm');w.tick(16);
  for(let i=0;i<30;i++)audio.weather(w,false);
  assert.equal(nodes.length,3);
  audio.weather(w,true);
  assert.equal(audio.rainFilter.frequency.value,960);
  w.set('afterrain');w.tick(16);audio.weather(w,true);
  assert.equal(audio.rainSource,null);
  assert.ok(nodes[0].stopped);
  w.set('storm');w.tick(16);audio.weather(w,false);
  nodes[0].onended();
  assert.ok(nodes.slice(0,3).every(n=>n.closed));
  assert.equal(nodes.length,6);
  assert.ok(nodes[3].started && !nodes[3].closed);
  audio.stopRain();nodes[3].onended();w.dispose();
});
