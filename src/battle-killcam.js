import {reactionZones} from './battle-replay.js';
import {createWarmRegistry} from './warm-registry.js';
import {world, firstPerson, weaponLightLayer} from './world-scale.js';
import {boltProgress, replayWeapons, weapons} from './weapons.js';
import * as THREE from 'three';
import { shotMotion } from './frontline-motion.js';

// Replay actors have their own rigs. The simulation can respawn and move the live actors independently.
export function createKillerView(renderer, scene, makeSoldier, viewmodel, makeDrone, rosterSize, lightRig = null, drawView = view=>renderer.render(scene,view)) {
  const camera = new THREE.PerspectiveCamera(world.fov,1,world.near,world.far);
  camera.rotation.order = 'YXZ';
  // Same light layer as the player camera: the replay then links the exact programs the
  // main scene already compiled instead of a second, low-light set for every material.
  camera.layers.enable(weaponLightLayer);
  const replayScene = new THREE.Group();
  const ghosts = new Map();
  const size = new THREE.Vector2(), motion = {};
  const sight = new THREE.Vector3();
  const frustum = new THREE.Frustum(), projection = new THREE.Matrix4();
  const bounds = new THREE.Sphere(new THREE.Vector3(), 1.4);
  replayScene.visible = false;
  replayScene.add(camera);
  const weaponView = new THREE.Group();
  weaponView.add(viewmodel.model);
  camera.add(weaponView);
  scene.add(replayScene);
  const rays = new Float32Array(24*6);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(rays,3).setUsage(THREE.DynamicDrawUsage));
  const tracers = new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({color:0xffcf83,transparent:true,opacity:.8}));
  tracers.frustumCulled=false;
  replayScene.add(tracers);
  function ghost(key, id, kind) {
    // One rig per (actor, weapon) for the whole session. Rebuilding them per death
    // leaked a full soldier worth of cloned materials and shader programs each time,
    // which is what made the second and third death of a match hitch.
    const known = ghosts.get(key);
    if (known) return known;
    const drone = kind && kind !== 'soldier';
    const model = drone ? {root:makeDrone(kind).model} : makeSoldier(replayWeapons[id] ?? 'carbine');
    model.root.visible = false;
    ghosts.set(key, model);
    replayScene.add(model.root);
    return model;
  }
  // All session rigs are allocated during loading. Playback only selects them.
  const hidden = [];
  let equipped = '';
  const render = function render(battle, {events,eventIndex,frame, next, blend, killer, victim, stride, aftermath}, rect) {
    const data = frame.actors, later = next.actors, eye = killer * stride;
    if (eye + stride > data.length) return false;
    function value(i, offset) {
      const a = data[i+offset], b = later[i+offset];
      if (!Number.isFinite(b) || data[i+5] !== later[i+5]) return a;
      const delta = b-a;
      return a + blend*(offset === 3 ? Math.atan2(Math.sin(delta), Math.cos(delta)) : delta);
    }
    function pose(i, offset, fallback) {
      const j = i / stride * 10 + offset;
      const a = frame.poses?.[j], b = next.poses?.[j];
      if (!Number.isFinite(a)) return fallback;
      return Number.isFinite(b) && data[i+5] === later[i+5] ? THREE.MathUtils.lerp(a,b,blend) : a;
    }
    const time = frame.time + blend*(next.time-frame.time) + Math.max(0,aftermath);
    let count=0;
    for(let i=eventIndex-1;i>=0 && count<24;i--){
      const e=events[i];
      if (time-e.time>.075) break;
      if (e.type!=='ray' || e.value?.length!==7) continue;
      const [x,y,z,dx,dy,dz,length]=e.value;
      const head=Math.min(length,Math.max(0,time-e.time)*270);
      const tail=Math.max(0,head-2.6);
      const j=count++*6;
      rays[j]=x+dx*tail; rays[j+1]=y+dy*tail; rays[j+2]=z+dz*tail;
      rays[j+3]=x+dx*head; rays[j+4]=y+dy*head; rays[j+5]=z+dz*head;
    }
    geometry.setDrawRange(0,count*2);
    geometry.attributes.position.needsUpdate=count>0;
    const age = Math.max(0,time-data[eye+7]);
    const gun = replayWeapons[data[eye+6]] ?? 'carbine';
    const droneView = frame.kinds?.[killer] && frame.kinds[killer] !== 'soldier';
    viewmodel.model.visible = !droneView;
    if (gun !== equipped) { viewmodel.setWeapon(gun); equipped = gun; }
    const cycle = boltProgress(weapons[gun],age*1000);
    const aim = pose(eye,9,0) * (1-THREE.MathUtils.smoothstep(cycle,0,.26));
    shotMotion(motion,gun,age,aim,data[eye+7]);
    camera.fov = world.fov - (gun === 'l96' ? 53 : 24) * aim;
    renderer.getSize(size);
    camera.aspect = rect.width / Math.max(1,rect.height);
    camera.updateProjectionMatrix();
    camera.position.set(value(eye,0),value(eye,1)-(killer && !frame.kinds ? pose(eye,2,0)*world.rigCrouch : 0),value(eye,2));
    camera.rotation.set(value(eye,4)+motion.pitch*.16,value(eye,3),0);
    camera.updateMatrixWorld(true);
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    const grip = firstPerson(gun);
    const projectionScale = THREE.MathUtils.lerp(grip.size,grip.aimedSize,aim) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
      / Math.tan(THREE.MathUtils.degToRad(world.fov / 2));
    weaponView.scale.set(projectionScale, projectionScale, 1);
    viewmodel.model.position.set(grip.x,grip.y+motion.y,grip.z+motion.z);
    viewmodel.model.rotation.set(grip.pitch*(1-aim)+motion.pitch,grip.yaw*(1-aim)+motion.yaw,grip.roll*(1-aim)+motion.roll);
    sight.copy(viewmodel.sightCenter).applyQuaternion(viewmodel.model.quaternion).negate();
    sight.z -= grip.relief - motion.z;
    viewmodel.model.position.lerp(sight, aim);
    viewmodel.dot.visible = aim > .75 && !viewmodel.suppressSightDot;
    viewmodel.poseReload(pose(eye,8,0),aim,motion.z*12,time,cycle);
    viewmodel.flash.setStrength(Math.max(0,1-age/.055));
    for (const model of ghosts.values()) model.root.visible = false;
    for (let i=0; i<data.length; i+=stride) {
      const id = i/stride, falling = id === victim && aftermath >= 0;
      if (id === killer || (!data[i+5] && !falling)) continue;
      const x = value(i,0), z = value(i,2), ground = pose(i,7,0);
      bounds.center.set(x,ground+.9,z);
      if (!frustum.intersectsSphere(bounds)) continue;
      const kind = frame.kinds?.[id];
      const drone = kind && kind !== 'soldier';
      const key = drone ? id+'-'+kind : id*replayWeapons.length+data[i+6];
      const model = ghosts.get(key) ?? ghosts.get('sample-'+(drone ? kind : (replayWeapons[data[i+6]] ?? 'carbine')));
      if(!model) throw Error('Unregistered replay rig '+key);
      model.root.visible = true;
      model.root.position.set(x,ground,z);
      model.root.rotation.y = value(i,3)+Math.PI;
      if(drone) continue;
      model.reset();
      const h=id*3, reactions=frame.reactions;
      const side=reactions?.[h+1] ?? 1;
      const shotAge = time-data[i+7];
      model.pose(pose(i,0,0),pose(i,1,0),pose(i,2,0),-value(i,4),Math.exp(-Math.max(0,shotAge)*22),reactions?.[h] ?? 0,side,
        pose(i,3,0),pose(i,4,1),pose(i,5,1.28),pose(i,6,1),pose(i,8,0),reactionZones[reactions?.[h+2]],time);
      model.showFlash(shotAge >= 0 && shotAge < .055);
      if (falling) model.fall(THREE.MathUtils.smoothstep(aftermath,0,.48),side);
    }
    hidden.length = 0;
    const shadow = renderer.shadowMap.needsUpdate;
    // Borrow the first-person light rig for the replay camera. Moving (not cloning) keeps
    // the scene's light count identical, so no new programs are linked, and the replay
    // weapon is lit like the player's.
    const lightHost = lightRig?.[0]?.parent ?? null;
    if (lightRig) for (const light of lightRig) camera.add(light);
    try {
      for (const a of battle?.match.actors ?? []) {
        if (!a.model) continue;
        for (const mesh of [a.model.root,a.model.beam]) if (mesh.visible) { hidden.push(mesh); mesh.visible=false; }
      }
      if (battle?.bodies.visible) { hidden.push(battle.bodies); battle.bodies.visible=false; }
      replayScene.visible = true;
      renderer.shadowMap.needsUpdate = false;
      const bottom = size.y-rect.bottom;
      renderer.setViewport(rect.left,bottom,rect.width,rect.height);
      renderer.setScissor(rect.left,bottom,rect.width,rect.height);
      renderer.setScissorTest(true);
      drawView(camera);
    } finally {
      renderer.setScissorTest(false);
      renderer.setViewport(0,0,size.x,size.y);
      replayScene.visible = false;
      for (const mesh of hidden) mesh.visible = true;
      if (lightRig && lightHost) for (const light of lightRig) lightHost.add(light);
      renderer.shadowMap.needsUpdate = shadow;
    }
    return true;
  };

  // Replay rigs are built once, up front, while the loading bar is still on screen.
  //
  // Why this cannot be lazy: the first render of a rig links roughly ten PBR shader
  // programs, and on a real GPU driver a single first-use link can block the main thread
  // for 50-300 ms. Building two rigs during the fall (the old schedule) still left the
  // killcam's first frame paying for a dozen programs at exactly the moment the player
  // notices a freeze. Building every roster rig during loading and compiling it with the
  // *replay* camera removes that stall from gameplay entirely.
  function keyFor(id, gun, kind) {
    return kind && kind !== 'soldier' ? id + '-' + kind : id * replayWeapons.length + gun;
  }
  render.prewarm = function prewarm(actors) {
    if (!actors) return 0;
    let built = 0;
    for (const actor of actors) {
      if (!actor || !actor.weapon) continue;
      const gun = Math.max(0, replayWeapons.indexOf(actor.weapon));
      const key = keyFor(actor.id, gun, actor.kind);
      if (ghosts.has(key)) continue;
      ghost(key, gun, actor.kind);built++;
      // The local actor can change loadout. Each concurrent actor has its own rig;
      // sharing a weapon sample between actors would overwrite their poses.
      if(actor.id===0)for(let id=0;id<replayWeapons.length;id++)ghost(keyFor(0,id),id);
    }
    return built;
  };
  // Kept for callers that signal replay readiness; playback never creates rigs.
  render.warm = () => null;
  render.drawWarm = async () => {
    const lightHost=lightRig?.[0]?.parent;
    const prior=replayScene.visible;
    const warm=createWarmRegistry();
    warm.register('replay',replayScene);
    if(lightRig)for(const light of lightRig)camera.add(light);
    try {
      // The registry preserves hidden lights, so show their host before saving.
      replayScene.visible=true;
      camera.position.set(0,2.2,8);camera.lookAt(0,1,0);camera.updateMatrixWorld(true);
      viewmodel.flash.setStrength(.1);
      await warm.draw(()=>drawView(camera));
    } finally {
      replayScene.visible=prior;
      if(lightHost)for(const light of lightRig)lightHost.add(light);
      viewmodel.flash.setStrength(0);
    }
  };
  // One rig per weapon (and one per drone kind) is enough to link every program the
  // replay camera can ask for: shader programs are cached per material variant, not per
  // actor, so later rigs reuse them and only pay for the model clone. Mission mode uses
  // this instead of the full battle roster.
  render.prewarmSamples = function prewarmSamples() {
    for (let gun = 0; gun < replayWeapons.length; gun++) {
      const key = 'sample-' + replayWeapons[gun];
      if (ghosts.has(key)) continue;
      ghost(key, gun);
    }
    for (const kind of ['drone', 'scout', 'armor']) {
      const key = 'sample-' + kind;
      if (ghosts.has(key)) continue;
      ghost(key, 0, kind);
    }
    return ghosts.size;
  };
  // Create the replay group's programs. game.js binds every program once after this so
  // the driver's first-use link cost is paid during loading, not on the first killcam frame.
  render.compile = () => renderer.compileAsync(replayScene, camera, scene);
  // The killcam draws the whole dock from the killer's eye, so every scene material also
  // needs the programs for *this* camera's configuration, not just the player camera's.
  render.compileScene = () => renderer.compileAsync(scene, camera);

  Object.defineProperty(render, 'rigs', { get: () => ghosts.size });
  return render;
}
