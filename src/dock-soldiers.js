import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

function rifle() {
  const group = new THREE.Group();
  const receiver = new THREE.MeshStandardMaterial({ color: 0x313739, roughness: .63, metalness: .48 });
  const polymer = new THREE.MeshStandardMaterial({ color: 0x262a27, roughness: .86 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x484b47, roughness: .51, metalness: .55 });
  function part(material, x, y, z, w, h, d) {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 1, .009), material);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  }
  part(receiver, 0, 0, .04, .075, .083, .28);
  part(polymer, 0, -.012, .255, .067, .063, .19);
  part(steel, 0, .002, .405, .031, .032, .17);
  part(steel, 0, .003, .494, .043, .043, .065);
  part(polymer, 0, -.027, -.212, .063, .077, .24);
  part(polymer, 0, -.069, -.036, .054, .104, .061).rotation.x = .24;
  part(receiver, 0, -.081, .120, .062, .134, .085).rotation.x = -.18;
  part(receiver, 0, .05, .021, .036, .037, .079);
  const muzzle = new THREE.Object3D();
  muzzle.position.z = .536;
  const flash = new THREE.Mesh(new THREE.IcosahedronGeometry(.096, 0), new THREE.MeshBasicMaterial({
    color: new THREE.Color(3.2, 1.18, .39), transparent: true, opacity: .87, depthWrite: false,
  }));
  flash.scale.set(.62, .59, 1.7);
  flash.visible = false;
  muzzle.add(flash);
  group.add(muzzle);
  return { group, muzzle, flash };
}

function contactMap() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext('2d');
  const falloff = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  falloff.addColorStop(0, '#05080cba');
  falloff.addColorStop(1, '#05080c00');
  ctx.fillStyle = falloff;
  ctx.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(canvas);
}

function createRig(model, root) {
  const bones = model.getObjectsByProperty('isBone', true);
  const find = name => bones.find(bone => bone.name.includes(name));
  const hands = ['Right', 'Left'].map(side => chain(find(side + 'Arm_'), find(side + 'ForeArm_'), find(side + 'Hand_')));
  const legs = ['Right', 'Left'].map(side => chain(find(side + 'UpLeg_'), find(side + 'Leg_'), find(side + 'Foot_')));
  const head = find('Head_');
  const headRest = head?.quaternion.clone();
  const shoulder = new THREE.Vector3(), joint = new THREE.Vector3(), end = new THREE.Vector3();
  const axis = new THREE.Vector3(), bend = new THREE.Vector3(), first = new THREE.Vector3(), second = new THREE.Vector3();
  const endGoal = new THREE.Vector3(), rigGoal = new THREE.Vector3(), pole = new THREE.Vector3();
  const worldTurn = new THREE.Quaternion(), parentTurn = new THREE.Quaternion();
  const muzzlePoint = new THREE.Vector3();

  function chain(upper, lower, tip) {
    if (!upper || !lower || !tip) return null;
    const floor = root.worldToLocal(tip.getWorldPosition(new THREE.Vector3()));
    return { upper, lower, tip, floor, upperRest: upper.quaternion.clone(), lowerRest: lower.quaternion.clone() };
  }

  function turn(bone, from, to) {
    worldTurn.setFromUnitVectors(from.normalize(), to.normalize());
    bone.parent.getWorldQuaternion(parentTurn).invert();
    worldTurn.premultiply(parentTurn).multiply(parentTurn.invert());
    bone.quaternion.premultiply(worldTurn);
  }

  function solve(limb, target, poleDirection) {
    if (!limb) return;
    const { upper, lower, tip, upperRest, lowerRest } = limb;
    upper.quaternion.copy(upperRest);
    lower.quaternion.copy(lowerRest);
    upper.getWorldPosition(shoulder);
    lower.getWorldPosition(joint);
    tip.getWorldPosition(end);
    const a = shoulder.distanceTo(joint), b = joint.distanceTo(end);
    axis.subVectors(target, shoulder);
    const length = axis.length();
    if (length < 1e-5) return;
    axis.multiplyScalar(1 / length);
    const reach = THREE.MathUtils.clamp(length, Math.abs(a - b) + .008, a + b - .008);
    const along = (a * a - b * b + reach * reach) / (2 * reach);
    bend.copy(poleDirection).addScaledVector(axis, -poleDirection.dot(axis)).normalize();
    rigGoal.copy(shoulder).addScaledVector(axis, along).addScaledVector(bend, Math.sqrt(Math.max(0, a * a - along * along)));
    endGoal.copy(shoulder).addScaledVector(axis, reach);
    turn(upper, first.subVectors(joint, shoulder), second.subVectors(rigGoal, shoulder));
    lower.getWorldPosition(joint);
    tip.getWorldPosition(end);
    turn(lower, first.subVectors(end, joint), second.subVectors(endGoal, joint));
  }

  return function pose(gun, gait, moving, crouch, pitch) {
    for (let i = 0; i < legs.length; i++) {
      const leg = legs[i];
      if (!leg) continue;
      const step = gait + i * Math.PI;
      const goal = rigGoal.copy(leg.floor);
      goal.z += Math.cos(step) * .27 * moving;
      goal.y += Math.max(0, Math.sin(step)) * .15 * moving;
      root.localToWorld(goal);
      pole.set(i ? .10 : -.10, .06, 1).applyQuaternion(root.quaternion);
      solve(leg, goal, pole);
    }
    for (let i = 0; i < hands.length; i++) {
      muzzlePoint.set(i ? .016 : -.028, i ? -.046 : -.061, i ? .275 : -.045);
      gun.localToWorld(muzzlePoint);
      pole.set(i ? .65 : -.65, -1, .10).applyQuaternion(root.quaternion);
      solve(hands[i], muzzlePoint, pole);
    }
    if (head) {
      head.quaternion.copy(headRest);
      head.rotateX(.16 * crouch - pitch * .15);
    }
  };
}

