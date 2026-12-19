import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {buildArena, trenchHeight} from '../src/arena.js';
import {areas, alternateArea} from '../src/areas.js';
import {createBattleMap} from '../src/battle-map.js';
import {createHostiles, isDockWalkable} from '../src/hostile-soldiers.js';
import {sectors} from '../src/hardpoint.js';

function arena(id) {
  const scene=new T.Scene(), obstacles=[], steel=new T.MeshStandardMaterial();
  const cube=new T.BoxGeometry();
  const props=buildArena(id,{
    scene, steel, lineMaterial:steel, isDay:true, solid:()=>steel,
    materials:Object.fromEntries(['wood','rubber','galvanized','castConcrete','masonry','floor'].map(k=>[k,steel.clone()])),
    block(mesh){obstacles.push(new T.Box3().setFromObject(mesh));},
    tube:()=>new T.Group(),
    box(parent,material,x,y,z,w,h,d){
      const mesh=new T.Mesh(cube,material);
      mesh.scale.set(w,h,d);mesh.position.set(x,y,z);parent.add(mesh);
      return mesh;
    },
  });
  props.reset();
  return {props,scene,steel,obstacles};
}

for(const id of Object.keys(areas).filter(alternateArea)){
  test(id+' has reachable objectives from both spawn rows with battle cover',()=>{
    const {scene,steel,obstacles}=arena(id);
    // Only the decorative contact shadow needs a canvas.
    globalThis.document={createElement:()=>({getContext:()=>({fillRect(){}})})};
    try {
      const map=createBattleMap(scene,steel,false,id);
      for(const {bounds} of map.covers){
        assert.ok(!obstacles.some(o=>o.intersectsBox(bounds)),'barrier overlaps structure at '+bounds.min.toArray());
      }
      obstacles.push(...map.covers.map(c=>c.bounds));
    } finally { delete globalThis.document; }
    const {walkingRoute}=createHostiles([],scene,obstacles);
    const sight=new T.Ray(new T.Vector3(0,1.7,9),new T.Vector3(0,0,-1));
    assert.ok(obstacles.some(b=>b.min.z>-33 && sight.intersectsBox(b)),'exposed spawn');
    for(const z of [9,-33]){
      assert.ok(isDockWalkable(obstacles,0,z));
      for(const goal of sectors){
        const end=walkingRoute({x:0,z},goal).at(-1);
        assert.ok(end && Math.hypot(goal.x-end[0],goal.z-end[1])<1,goal.code+' from '+z);
      }
    }
  });
}

test('wood panels and crates block sight until penetrated, then reset',()=>{
  const {props}=arena('factory'), initial=props.intact;
  for(const [x,z] of [[-2.3,-2],[3.7,-28]]){
    const ray=new T.Ray(new T.Vector3(x,1.48,z+3),new T.Vector3(0,0,-1));
    assert.ok(props.blocksSight(ray,4));
    const hits=[];
    for(const limit of [1,4,4])props.hit(ray,limit,kind=>hits.push(kind));
    assert.deepEqual(hits,['wood']);
    assert.equal(props.intact,initial-1);
    assert.equal(props.blocksSight(ray,4),false);
    props.reset();
    assert.equal(props.intact,initial);
    assert.ok(props.blocksSight(ray,4));
  }
});

test('factory service trench has two walkable staircases',()=>{
  const heights=Array.from({length:281},(_,n)=>trenchHeight(38,4-n/10));
  assert.equal(Math.min(...heights),-3.2);
  assert.equal(heights[0],0);
  assert.equal(heights.at(-1),0);
  assert.ok(heights.every((y,i)=>!i || Math.abs(y-heights[i-1])<.24));
  assert.equal(trenchHeight(35,-10),0);
});
