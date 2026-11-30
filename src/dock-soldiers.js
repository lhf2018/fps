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
  const muzzlePoint = new THREE.Vector3(), footGoal = new THREE.Vector3();
  const footRotation = new THREE.Quaternion(), rootRotation = new THREE.Quaternion();
  const pitchAxis = new THREE.Vector3(1,0,0), yawAxis = new THREE.Vector3(0,1,0);
  for(const leg of legs){
    if(!leg)continue;
    leg.restFoot = leg.tip.getWorldQuaternion(new THREE.Quaternion());
    const toe = leg.tip.children.find(child=>child.isBone);
    if(toe){
      const forward = root.worldToLocal(toe.getWorldPosition(new THREE.Vector3())).sub(leg.floor);
      leg.restFoot.premultiply(footRotation.setFromAxisAngle(yawAxis,-.72*Math.atan2(forward.x,forward.z)));
    }
  }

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
    const reach = THREE.MathUtils.clamp(length, Math.abs(a - b) + .002, a + b - .002);
    const along = (a * a - b * b + reach * reach) / (2 * reach);
    bend.copy(poleDirection).addScaledVector(axis, -poleDirection.dot(axis)).normalize();
    rigGoal.copy(shoulder).addScaledVector(axis, along).addScaledVector(bend, Math.sqrt(Math.max(0, a * a - along * along)));
    endGoal.copy(shoulder).addScaledVector(axis, reach);
    turn(upper, first.subVectors(joint, shoulder), second.subVectors(rigGoal, shoulder));
    lower.getWorldPosition(joint);
    tip.getWorldPosition(end);
    turn(lower, first.subVectors(end, joint), second.subVectors(endGoal, joint));
  }

  return function pose(gun, gait, moving, crouch, pitch, travelX, travelZ, cycleLength) {
    root.getWorldQuaternion(rootRotation);
    for (let i = 0; i < legs.length; i++) {
      const leg = legs[i];
      if (!leg) continue;
      const phase=(gait/(2*Math.PI)+i*.5)%1;
      const swing=Math.max(0,phase*2-1);
      // On the support half-cycle the boot travels backwards exactly as far as the root advances.
      const along=(phase<.5 ? .25-phase : -.25+.5*swing*swing*(3-2*swing))*cycleLength*moving;
      const lift=Math.sin(swing*Math.PI)**2;
      footGoal.copy(leg.floor);
      footGoal.x += travelX*along;
      footGoal.z += travelZ*along;
      footGoal.y += lift*.084*moving;
      root.localToWorld(footGoal);
      pole.set(i ? .10 : -.10, .06, 1).applyQuaternion(root.quaternion);
      solve(leg, footGoal, pole);
      leg.tip.parent.getWorldQuaternion(parentTurn).invert();
      leg.tip.quaternion.copy(parentTurn).multiply(rootRotation)
        .multiply(footRotation.setFromAxisAngle(pitchAxis,.16*Math.sin(swing*2*Math.PI)*moving*travelZ))
        .multiply(leg.restFoot);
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
  const loader = new THREE.TextureLoader();
  const [clothColor,clothNormal]=await Promise.all(['field-ripstop.webp','field-ripstop-normal.webp']
    .map(name=>loader.loadAsync('/materials/'+name)));
  const helmetCover = new THREE.MeshStandardMaterial({
    map: clothColor, normalMap:clothNormal, normalScale:new THREE.Vector2(.42,.42),
    color:0xc0baa2, roughness:.91, side:THREE.DoubleSide,
  });
  helmetCover.map.colorSpace = THREE.SRGBColorSpace;
  helmetCover.map.anisotropy = 8;
  const bounds = new THREE.Box3().setFromObject(scene, true);
  const center = bounds.getCenter(new THREE.Vector3());
  const scale = 1.82 / (bounds.max.y - bounds.min.y);
  // Shared geometry for the stitched band, clips and rectangular front mount.
  const helmetTrim = new THREE.MeshStandardMaterial({color:0x373a32,roughness:.71,metalness:.22});
  const mountShape=new RoundedBoxGeometry(.46,.32,.14,2,.035);
  const railShape=new RoundedBoxGeometry(.11,.18,.79,2,.045);
  const shadowMaterial = new THREE.MeshBasicMaterial({ map: contactMap(), transparent: true, depthWrite: false });
  const shadowPlane = new THREE.PlaneGeometry(.89, .68);
  function createSoldier(shotgun = null) {
    const root = new THREE.Group();
    const model = clone(scene);
    model.scale.multiplyScalar(scale);
    model.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
    const baseHeight = model.position.y;
    const body = new THREE.Group();
    body.add(model);
    const weapon = rifle();
    if(shotgun){
      for(const part of weapon.group.children) if(part!==weapon.muzzle) part.visible=false;
      weapon.group.add(shotgun);
      weapon.muzzle.position.z=.63;
    }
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
      const mount=new THREE.Mesh(mountShape,helmetTrim);
      mount.position.set(0,.35,.86);
      mount.rotation.x=-.24;
      helmet.add(mount);
      for(const side of [-1,1]){
        const rail=new THREE.Mesh(railShape,helmetTrim);
        rail.position.set(side*.88,.06,-.03);
        rail.rotation.z=side*.09;
        helmet.add(rail);
      }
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
      get fallAngle() { return body.rotation.x; },
      fall(amount, sign) {
        body.rotation.y = 0;
        body.rotation.x = -1.43 * amount;
        body.rotation.z = sign * (.36 * amount + .11 * Math.sin(amount * Math.PI));
        body.position.y = .09 * amount;
        model.position.y = baseHeight;
        weapon.flash.visible = false;
      },
      pose(gait, moving, crouch, pitch, recoil, flinch = 0, side = 1, travelX=0, travelZ=1, cycleLength=1.28, ready=1) {
        body.rotation.x = -.16 * flinch;
        const lateral = moving * travelX;
        body.rotation.z = side * .12 * flinch - lateral * .085;
        body.rotation.y = -.18 * lateral;
        body.rotation.x += .045 * moving - .045 * recoil;
        // Riposte's procedural support-leg shift and bob, retargeted to the GLB's pelvis.
        const mid = gait - .52 * Math.PI;
        const rise = (Math.cos(2 * mid) * .022 * (1 - .4 * ready) - .02 - .035 * ready) * moving;
        body.rotation.z -= Math.cos(mid) * .045 * moving;
        model.position.y = baseHeight - crouch * .34 + rise;
        weapon.group.position.set(-.15, 1.39 - crouch * .34 + rise*.75, .135 - recoil * .049);
        const low = 1 - ready;
        weapon.group.position.y -= low * .17;
        weapon.group.rotation.set(pitch + low * .48 + recoil * .09, crouch * .05 + lateral * .18, -.07 - low * .12);
        model.position.x = -center.x * scale - Math.cos(mid) * .02 * moving * (1 - crouch * .5);

        pose(weapon.group, gait, moving, crouch, pitch, travelX, travelZ, cycleLength);
      },
    };
  }
  const soldiers = Array.from({length:3}, () => createSoldier());
  soldiers.createSoldier = createSoldier;
  return soldiers;
}
