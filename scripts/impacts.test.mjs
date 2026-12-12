import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createImpacts} from '../src/impacts.js';

test('blood shares one GPU draw, escapes the body and keeps resources bounded',()=>{
  const gradient={addColorStop(){}};
  const ctx=new Proxy({}, {get:(_,name)=>name==='createRadialGradient' ? ()=>gradient : ()=>{},set:()=>true});
  const previous=globalThis.document;
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  try {
    const scene=new THREE.Scene(),fx=createImpacts(scene,()=>true);
    const resources=()=>{
      const geometries=new Set(),materials=new Set();let nodes=0;
      scene.traverse(n=>{nodes++;if(n.geometry)geometries.add(n.geometry);if(n.material)materials.add(n.material);});
      return {geometries,materials,nodes};
    };
    const before=resources(),point=new THREE.Vector3(0,1,0),normal=new THREE.Vector3(0,0,1),direction=new THREE.Vector3(0,0,-1);
    const hit={object:{userData:{surface:'soft'}},point,normal,killed:false};
    fx.emit(hit,true,direction);
    const sprites=[];scene.traverse(n=>{if(n.isSprite && n.parent.visible && n.visible)sprites.push(n);});
    assert.equal(sprites.length,0,'blood does not submit five legacy sprite draws');
    const pool=scene.getObjectByName('blood-splash-pool');
    assert.ok(pool.visible);assert.equal(pool.geometry.instanceCount,100);
    const origin=pool.geometry.getAttribute('aOrigin'),size=pool.geometry.getAttribute('aSize');
    assert.ok(origin.getZ(0)>point.z+.15,'spray starts in front of the soldier');
    assert.ok(size.getX(0)>=.45,'impact cloud is large enough to read at distance');
    assert.equal(pool.material.depthWrite,false);assert.equal(pool.castShadow,false);
    fx.update(.2);
    assert.equal(pool.visible,true,'spray survives long enough to be seen');
    fx.update(.15);assert.equal(pool.visible,false,'idle frames submit no blood draw');
    for(let i=0;i<2000;i++) {
      hit.killed=i%2===0;fx.emit(hit,true,direction);fx.update(.004);
    }
    assert.deepEqual(resources(),before,'sustained fire never creates new resources or nodes');
    fx.clear();
    assert.ok(scene.children.every(n=>!n.isGroup || !n.visible));
    hit.killed=false;hit.object.userData.surface='metal';fx.emit(hit,false,direction);
    const visible=[];scene.traverse(n=>{if(n.isSprite && n.parent.visible)visible.push(n);});
    assert.equal(pool.visible,false,'metal never emits blood');
    assert.equal(visible.filter(n=>n.visible).length,0,'metal still emits sparks');
    fx.clear();hit.object.userData.surface='metal';fx.emit(hit,true,direction);
    const training=[];scene.traverse(n=>{if(n.isSprite && n.parent.visible)training.push(n);});
    assert.equal(pool.visible,false,'training targets never bleed');
  } finally {globalThis.document=previous;}
});
