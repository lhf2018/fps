import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3,Box3} from 'three';
import {gripShape,gripSdf} from '../src/riposte/grip.js';
import {navLinkClear} from '../src/riposte/navigation.js';
import {shadeModel} from '../src/model-shading.js';
import {createP9} from '../src/riposte/p9.js';
import {createMeleeWeapon, meleeWeapons} from '../src/melee.js';
import {primaryWeapons, replayWeapons, shotSound, weapons} from '../src/weapons.js';
test('radius sweep rejects a thin wall between otherwise clear cells',()=>{
 const wall=new Box3(new Vector3(.35,0,-1),new Vector3(.37,2,1));
 assert.equal(navLinkClear([wall],0,0,0,.72,0,0),false);
 assert.equal(navLinkClear([wall],0,2,0,.72,2,0),true);
 assert.equal(navLinkClear([wall],0,1.2,0,.72,1.2,0),false);
});
test('rounded grip and companion-hand capsule distinguish air from penetration',()=>{
 const shapes=[gripShape({c:[0,0,0],h:[.02,.05,.03],r:.005}),gripShape({a:[-.04,0,0],b:[-.04,.04,0],r:.01})];
 assert.ok(gripSdf(shapes,new Vector3(0,0,0))<0);
 assert.ok(Math.abs(gripSdf(shapes,new Vector3(.02,0,0)))<1e-8);
 assert.ok(gripSdf(shapes,new Vector3(.1,0,0))>0);
 assert.ok(gripSdf(shapes,new Vector3(-.04,.02,0))<0);
});
test('P9 variants preserve metre scale, open guard, independent slide and magazine',()=>{
 for(const tactical of [false,true]){
  const gun=createP9(tactical), data=gun.userData;
  const bounds=new Box3().setFromObject(gun);
  assert.ok(bounds.getSize(new Vector3()).z>.19 && bounds.getSize(new Vector3()).z<.25);
  assert.ok(gun.getObjectByName('slide'));assert.ok(gun.getObjectByName('magazine'));
  assert.equal(gun.getObjectByName('p9-tactical').visible,tactical);
  assert.ok(data.muzzle[2]<-.14);assert.ok(data.gripDef.R.length>3);
 }
});
test('gatling is a selectable primary with spin-up and a unique report',()=>{
  const g=weapons.gatling;
  assert.ok(primaryWeapons.includes('gatling'));
  assert.ok(replayWeapons.includes('gatling'));
  assert.equal(g.automatic,true);
  assert.equal(g.capacity,200);
  assert.ok(g.spinUp>250 && g.spinUp<900,'motor needs a believable spool-up');
  assert.ok(g.spinDown>=g.spinUp*.8,'coast-down must not snap');
  assert.ok(g.interval<60,'six barrels should exceed 1000 rpm');
  assert.equal(shotSound('gatling'),'shot-gatling');
});
test('the four new service weapons keep their intended roles',()=>{
  for(const id of ['dmr','doublebarrel','lmg','rpg']){
    assert.ok(primaryWeapons.includes(id),id+' primary');
    assert.ok(replayWeapons.includes(id),id+' replay');
    assert.ok(weapons[id].label,id+' label');
  }
  assert.equal(weapons.dmr.automatic,false);
  assert.equal(weapons.dmr.capacity,20);
  assert.ok(weapons.dmr.damage*2>=150,'Mk14 should two-tap a full-health body');
  assert.equal(weapons.doublebarrel.capacity,2);
  assert.equal(weapons.doublebarrel.pellets,12);
  assert.ok(weapons.doublebarrel.reloadPerShell>=2,'double barrel loads both tubes');
  assert.equal(weapons.lmg.automatic,true);
  assert.equal(weapons.lmg.capacity,100);
  assert.ok(weapons.lmg.reload>5000,'belt change is deliberate');
  assert.equal(weapons.rpg.rocket,true);
  assert.equal(weapons.rpg.capacity,1);
  assert.ok(weapons.rpg.rocketDamage>=300&&weapons.rpg.rocketRadius>=8);
  assert.equal(shotSound('rpg'),'shot-rpg');
});

test('baked shading leaves shared geometry, lens and model bounds intact',()=>{
  const model = createP9(true);
  const original = model.clone();
  const bounds = new Box3().setFromObject(model);
  const samples = [];
  original.traverseVisible(mesh=>{if(mesh.isMesh) samples.push(mesh);});
  shadeModel(model);
  let index=0, shaded=0;
  model.traverseVisible(mesh=>{
    if(!mesh.isMesh)return;
    const before=samples[index++];
    if(!before.material.isMeshStandardMaterial || before.material.transparent){
      assert.equal(mesh.material,before.material);
      return;
    }
    const {color,position,finishCoord}=mesh.geometry.attributes;
    assert.equal(finishCoord.count,position.count);
    assert.equal(finishCoord.itemSize,4);
    assert.ok(finishCoord.array.every(Number.isFinite));
    assert.equal(before.geometry.attributes.finishCoord,undefined);
    assert.ok(mesh.material.weaponFinish.isDataTexture);
    assert.ok(mesh.material.weaponFinish.generateMipmaps);
    assert.equal(position,before.geometry.attributes.position);
    assert.notEqual(mesh.geometry,before.geometry);
    assert.equal(mesh.material.vertexColors,true);
    assert.equal(color.count,position.count);
    assert.ok(color.array.every(Number.isFinite));
    shaded++;
  });
  assert.ok(shaded>0);
  assert.ok(new Box3().setFromObject(model).equals(bounds));
});

test('three melee blades share a grip frame and stay in the kit',()=>{
  assert.deepEqual(meleeWeapons,['knife','stiletto','bowie']);
  for(const id of meleeWeapons){
    const blade=createMeleeWeapon(id), bounds=new Box3().setFromObject(blade);
    const size=bounds.getSize(new Vector3());
    assert.ok(weapons[id].melee && weapons[id].dropLocked,id);
    assert.ok(size.z>.24 && size.z<.36,id+' length');
    assert.ok(bounds.min.z<-.2 && bounds.max.z>.05,id+' grip origin');
    assert.ok(replayWeapons.includes(id),id+' replay id');
  }
});
