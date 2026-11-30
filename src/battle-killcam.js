import {replayWeapons} from './weapons.js';
import * as THREE from 'three';
import { shotMotion } from './frontline-motion.js';

// Replay actors have their own rigs. The simulation can respawn and move the live actors independently.
export function createKillerView(renderer, scene, makeSoldier, viewmodel) {
  const camera = new THREE.PerspectiveCamera(74, 1, .02, 450);
  camera.rotation.order = 'YXZ';
  const replayScene = new THREE.Group();
  const ghosts = new Map();
  const size = new THREE.Vector2(), motion = {};
  const sight = new THREE.Vector3();
  const frustum = new THREE.Frustum(), projection = new THREE.Matrix4();
  const bounds = new THREE.Sphere(new THREE.Vector3(), 1.4);
  replayScene.visible = false;
  replayScene.add(camera);
  camera.add(viewmodel.model);
  scene.add(replayScene);
  let equipped = '';
  return function render(battle, {frame, next, blend, killer, victim, stride, aftermath}) {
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
    const age = Math.max(0,time-data[eye+7]);
    const gun = replayWeapons[data[eye+6]] ?? 'carbine';
    if (gun !== equipped) { viewmodel.setWeapon(gun); equipped = gun; }
    const aim = pose(eye,9,0);
    shotMotion(motion,gun,age,aim,data[eye+7]);
    camera.fov = 74 - (gun === 'l96' ? 49 : 19) * aim;
    renderer.getSize(size);
    camera.aspect = size.x / Math.max(1,size.y);
    camera.updateProjectionMatrix();
    camera.position.set(value(eye,0),value(eye,1)-.08,value(eye,2));
    camera.rotation.set(value(eye,4)+motion.pitch*.16,value(eye,3),0);
    camera.updateMatrixWorld(true);
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    viewmodel.model.position.set(.105,-.10+motion.y,-.30+motion.z);
    viewmodel.model.rotation.set(.02+motion.pitch,.06+motion.yaw,.015+motion.roll);
    sight.copy(viewmodel.sightCenter).applyQuaternion(viewmodel.model.quaternion).negate();
    sight.z -= .235 - motion.z;
    viewmodel.model.position.lerp(sight, aim);
    viewmodel.dot.visible = aim > .75;
    viewmodel.poseReload(pose(eye,8,0),aim,motion.z*12,time);
    viewmodel.flash.setStrength(Math.max(0,1-age/.055));
    for (const model of ghosts.values()) model.root.visible = false;
    for (let i=0; i<data.length; i+=stride) {
      const id = i/stride, falling = id === victim && aftermath >= 0;
      if (id === killer || (!data[i+5] && !falling)) continue;
      const x = value(i,0), z = value(i,2), ground = pose(i,7,0);
      bounds.center.set(x,ground+.9,z);
      if (!frustum.intersectsSphere(bounds)) continue;
      const key = id*replayWeapons.length+data[i+6];
      let model = ghosts.get(key);
      if (!model) {
        model = makeSoldier(replayWeapons[data[i+6]] ?? 'carbine');
        ghosts.set(key,model);
        replayScene.add(model.root);
      }
      model.root.visible = true;
      model.root.position.set(x,ground,z);
      model.root.rotation.y = value(i,3)+Math.PI;
      model.reset();
      const shotAge = time-data[i+7];
      model.pose(pose(i,0,0),pose(i,1,0),pose(i,2,0),-value(i,4),Math.exp(-Math.max(0,shotAge)*22),0,1,
        pose(i,3,0),pose(i,4,1),pose(i,5,1.28),pose(i,6,1));
      model.showFlash(shotAge >= 0 && shotAge < .055);
      if (falling) model.fall(THREE.MathUtils.smoothstep(aftermath,0,.48),1);
    }
    const hidden = [];
    const shadow = renderer.shadowMap.needsUpdate;
    try {
      for (const a of battle.match.actors) {
        if (!a.model) continue;
        for (const mesh of [a.model.root,a.model.beam]) if (mesh.visible) { hidden.push(mesh); mesh.visible=false; }
      }
      if (battle.bodies.visible) { hidden.push(battle.bodies); battle.bodies.visible=false; }
      replayScene.visible = true;
      renderer.shadowMap.needsUpdate = false;
      renderer.render(scene,camera);
    } finally {
      replayScene.visible = false;
      for (const mesh of hidden) mesh.visible = true;
      renderer.shadowMap.needsUpdate = shadow;
    }
    return true;
  };
}