function helmetShell() {
  // Shape the lower edge around the ears; the shell is deeper at the nape.
  const geometry = new THREE.SphereGeometry(1,40,18,0,Math.PI*2,0,Math.PI*.54);
  const positions = geometry.attributes.position;
  for (let i=0; i<positions.count; i++) {
    const x=positions.getX(i), y=positions.getY(i), z=positions.getZ(i);
    const edge = 1 - THREE.MathUtils.smoothstep(y,0,.65);
    positions.setY(i,y + edge*(.20*x*x + .15*z));
  }
  geometry.computeVertexNormals();
  return geometry;
}

export async function loadDockSoldiers() {
  const { scene } = await new GLTFLoader().loadAsync('/characters/dock-soldier.glb');
  const materials = new Set();
  scene.traverse(mesh => {
    if (!mesh.isMesh) return;
    materials.add(mesh.material);
    if (mesh.material.name === 'HeadphonesT') mesh.visible = false;
  });
  for (const material of materials) {
    for (const map of [material.map, material.normalMap, material.roughnessMap]) {
      if (map) map.anisotropy = 8;
    }
  }
  const shell = helmetShell();
  const edgePoints = [];
  const shellPositions = shell.attributes.position;
  for (let i = shellPositions.count - 41; i < shellPositions.count-1; i++) {
    edgePoints.push(new THREE.Vector3().fromBufferAttribute(shellPositions,i));
  }
  const binding = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edgePoints,true),48,.027,6,true);
  const bindingMaterial = new THREE.MeshStandardMaterial({color:0x464637,roughness:.81});
  const helmetCover = new THREE.MeshStandardMaterial({
    map: await new THREE.TextureLoader().loadAsync('/materials/field-ripstop.webp'),
    color:0xc0baa2, roughness:.91, side:THREE.DoubleSide,
  });
  helmetCover.map.colorSpace = THREE.SRGBColorSpace;
  helmetCover.map.anisotropy = 8;
  const bounds = new THREE.Box3().setFromObject(scene, true);
  const center = bounds.getCenter(new THREE.Vector3());
  const scale = 1.82 / (bounds.max.y - bounds.min.y);
  const shadowMaterial = new THREE.MeshBasicMaterial({ map: contactMap(), transparent: true, depthWrite: false });
  const shadowPlane = new THREE.PlaneGeometry(.89, .68);
  return Array.from({ length: 3 }, () => {
    const root = new THREE.Group();
    const model = clone(scene);
    model.scale.multiplyScalar(scale);
    model.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
    const baseHeight = model.position.y;
    const body = new THREE.Group();
    body.add(model);
    const weapon = rifle();
    body.add(weapon.group);
    root.add(body);
    root.updateMatrixWorld(true);
    const cap = model.getObjectsByProperty('isMesh',true).find(mesh => mesh.material.name === 'GreenCap');
    const head = model.getObjectsByProperty('isBone',true).find(b => b.name.includes('Head_'));
    if (cap && head) {
      const bounds = new THREE.Box3().setFromObject(cap,true);
      const center = bounds.getCenter(new THREE.Vector3());
      const size = bounds.getSize(new THREE.Vector3());
      const helmet = new THREE.Mesh(shell,helmetCover);
      helmet.add(new THREE.Mesh(binding,bindingMaterial));
      helmet.scale.set(size.x*.67,.098,size.z*.47);
      helmet.position.set(center.x,bounds.max.y-.066,center.z-size.z*.045);
      root.add(helmet);
      head.attach(helmet);
      cap.visible = false;
    }
    const shadow = new THREE.Mesh(shadowPlane, shadowMaterial);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = -.009;
    root.add(shadow);
    const pose = createRig(model, root);
    return {
      root,
      muzzle: weapon.muzzle,
      showFlash(visible) { weapon.flash.visible = visible; },
      reset() {
        body.position.set(0, 0, 0);
        body.rotation.set(0, 0, 0);
        model.position.y = baseHeight;
        weapon.flash.visible = false;
      },
      fall(amount, sign) {
        body.rotation.x = -1.43 * amount;
        body.rotation.z = sign * (.36 * amount + .11 * Math.sin(amount * Math.PI));
        body.position.y = .09 * amount;
        model.position.y = baseHeight;
        weapon.flash.visible = false;
      },
      pose(gait, moving, crouch, pitch, recoil, flinch = 0, side = 1) {
        body.rotation.x = -.10 * flinch;
        body.rotation.z = side * .12 * flinch;
        model.position.y = baseHeight - crouch * .34 + Math.abs(Math.sin(gait)) * .026 * moving;
        weapon.group.position.set(-.15, 1.39 - crouch * .34, .135 - recoil * .049);
        weapon.group.rotation.set(pitch + recoil * .09, crouch * .05, -.07);
        pose(weapon.group, gait, moving, crouch, pitch);
      },
    };
  });
}
