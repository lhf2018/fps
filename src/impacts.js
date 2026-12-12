import * as THREE from 'three';

import { isPuddle } from './dock-reflection.js';
import { createWaterSplashes } from './water-splash.js';

export function createImpacts(scene, advanceDebris) {
  const forward = new THREE.Vector3(0,0,1);
  const normal = new THREE.Vector3();
  const decal = new THREE.PlaneGeometry(.10,.095);
  const direction = new THREE.Vector3();
  const pulse = new THREE.PointLight(0xffbb73,0,3);
  scene.add(pulse);
  const water = createWaterSplashes();
  const down = new THREE.Vector3(0, -1, 0);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.beginPath();
  for (let i=0; i<16; i++) {
    const angle = i * Math.PI / 8;
    const r = 20 + 7*Math.sin(i*4.2);
    ctx.lineTo(32+r*Math.cos(angle),32+r*Math.sin(angle));
  }
  ctx.closePath();
  ctx.fillStyle = '#aca39a';
  ctx.fill();
  const pit = ctx.createRadialGradient(31,32,3,31,32,20);
  pit.addColorStop(0,'#252324'); pit.addColorStop(1,'#38343200');
  ctx.fillStyle = pit; ctx.fill();
  const chip = new THREE.CanvasTexture(canvas);
  chip.colorSpace = THREE.SRGBColorSpace;
  const spark = new THREE.OctahedronGeometry(1);
  const smoke = document.createElement('canvas');
  smoke.width = smoke.height = 32;
  const brush = smoke.getContext('2d');
  const mist = brush.createRadialGradient(16,16,0,16,16,16);
  mist.addColorStop(0,'#c0aa90cc'); mist.addColorStop(1,'#a99d8c00');
  brush.fillStyle=mist; brush.fillRect(0,0,32,32);
  const dustMap = new THREE.CanvasTexture(smoke);
  // Reuse the five existing soft-hit sprites. One tiny shared texture replaces
  // dust on flesh hits: no new renderables, lights, timers or per-hit allocations.
  const bloodCanvas = document.createElement('canvas');
  bloodCanvas.width = bloodCanvas.height = 32;
  const bloodInk = bloodCanvas.getContext('2d');
  const bloodGradient = bloodInk.createRadialGradient(16,16,1,16,16,14);
  bloodGradient.addColorStop(0,'#fff');
  bloodGradient.addColorStop(.45,'#ffffffdc');
  bloodGradient.addColorStop(1,'#ffffff00');
  bloodInk.fillStyle=bloodGradient;
  bloodInk.beginPath();bloodInk.ellipse(16,16,9,14,.25,0,Math.PI*2);bloodInk.fill();
  const bloodMap = new THREE.CanvasTexture(bloodCanvas);
  const sparkMat = new THREE.MeshBasicMaterial({color:0xffbf70,toneMapped:false});
  const fabricChip = new THREE.DodecahedronGeometry(1, 0);
  const gearFinish = new THREE.MeshStandardMaterial({color:0x978e70,roughness:.78,metalness:.18});
  const slots = Array.from({length:20}, () => {
    const material = new THREE.MeshBasicMaterial({ transparent:true, depthWrite:false, polygonOffset:true,
      polygonOffsetFactor:-1, polygonOffsetUnits:-2, map:chip });
    const mark = new THREE.Mesh(decal,material);
    const group = new THREE.Group();
    group.add(mark); group.visible=false; scene.add(group);
    const splash = water.slot(group, dustMap);
    const dustMaterial = new THREE.SpriteMaterial({map:dustMap,transparent:true,depthWrite:false});
    const flakes = new THREE.InstancedMesh(fabricChip,gearFinish,7);
    flakes.frustumCulled = false;
    flakes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(flakes);
    const fragments = Array.from({length:flakes.count}, () => ({
      position:new THREE.Vector3(), velocity:new THREE.Vector3(), spin:0, size:0,
    }));
    const particles = Array.from({length:5},()=>{
      const ember=new THREE.Mesh(spark,sparkMat);
      const dust=new THREE.Sprite(dustMaterial);
      group.add(ember,dust);
      return {ember,dust,velocity:new THREE.Vector3()};
    });
    return {group, mark, splash, particles, dustMaterial, flakes, fragments, age:0};
  });
  const brass = new THREE.MeshStandardMaterial({color:0xbb9554,metalness:.84,roughness:.31});
  const shellShape = new THREE.LatheGeometry([
    [0,-.018],[.0075,-.018],[.0075,-.016],[.0064,-.015],[.0073,-.013],
    [.0068,.009],[.0052,.013],[.0052,.018],[.0044,.018],[.0044,.013],
  ].map(([r,y]) => new THREE.Vector2(r,y)),16);
  const streakShape = new THREE.CylinderGeometry(.004,.002,1,5);
  const streakMaterial = new THREE.MeshBasicMaterial({color:new THREE.Color(1.15,.56,.18)});
  const up = new THREE.Vector3(0,1,0);
  // A fired 12 gauge hull is much wider and softer than a rifle case: fluted
  // plastic body, crimped mouth and a brass head.
  const hullShape = new THREE.LatheGeometry([
    [0,-.029],[.0104,-.029],[.0108,-.0265],[.0108,.015],[.0104,.022],
    [.0096,.0285],[.0088,.0285],[.0088,.026],[.0098,.019],[.0102,.012],
    [.0102,-.023],[.0103,-.0275],
  ].map(([r,y]) => new THREE.Vector2(r,y)),18);
  const hullMaterial = new THREE.MeshPhysicalMaterial({
    color:0x8e1a12, metalness:.08, roughness:.52, clearcoat:.55, clearcoatRoughness:.34,
  });
  // The hull swaps a Physical material into the shell pool. Keep an explicit
  // hidden representative so warm-up draws its clearcoat and clipped variants.
  const hullWarm=new THREE.Mesh(hullShape,hullMaterial);
  hullWarm.visible=false;scene.add(hullWarm);
  const paths = Array.from({length:14},()=>{
    const shell=new THREE.Mesh(shellShape,brass), streak=new THREE.Mesh(streakShape,streakMaterial);
    shell.visible=streak.visible=false;
    scene.add(shell,streak);
    return {shell,streak,velocity:new THREE.Vector3(),age:2};
  });
  let shotIndex=0;
  function startPath() {
    const path = paths[shotIndex++ % paths.length];
    path.age = 0;
    path.sleeping = false;
    path.shell.visible = path.streak.visible = false;
    return path;
  }
  function launchShell(path, model, x, y, z) {
    path.shell.geometry = shellShape;
    path.shell.material = brass;
    path.shell.rotation.set(0,0,Math.PI/2);
    model.localToWorld(path.shell.position.set(x,y,z));
    path.velocity.set(1.5,1.2,-.2).transformDirection(model.matrixWorld).multiplyScalar(2.1);
    path.shell.visible = true;
  }
  function eject(model) {
    launchShell(startPath(),model,.060,.064,-.133);
  }
  // Pump guns throw a fat plastic hull out of the port on the rearward stroke.
  function ejectHull(model) {
    const path = startPath();
    path.shell.geometry = hullShape;
    path.shell.material = hullMaterial;
    path.shell.rotation.set(0,0,Math.PI/2);
    model.localToWorld(path.shell.position.set(.048,.028,-.052));
    path.velocity.set(1.9,1.5,-.35).transformDirection(model.matrixWorld).multiplyScalar(2.3);
    path.shell.visible = true;
  }
  function launch(model, muzzle, ray, distance, ejectNow = true) {
    const p = startPath();
    if (ejectNow) launchShell(p,model,.055,.03,-.05);
    muzzle.getWorldPosition(p.streak.position);
    direction.copy(ray.direction).multiplyScalar(Math.min(20,distance)).add(ray.origin).sub(p.streak.position);
    p.streak.scale.y = Math.min(2.5,direction.length()*.3);
    p.streak.position.addScaledVector(direction,.48);
    p.streak.quaternion.setFromUnitVectors(up,direction.normalize());
    p.streak.visible = true;
  }
  let next=0;
  const chipPose = new THREE.Object3D();
  function drawFlakes(slot, dt) {
    for (let i=0; i<slot.fragments.length; i++) {
      const piece = slot.fragments[i];
      piece.velocity.y -= 7.5*dt;
      piece.position.addScaledVector(piece.velocity,dt);
      chipPose.position.copy(piece.position);
      chipPose.rotation.set(slot.age*piece.spin, i+slot.age*6, i*.9);
      const size = piece.size*(1-THREE.MathUtils.smoothstep(slot.age,.30,.55));
      chipPose.scale.set(size,size*.48,size*1.65);
      chipPose.updateMatrix();
      slot.flakes.setMatrixAt(i,chipPose.matrix);
    }
    slot.flakes.instanceMatrix.needsUpdate = true;
  }
  function emit(hit, target=false, shotDirection=down) {
    const slot=slots[next]; next=(next+1)%slots.length;
    const { object, point } = hit;
    normal.copy(hit.normal);
    const surface=object.userData.surface;
    const wet=surface==='ground' && isPuddle(point.x,point.z);
    slot.wet=wet;
    slot.blood = target && surface === 'soft';
    slot.soldierDown = slot.blood && hit.killed;
    slot.flakes.visible = Boolean(slot.soldierDown);
    if (slot.soldierDown) {
      for (const piece of slot.fragments) {
        piece.position.copy(point);
        piece.velocity.randomDirection().addScaledVector(normal,.75).multiplyScalar(.75+Math.random()*1.5);
        piece.velocity.y += .6;
        piece.size = .008 + Math.random()*.013;
        piece.spin = Math.random()*28-14;
      }
      slot.age=0;
      drawFlakes(slot,0);
    }
    slot.hot=surface==='metal';
    slot.life=slot.soldierDown ? .55 : target ? 0.19 : wet ? 0.82 : 1.65;
    slot.age=0; slot.group.visible=true;
    slot.mark.visible=!wet && !target;
    slot.splash.splash.visible = wet;
    if (wet) water.ignite(slot.splash, point, shotDirection);
    if (slot.mark.visible) {
      slot.mark.position.copy(point).addScaledVector(normal,.003);
      slot.mark.quaternion.setFromUnitVectors(forward,normal);
      slot.mark.material.color.set(slot.hot ? 0xcac5ba : 0x91867b);
      slot.mark.material.opacity=1;
    }
    slot.dustMaterial.map = slot.blood ? bloodMap : dustMap;
    slot.dustMaterial.color.set(slot.blood ? 0x861b17 : surface==='soft' ? 0xc39062 : 0xb2b5ae);
    if(slot.hot) {
      pulse.position.copy(point).addScaledVector(normal,.15);
      pulse.intensity=.7;
    }
    slot.dustMaterial.opacity=0.65;
    for (const {ember,dust,velocity} of slot.particles) {
      ember.visible=!wet && slot.hot; dust.visible=!wet && !slot.hot;
      velocity.randomDirection();
      velocity.addScaledVector(normal,1.4).multiplyScalar(slot.hot ? 1.3 : slot.blood ? .9 : .32);
      const particle=slot.hot ? ember : dust;
      particle.position.copy(point).addScaledVector(velocity,0.012);
      if (slot.hot) {
        ember.quaternion.setFromUnitVectors(forward,direction.copy(velocity).normalize());
        ember.scale.set(0.009,0.009,0.052);
      } else if (slot.blood) {
        velocity.addScaledVector(shotDirection,.65);
        velocity.y += .38;
        dust.scale.set(.035,.085,1);
      } else dust.scale.setScalar(0.07);
    }
  }
  function update(dt) {
    pulse.intensity=Math.max(0,pulse.intensity-dt*48);
    for(const p of paths) {
      if (!p.shell.visible && !p.streak.visible) continue;
      p.age+=dt;
      if (p.shell.visible && !p.sleeping) {
        p.sleeping = advanceDebris(p.shell.position,p.velocity,.008,dt,.38);
        p.shell.rotation.x += dt * Math.min(16,p.velocity.length()*7);
      }
      if (p.streak.visible) p.streak.visible=p.age<.038;
      if (p.shell.visible) p.shell.visible=p.age<1.7;
    }
    for (const slot of slots) {
      if (!slot.group.visible) continue;
      slot.age+=dt;
      if (slot.age>=slot.life) {slot.group.visible=false; continue;}
      const t=slot.age/slot.life;
      if (slot.soldierDown) drawFlakes(slot,dt);
      if (slot.wet) {
        water.update(slot.splash, slot.age);
        continue;
      }
      slot.mark.material.opacity=1-THREE.MathUtils.smoothstep(t,0.65,1);
      slot.dustMaterial.opacity=0.65*Math.max(0,1-slot.age/0.35);
      for (const {ember,dust,velocity} of slot.particles) {
        const particle=slot.hot ? ember : dust;
        particle.visible=slot.age<(slot.hot ? 0.16 : 0.35);
        particle.position.addScaledVector(velocity,dt);
        velocity.y-=dt*(slot.hot ? 7 : slot.blood ? 3.8 : 0.45);
        if (slot.blood) dust.scale.set(.035+slot.age*.13,.085+slot.age*.17,1);
        else if (!slot.hot) dust.scale.setScalar(slot.soldierDown ? .11+slot.age*.97 : .07+slot.age*.55);
      }
    }
  }
  function clear() {
    for (const slot of slots) slot.group.visible=false;
    for (const p of paths) p.shell.visible=p.streak.visible=false;
    pulse.intensity=0;
  }
  function waterEffects() {
    return slots.filter(slot => slot.group.visible && slot.wet).map(slot => slot.age);
  }
  return { emit, update, clear, launch, eject, ejectHull, waterEffects,
    get soldierBursts() { return slots.filter(slot => slot.group.visible && slot.soldierDown).length; } };
}
