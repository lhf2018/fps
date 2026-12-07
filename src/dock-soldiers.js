import {soldierFall, walkSwing, runSwing} from './character-motion.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {world, rifleAnchors} from './world-scale.js';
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
  const magazine = part(receiver, 0, -.081, .120, .062, .134, .085);
  magazine.rotation.x = -.18;
  part(receiver, 0, .05, .021, .036, .037, .079);
  for (const material of [receiver,polymer,steel]) {
    const parts = group.children.filter(mesh=>mesh.material===material && mesh!==magazine);
    for (const mesh of parts) {
      mesh.updateMatrix();
      mesh.geometry.applyMatrix4(mesh.matrix);
      group.remove(mesh);
    }
    group.add(new THREE.Mesh(mergeGeometries(parts.map(mesh=>mesh.geometry)),material));
    for (const mesh of parts) mesh.geometry.dispose();
  }
  const muzzle = new THREE.Object3D();
  muzzle.position.fromArray(rifleAnchors.muzzle);
  const flash = new THREE.Mesh(new THREE.IcosahedronGeometry(.096, 0), new THREE.MeshBasicMaterial({
    color: new THREE.Color(3.2, 1.18, .39), transparent: true, opacity: .87, depthWrite: false,
  }));
  flash.scale.set(.62, .59, 1.7);
  flash.visible = false;
  muzzle.add(flash);
  group.add(muzzle);
  return { group, muzzle, flash, magazine };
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
  // Map actor-space yaw, roll and pitch to each joint's rest axes once.
  const localTurn = new THREE.Quaternion(), angles = new THREE.Euler(0,0,0,'YXZ');
  function jointDriver(name) {
    const bone = find(name);
    if (!bone) return () => {};
    const rest = bone.quaternion.clone();
    const basis = bone.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(root.getWorldQuaternion(new THREE.Quaternion()));
    const inverse = basis.clone().invert();
    return (pitch,yaw,roll) => {
      localTurn.setFromEuler(angles.set(pitch,yaw,roll,'YXZ'));
      bone.quaternion.copy(rest).multiply(basis).multiply(localTurn).multiply(inverse);
    };
  }
  const pelvis = jointDriver('Hips_'), spine = jointDriver('Spine1_');
  const chest = jointDriver('Spine2_'), neck = jointDriver('Neck_');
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

  const walk = walkSwing.sampler(), run = runSwing.sampler();
  const walkFrame = [], runFrame = [];
  return function pose(gun, gait, moving, crouch, pitch, travelX, travelZ, cycleLength, reload, headHit, ready, breath, recoil) {
    const swingYaw = Math.sin(gait) * moving * travelZ;
    const transfer = Math.cos(gait) * moving;
    const settle = Math.sin(Math.PI*reload);
    pelvis(.025*moving + .10*crouch, .115*swingYaw, -.055*transfer);
    spine(.065*ready + .045*moving - .06*crouch + .013*breath, -.085*swingYaw, .037*transfer);
    chest(.055*ready - .11*recoil, -.10*ready - .065*swingYaw + .14*settle, .035*ready);
    neck(-.075*ready - .014*breath, .075*ready + .035*swingYaw, -.03*ready);
    root.getWorldQuaternion(rootRotation);
    for (let i = 0; i < legs.length; i++) {
      const leg = legs[i];
      if (!leg) continue;
      const phase=(gait/(2*Math.PI)+i*.5)%1;
      const swing=Math.max(0,phase*2-1);
      // On the support half-cycle the boot travels backwards exactly as far as the root advances.
      walk(swing, walkFrame);
      run(swing, runFrame);
      const runWeight = THREE.MathUtils.smoothstep(cycleLength, 1.15, 1.65);
      const reach = THREE.MathUtils.lerp(walkFrame[0],runFrame[0],runWeight);
      const lift = THREE.MathUtils.lerp(walkFrame[1],runFrame[1],runWeight);
      const ankle = phase < .5 ? .19 - .43 * phase * 2 : THREE.MathUtils.lerp(walkFrame[2],runFrame[2],runWeight);
      const along=(phase<.5 ? .25-phase : -.25+.5*reach)*cycleLength*moving;
      footGoal.copy(leg.floor);
      footGoal.x += travelX*along;
      footGoal.z += travelZ*along;
      footGoal.x += (i ? -.024 : .024)*lift*moving;
      footGoal.y += lift*(.074 + .057*Math.min(1,cycleLength/1.5))*moving;
      root.localToWorld(footGoal);
      if(phase<.5 && moving>.1){
        if(!leg.plant || leg.lastPhase>=.5 || leg.plant.distanceTo(footGoal)>.6)leg.plant=footGoal.clone();
        footGoal.copy(leg.plant);
      }else leg.plant=null;
      leg.lastPhase=phase;
      pole.set(i ? .10 : -.10, .06, 1).applyQuaternion(root.quaternion);
      solve(leg, footGoal, pole);
      leg.tip.parent.getWorldQuaternion(parentTurn).invert();
      leg.tip.quaternion.copy(parentTurn).multiply(rootRotation)
        .multiply(footRotation.setFromAxisAngle(pitchAxis,ankle*moving*travelZ))
        .multiply(leg.restFoot);
    }
    for (let i = 0; i < hands.length; i++) {
      muzzlePoint.fromArray(i ? (gun.userData.weapon?.support ?? rifleAnchors.support) : (gun.userData.weapon?.grip ?? rifleAnchors.grip));
      if (i && reload > 0) {
        const reach = Math.min(1, reload*6, (1-reload)*6);
        muzzlePoint.lerp(rigGoal.fromArray(gun.userData.weapon?.magazine ?? rifleAnchors.magazine),reach);
        muzzlePoint.y -= .13*Math.sin(Math.PI*reload)*reach;
      }
      gun.localToWorld(muzzlePoint);
      pole.set(i ? .65 : -.65, -1, .10).applyQuaternion(root.quaternion);
      solve(hands[i], muzzlePoint, pole);
    }
    if (head) {
      head.quaternion.copy(headRest);
      head.rotateX(.16 * crouch - pitch * .15 - headHit*.24);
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
  const scale = world.height / (bounds.max.y - bounds.min.y);
  // Shared geometry for the stitched band, clips and rectangular front mount.
  const helmetTrim = new THREE.MeshStandardMaterial({color:0x373a32,roughness:.71,metalness:.22});
  const mountShape=new RoundedBoxGeometry(.46,.32,.14,2,.035);
  const railShape=new RoundedBoxGeometry(.11,.18,.79,2,.045);
  const shadowMaterial = new THREE.MeshBasicMaterial({ map: contactMap(), transparent: true, depthWrite: false });
  const shadowPlane = new THREE.PlaneGeometry(.89, .68);
  const rifleTemplate = rifle();
  for(const key of ['muzzle','flash','magazine']) rifleTemplate[key].name = 'rig-' + key;
  const teamTint = {
    blue: new THREE.Color(0.60, 0.76, 1.0),
    red: new THREE.Color(1.0, 0.74, 0.56),
  };
  const teamCover = {
    blue: new THREE.Color(0x67839c),
    red: new THREE.Color(0xb08460),
  };
  function createSoldier(shotgun = null, team = 'red') {
    const root = new THREE.Group();
    const model = clone(scene);
    const tint = teamTint[team] ?? teamTint.blue;
    // Clone fabrics per soldier so the two teams read differently at distance
    // without tinting faces, hands or the weapon.
    model.traverse(mesh => {
      if (!mesh.isMesh || !mesh.material || /Head|Eye/i.test(mesh.material.name)) return;
      mesh.material = mesh.material.clone();
      if (/Pads|Puches|Plate|Mil_Suit_R5$|Mil_Suit_R5\./i.test(mesh.material.name)) {
        mesh.material.color.multiply(tint);
      }
    });
    model.scale.multiplyScalar(scale);
    model.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
    const baseHeight = model.position.y;
    const body = new THREE.Group();
    body.add(model);
    const group = rifleTemplate.group.clone();
    const weapon = {group,muzzle:group.getObjectByName('rig-muzzle'),flash:group.getObjectByName('rig-flash'),
      magazine:group.getObjectByName('rig-magazine')};
    if(shotgun){
      for(const part of weapon.group.children) if(part!==weapon.muzzle) part.visible=false;
      weapon.group.add(shotgun);
      weapon.group.userData.weapon=shotgun.userData.weapon;
      weapon.muzzle.position.fromArray(shotgun.userData.weapon?.muzzle ?? rifleAnchors.muzzle);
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
      const cover = helmetCover.clone();
      cover.color.lerp(teamCover[team] ?? teamCover.blue, .82);
      const helmet = new THREE.Mesh(shell,cover);
      const band = bindingMaterial.clone();
      band.color.set(team === 'red' ? 0xe06a4c : 0x4d9de0);
      band.emissive?.set(team === 'red' ? 0x38130b : 0x08243d);
      helmet.add(new THREE.Mesh(binding, band));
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
      helmet.scale.set(size.x*.59,.090,size.z*.45);
      helmet.position.set(center.x,bounds.max.y-.066,center.z-size.z*.045);
      root.add(helmet);
      head.attach(helmet);
      head.scale.multiplyScalar(.965);
      cap.visible = false;
    }
    const shadow = new THREE.Mesh(shadowPlane, shadowMaterial);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = -.009;
    root.add(shadow);
    const pose = createRig(model, root);
    const fold = model.getObjectsByProperty('isBone',true)
      .filter(b=>/Spine1_|Head_|(?:Right|Left)(?:Leg_|ForeArm_)/.test(b.name))
      .map(b=>({bone:b,start:b.quaternion.clone(),
        bend:b.name.includes('Leg_') ? .46 : b.name.includes('ForeArm_') ? -.30 : .20,
        kind:b.name.includes('Leg_') ? 'leg' : b.name.includes('ForeArm_') ? 'arm' : b.name.includes('Head_') ? 'head' : 'spine'}));
    const headBone = fold.find(joint=>joint.kind === 'head')?.bone;
    const fallPoint = new THREE.Vector3();
    let falling=false;
    const fallClip = soldierFall.sampler(), fallFrame = [];
    return {
      root,
      muzzle: weapon.muzzle,
      showFlash(visible) { weapon.flash.visible = visible; },
      reset() {
        if(falling) for(const {bone,start} of fold) bone.quaternion.copy(start);
        falling=false;
        model.position.x=-center.x*scale;
        body.position.set(0, 0, 0);
        body.rotation.set(0, 0, 0);
        model.position.y = baseHeight;
        weapon.flash.visible = false;
      },
      get fallAngle() { return body.rotation.x; },
      fall(amount, sign, variant = 0) {
        if(!falling) for(const joint of fold) joint.start.copy(joint.bone.quaternion);
        falling=true;
        const t = THREE.MathUtils.clamp(amount, 0, 1);
        const [pitch,roll,twist,foldWeight,height] = fallClip(t, fallFrame);
        // Shoulder contact runs a short damped bounce; the body then settles. The old
        // pose reached the ground and froze, which read as an animation rather than a
        // body running out of momentum.
        const impact = THREE.MathUtils.smoothstep(t, .58, .74);
        const settle = Math.exp(-Math.max(0, t - .60) * 7.5);
        const bounce = Math.sin(Math.max(0, t - .60) * 25) * settle * .065;
        // A shoulder-first hit slides less than the heavier forward slump.
        const slide = THREE.MathUtils.smoothstep(t, .58, .96) * (.14 + (variant === 2 ? .10 : 0));
        for (let i = 0; i < fold.length; i++) {
          const {bone,start,bend,kind} = fold[i];
          bone.quaternion.copy(start);
          // Limbs lag the torso and keep a little swing after it stops.
          const lag = Math.sin(Math.min(1, t * 2.2) * Math.PI) * (1 - t * .5);
          const flail = Math.sin(t * 9 + i * 1.7) * .07 * (1 - impact);
          bone.rotateX(bend * foldWeight + flail + lag * (kind === 'leg' ? .12 : .05));
          if (kind === 'arm') bone.rotateY(sign * t * .22 * (1 - impact * .5));
          if (kind === 'head') bone.rotateZ(-sign * t * .06);
        }
        // Three crumple profiles keep repeated deaths from looking cloned:
        // straight back, a shoulder-first twist, and a heavier forward slump.
        const pitchScale = variant === 1 ? .82 : variant === 2 ? 1.12 : 1;
        const twistScale = variant === 1 ? 1.35 : variant === 2 ? .78 : 1;
        const rollScale = variant === 1 ? 1.18 : variant === 2 ? .9 : 1;
        body.rotation.set(pitch * pitchScale + bounce, sign * twist * twistScale, sign * roll * rollScale);
        body.position.set(-sign * slide * .16, height * (variant === 1 ? .94 : 1), -slide);
        model.position.y = baseHeight;
        weapon.flash.visible = false;
        // Ground contact: the helmet must not sink through the deck when the bounce
        // lands the body flat. Only a few actors are falling at once, so this is cheap.
        if (headBone) {
          root.updateMatrixWorld(true);
          headBone.getWorldPosition(fallPoint);
          const lift = .12 - fallPoint.y;
          if (lift > 0) body.position.y += lift;
        }
      },
      pose(gait, moving, crouch, pitch, recoil, flinch = 0, side = 1, travelX=0, travelZ=1, cycleLength=1.28, ready=1, reload=0, zone='body', time=0) {
        const breath=Math.sin(time*2.15 + gait*.13);
        const idle=breath*(1-moving);
        const armHit = zone === 'arm' || zone === 'shoulder';
        body.rotation.x = -(armHit ? .05 : .16) * flinch;
        weapon.magazine.position.y = rifleAnchors.magazine[1] - .13*Math.sin(Math.PI*reload);
        const lateral = moving * travelX;
        body.rotation.z = side * .12 * flinch - lateral * .085;
        body.rotation.y = -.18 * lateral + (armHit ? side*.22*flinch : 0);
        body.rotation.x += .045 * moving - .045 * recoil;
        // Riposte's procedural support-leg shift and bob, retargeted to the GLB's pelvis.
        const mid = gait - .52 * Math.PI;
        const rise = (Math.cos(2 * mid) * .022 * (1 - .4 * ready) - .02 - .035 * ready) * moving;
        body.rotation.z -= Math.cos(mid) * .045 * moving;
        model.position.y = baseHeight - .021 - crouch * world.rigCrouch + rise + .006*idle;
        const step = Math.sin(gait)*moving;
        weapon.group.position.set(-.145+.021*step,world.shoulder-crouch*world.rigCrouch+rise*.75+.007*idle,
          .135-recoil*.049+.014*Math.cos(2*gait)*moving);
        const low = 1 - ready;
        weapon.group.position.y -= low * .17;
        weapon.group.rotation.set(pitch + low * .48 + recoil * .09 + .028*step + .009*idle, crouch * .05 + lateral * .18 - .046*step, -.07 - low * .12 + .036*step + (armHit ? side*.23*flinch : 0) + .28*Math.sin(Math.PI*reload));
        model.position.x = -center.x * scale - Math.cos(mid) * .02 * moving * (1 - crouch * .5);

        pose(weapon.group, gait, moving, crouch, pitch, travelX, travelZ, cycleLength, reload, zone === 'head' ? flinch : 0, ready, breath, recoil);
      },
    };
  }
  const soldiers = Array.from({length:3}, () => createSoldier());
  soldiers.createSoldier = createSoldier;
  return soldiers;
}
