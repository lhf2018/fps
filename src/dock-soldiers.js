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
    leg.plant=new THREE.Vector3();
    leg.locked=false;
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
  return function pose(gun, gait, moving, crouch, pitch, travelX, travelZ, cycleLength, reload, headHit, ready, breath, recoil, turn, look, dt) {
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
      const phase=THREE.MathUtils.euclideanModulo(gait/(2*Math.PI)+i*.5,1);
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
      // Release one foot at a time during a pivot. Never keep a plant across a reset.
      const pivot=Math.min(1,Math.abs(turn)*.41)*(1-moving);
      const liftTurn=Math.max(0,Math.sin(look*7+i*Math.PI))*pivot;
      footGoal.y+=liftTurn*.064;
      footGoal.z+=(i?1:-1)*.03*liftTurn*Math.sign(turn);
      root.localToWorld(footGoal);
      const sample=root.userData.floor;
      let slope=0;
      if(sample){
        const x=footGoal.x,z=footGoal.z,y=root.position.y;
        const h=sample(x,z,y);
        const front=sample(x+.13*Math.sin(root.rotation.y),z+.13*Math.cos(root.rotation.y),y);
        slope=THREE.MathUtils.clamp(Math.atan2(h-front,.13),-.32,.32);
        footGoal.y+=h-y;
      }
      if(dt>0 && ((phase<.5 && moving>.1) || (pivot>.15 && liftTurn<.01))){
        if(!leg.locked || leg.plant.distanceToSquared(footGoal)>.16)leg.plant.copy(footGoal);
        leg.locked=true;
        footGoal.copy(leg.plant);
      }else leg.locked=false;
      pole.set(i ? .10 : -.10, .06, 1).applyQuaternion(root.quaternion);
      solve(leg, footGoal, pole);
      leg.tip.parent.getWorldQuaternion(parentTurn).invert();
      leg.tip.quaternion.copy(parentTurn).multiply(rootRotation)
        .multiply(footRotation.setFromAxisAngle(pitchAxis,slope+ankle*moving*travelZ))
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
      head.rotateX(.16 * crouch - pitch * .15 - headHit*.24+.009*breath);
      head.rotateY((.078*Math.sin(look*1.13)+.044*Math.sin(look*.47))*(1-ready)+turn*.021);
    }
  };
}

function helmetGeometry() {
  // A dome with a high brow cut-out: the shell covers crown, ears and nape while
  // the lower front edge rides above the eyes. Tuned in unit space so both teams
  // and every clone share one geometry.
  const geometry = new THREE.SphereGeometry(1, 48, 28, 0, Math.PI * 2, 0, Math.PI * .68);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    let x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const front = THREE.MathUtils.smoothstep(z, 0, .92);
    if (y < 0) y += front * (-y) * .88;
    y *= .96;
    if (z < 0) z *= 1.04;
    position.setXYZ(i, x, y, z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

const palettes = {
  blue: {
    suit: 0x5a76a8, gear: 0x33445c, plate: 0x2c3d54, helmet: 0x31445e,
    pack: 0x263648, accent: 0x3cb8e6, trim: 0x151c24, lens: 0x2c8fae,
  },
  red: {
    suit: 0xd0a878, gear: 0x6e4632, plate: 0x7a3a2c, cap: 0x6b1d19,
    pack: 0x4c3627, accent: 0xc23a2c, trim: 0x2a1c15, lens: 0xe26a44,
    scarf: 0x9e3128,
  },
};

// Night readability without the "self-lit cut-out" look. The yard gets baked bounce the
// skinned soldiers can't sample, so they need a little extra indirect light, but it must
// behave like light: albedo-weighted (a flat sqrt(albedo) lift made the tan suit glow),
// cool from the sky above and dim and warm from the asphalt below, so the form still
// turns. A thin cool rim from above separates the silhouette from dark containers
// without brightening the body's interior. Runs before material AO and fog.
function nightBounce(shader) {
  shader.fragmentShader = shader.fragmentShader.replace('#include <aomap_fragment>', `
    {
      vec3 skyUp = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
      float up = dot(normal, skyUp);
      vec3 bounce = mix(vec3(.085, .076, .068), vec3(.19, .215, .26), smoothstep(-.6, .9, up));
      reflectedLight.indirectDiffuse += material.diffuseColor * bounce;
      float facing = saturate(dot(normal, geometryViewDir));
      float rim = pow(1.0 - facing, 3.0) * smoothstep(-.35, .45, up);
      reflectedLight.indirectSpecular += vec3(.11, .155, .22) * rim;
    }
    #include <aomap_fragment>
  `);
}

export async function loadDockSoldiers(night = false) {
  // All merged accessories share one material across both teams.
  const gearMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: .82, metalness: .12,
  });
  if (night) gearMaterial.onBeforeCompile = nightBounce;
  const { scene } = await new GLTFLoader().loadAsync('/characters/dock-soldier.glb');
  const materials = new Set();
  scene.traverse(mesh => {
    if (!mesh.isMesh) return;
    materials.add(mesh.material);
    if (mesh.material.name === 'HeadphonesT') mesh.visible = false;
  });
  for (const material of materials) {
    if(/Head/i.test(material.name)){
      material.roughness=.66;
      material.metalness=0;
      if(night)material.onBeforeCompile=nightBounce;
    }else if(!/Eye/i.test(material.name)){
      material.roughness=/Pads|Plate/i.test(material.name)?.76:.91;
      material.metalness=.015;
    }
    for (const map of [material.map, material.normalMap, material.roughnessMap]) {
      if (map) map.anisotropy = 8;
    }
  }
  const loader = new THREE.TextureLoader();
  const clothNormal = await loader.loadAsync('/materials/field-ripstop-normal.webp');
  const redCapMaterial = new THREE.MeshStandardMaterial({
    color: palettes.red.cap, roughness: .93, metalness: .02,
    normalMap: clothNormal, normalScale: new THREE.Vector2(.32, .32),
  });
  if (night) redCapMaterial.onBeforeCompile = nightBounce;
  const shadowMaterial = new THREE.MeshBasicMaterial({ map: contactMap(), transparent: true, depthWrite: false });
  const shadowPlane = new THREE.PlaneGeometry(1.04, .78);
  const rifleTemplate = rifle();
  for (const key of ['muzzle', 'flash', 'magazine']) rifleTemplate[key].name = 'rig-' + key;

  // Scale from the meshes that actually render: the source scene also contains
  // headphones and a cap that are hidden, and measuring them made every soldier
  // stand barely 1.62 m tall. The head top now lands on world.height exactly.
  scene.updateMatrixWorld(true);
  const visibleBounds = new THREE.Box3();
  scene.traverse(mesh => {
    if (!mesh.isMesh) return;
    const name = mesh.material?.name ?? '';
    if (name === 'HeadphonesT' || name === 'GreenCap') return;
    visibleBounds.expandByObject(mesh, true);
  });
  const center = visibleBounds.getCenter(new THREE.Vector3());
  const scale = world.height / (visibleBounds.max.y - visibleBounds.min.y);
  // A touch of vertical stretch and lateral narrowing keeps the gear from reading
  // as a stocky toy next to the 2.68 m containers.
  const lateral = scale * .97;
  const baseHeight = -visibleBounds.min.y * scale;

  function prepareModel(model, team) {
    const pal = palettes[team] ?? palettes.blue;
    model.traverse(mesh => {
      if (!mesh.isMesh || !mesh.material) return;
      const name = mesh.material.name ?? '';
      if (name === 'HeadphonesT') { mesh.visible = false; return; }
      if (name === 'GreenCap') {
        mesh.userData.teamCap = true;
        if (team === 'red') {
          mesh.material = redCapMaterial;
          mesh.visible = true;
        } else mesh.visible = false;
        return;
      }
      if (/Head|Eye/i.test(name)) return;
      mesh.material = mesh.material.clone();
      if (night) mesh.material.onBeforeCompile = nightBounce;
      if (/Pads|Puches/i.test(name)) mesh.material.color.setHex(pal.gear);
      else if (/Plate/i.test(name)) mesh.material.color.setHex(pal.plate);
      else mesh.material.color.setHex(pal.suit);
    });
  }

  function applyTransform(model) {
    model.scale.set(lateral, scale, lateral);
    model.position.set(-center.x * lateral, baseHeight, -center.z * lateral);
    model.updateMatrixWorld(true);
  }

  function buildKit(model, team, cap) {
    const pal = palettes[team] ?? palettes.blue;
    const groups = new Map();
    const find = name => model.getObjectsByProperty('isBone', true).find(bone => bone.name.includes(name));
    const add = (bone, geometry, color, position, rotation = [0, 0, 0], size = [1, 1, 1]) => {
      if (!bone) return;
      const list = groups.get(bone) ?? [];
      const geo = geometry.index ? geometry.toNonIndexed() : geometry.clone();
      geo.deleteAttribute('uv');
      geo.deleteAttribute('uv1');
      geo.deleteAttribute('tangent');
      const turn = rotation.isQuaternion ? rotation
        : new THREE.Quaternion().setFromEuler(new THREE.Euler(rotation[0], rotation[1], rotation[2]));
      geo.applyMatrix4(new THREE.Matrix4().compose(
        new THREE.Vector3(position[0], position[1], position[2]), turn,
        new THREE.Vector3(size[0], size[1], size[2]),
      ));
      const count = geo.attributes.position.count;
      const colors = new Float32Array(count * 3);
      const tint = new THREE.Color(color);
      for (let i = 0; i < count; i++) {
        colors[i * 3] = tint.r;
        colors[i * 3 + 1] = tint.g;
        colors[i * 3 + 2] = tint.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      list.push(geo);
      groups.set(bone, list);
    };

    const head = find('Head_');
    const spine2 = find('Spine2_');
    if (head && cap) {
      const box = new THREE.Box3().setFromObject(cap, true);
      const capCenter = box.getCenter(new THREE.Vector3());
      const cy = box.max.y - .078;
      if (team === 'blue') {
        // Boarding helmet: full shell, rails, NVG mount and stowed goggles.
        add(head, helmetGeometry(), pal.helmet, [capCenter.x, cy, capCenter.z], [0, 0, 0], [.132, .13, .15]);
        add(head, new RoundedBoxGeometry(.016, .026, .10, 1, .008), pal.trim,
          [capCenter.x - .128, cy + .01, capCenter.z], [0, 0, .06]);
        add(head, new RoundedBoxGeometry(.016, .026, .10, 1, .008), pal.trim,
          [capCenter.x + .128, cy + .01, capCenter.z], [0, 0, -.06]);
        add(head, new RoundedBoxGeometry(.055, .052, .05, 2, .012), pal.trim,
          [capCenter.x, cy + .078, capCenter.z + .135], [.12, 0, 0]);
        add(head, new RoundedBoxGeometry(.235, .055, .035, 2, .014), pal.trim,
          [capCenter.x, cy - .012, capCenter.z + .132], [.06, 0, 0]);
        add(head, new RoundedBoxGeometry(.178, .034, .018, 2, .008), pal.lens,
          [capCenter.x, cy - .012, capCenter.z + .153], [.06, 0, 0]);
        add(head, new RoundedBoxGeometry(.12, .026, .012, 1, .005), pal.accent,
          [capCenter.x, cy + .048, capCenter.z - .150]);
        for (const side of [-1, 1]) {
          add(head, new RoundedBoxGeometry(.016, .15, .012, 1, .005), pal.trim,
            [capCenter.x + side * .112, cy - .085, capCenter.z + .028], [0, 0, -side * .10]);
        }
      }
    }
    if (team === 'blue' && spine2) {
      // Armoured radio pack and antenna: the heavy silhouette reads at range.
      add(spine2, new RoundedBoxGeometry(.32, .35, .15, 2, .04), pal.pack, [0, 1.33, -.25]);
      add(spine2, new RoundedBoxGeometry(.26, .09, .155, 2, .025), pal.trim, [0, 1.51, -.25]);
      add(spine2, new RoundedBoxGeometry(.10, .035, .012, 1, .005), pal.accent, [0, 1.43, -.332]);
      add(spine2, new RoundedBoxGeometry(.07, .085, .012, 1, .006), pal.accent, [-.10, 1.44, .215], [0, 0, .05]);
      add(spine2, new THREE.CylinderGeometry(.009, .007, .48, 6), pal.trim, [.13, 1.63, -.28], [0, 0, .03]);
      add(spine2, new THREE.SphereGeometry(.022, 8, 6), pal.accent, [.13, 1.87, -.28]);
    }
    if (team === 'red') {
      // Light mercenary: soft cap and scarf. No helmet or hard shell.
      const neck = find('Neck_');
      if (neck) {
        const neckPoint = neck.getWorldPosition(new THREE.Vector3());
        add(neck, new THREE.TorusGeometry(1, .22, 8, 28), pal.scarf,
          [neckPoint.x, neckPoint.y + .015, neckPoint.z], [Math.PI / 2, 0, 0], [.086, .086, .086]);
      }
      if (spine2) {
        add(spine2, new RoundedBoxGeometry(.07, .085, .014, 1, .006), pal.accent,
          [-.10, 1.43, .215], [0, 0, .04]);
      }
    }
    for (const side of ['Left', 'Right']) {
      const upper = find(side + 'Arm_'), fore = find(side + 'ForeArm_');
      if (!upper || !fore) continue;
      const a = upper.getWorldPosition(new THREE.Vector3());
      const b = fore.getWorldPosition(new THREE.Vector3());
      const direction = b.clone().sub(a).normalize();
      const middle = a.clone().lerp(b, .58);
      const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
      add(upper, new THREE.CylinderGeometry(1, 1, 1, 18, 1, true), pal.accent,
        [middle.x, middle.y, middle.z], turn, [.058, .08, .058]);
    }

    const kit = [];
    for (const [bone, geometries] of groups) {
      const geometry = mergeGeometries(geometries, false);
      for (const geo of geometries) geo.dispose();
      if (!geometry) continue;
      const mesh = new THREE.Mesh(geometry, gearMaterial);
      mesh.updateMatrixWorld(true);
      bone.attach(mesh);
      mesh.updateMatrix();
      kit.push({ bone: bone.name, object: mesh });
    }
    return kit;
  }

  function buildModel(team) {
    const model = clone(scene);
    prepareModel(model, team);
    applyTransform(model);
    const cap = model.getObjectsByProperty('isMesh', true).find(mesh => mesh.userData.teamCap);
    return { model, kit: buildKit(model, team, cap) };
  }
  // Build one reference kit per team, then share its merged geometry and local
  // transforms across every actor. This keeps the countdown prewarm cheap.
  const prototypes = { blue: buildModel('blue'), red: buildModel('red') };

  // Object3D traverses invisible skeletons on every main, mirror and replay draw.
  // A pooled rig is always posed before use. Force a full refresh on re-entry.
  class SoldierRoot extends THREE.Group {
    updateMatrixWorld(force) {
      if (!this.visible) {
        this.matrixWorldNeedsUpdate = true;
        return;
      }
      super.updateMatrixWorld(force);
    }
  }

  function createSoldier(shotgun = null, team = 'red') {
    const root = new SoldierRoot();
    root.userData.floor=support;
    const model = clone(scene);
    prepareModel(model, team);
    applyTransform(model);
    const source = prototypes[team] ?? prototypes.blue;
    let pack, packRest;
    const offset=(root.id*.61803398875%1)*6.283;
    for (const { bone, object } of source.kit) {
      const target = model.getObjectsByProperty('isBone', true).find(item => item.name === bone);
      if(target){
        const item=object.clone();
        target.add(item);
        if(bone.includes('Spine2_')){
          pack=item;
          packRest=item.quaternion.clone();
        }
      }
    }
    const body = new THREE.Group();
    body.add(model);
    const group = rifleTemplate.group.clone();
    const weapon = {
      group, muzzle: group.getObjectByName('rig-muzzle'), flash: group.getObjectByName('rig-flash'),
      magazine: group.getObjectByName('rig-magazine'),
    };
    if (shotgun) {
      for (const part of weapon.group.children) if (part !== weapon.muzzle) part.visible = false;
      weapon.group.add(shotgun);
      weapon.group.userData.weapon = shotgun.userData.weapon;
      weapon.muzzle.position.fromArray(shotgun.userData.weapon?.muzzle ?? rifleAnchors.muzzle);
    }
    body.add(weapon.group);
    root.add(body);
    root.updateMatrixWorld(true);
    const shadow = new THREE.Mesh(shadowPlane, shadowMaterial);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = -.009;
    root.add(shadow);
    const pose = createRig(model, root);
    const fold = model.getObjectsByProperty('isBone', true)
      .filter(b => /Spine1_|Head_|(?:Right|Left)(?:Leg_|ForeArm_)/.test(b.name))
      .map(b => ({
        bone: b, start: b.quaternion.clone(),
        bend: b.name.includes('Leg_') ? .46 : b.name.includes('ForeArm_') ? -.30 : .20,
        kind: b.name.includes('Leg_') ? 'leg' : b.name.includes('ForeArm_') ? 'arm' : b.name.includes('Head_') ? 'head' : 'spine',
      }));
    const headBone = fold.find(joint => joint.kind === 'head')?.bone;
    const fallPoint = new THREE.Vector3();
    let falling = false;
    let motionTime = null, lastYaw = 0,lag=0,roll=0;
    const motion = { moving: 0, crouch: 0, ready: 1, travelX: 0, travelZ: 1, turn: 0 };
    const fallClip = soldierFall.sampler(), fallFrame = [];
    return {
      root,
      muzzle: weapon.muzzle,
      showFlash(visible) { weapon.flash.visible = visible; },
      reset() {
        motionTime = null;
        lag=roll=0;
        if(pack)pack.quaternion.copy(packRest);
        Object.assign(motion, { moving: 0, crouch: 0, ready: 1, travelX: 0, travelZ: 1, turn: 0 });
        if (falling) for (const { bone, start } of fold) bone.quaternion.copy(start);
        falling = false;
        model.position.x = -center.x * lateral;
        body.position.set(0, 0, 0);
        body.rotation.set(0, 0, 0);
        model.position.y = baseHeight;
        weapon.flash.visible = false;
      },
      get fallAngle() { return body.rotation.x; },
      fall(amount, sign, variant = 0, braced=false) {
        if (!falling) for (const joint of fold) joint.start.copy(joint.bone.quaternion);
        falling = true;
        const t = THREE.MathUtils.clamp(amount, 0, 1);
        const [pitch, roll, twist, foldWeight, height] = fallClip(t, fallFrame);
        const impact = THREE.MathUtils.smoothstep(t, .58, .74);
        const settle = Math.exp(-Math.max(0, t - .60) * 7.5);
        const bounce = Math.sin(Math.max(0, t - .60) * 25) * settle * .065;
        const slide = THREE.MathUtils.smoothstep(t, .58, .96) * (.14 + (variant === 2 ? .10 : 0));
        for (let i = 0; i < fold.length; i++) {
          const { bone, start, bend, kind } = fold[i];
          bone.quaternion.copy(start);
          const lag = Math.sin(Math.min(1, t * 2.2) * Math.PI) * (1 - t * .5);
          const flail = Math.sin(t * 9 + i * 1.7) * .07 * (1 - impact);
          bone.rotateX(bend * foldWeight + flail + lag * (kind === 'leg' ? .12 : .05));
          if (kind === 'arm') bone.rotateY(sign * t * .22 * (1 - impact * .5));
          if (kind === 'head') bone.rotateZ(-sign * t * .06);
        }
        const pitchScale = variant === 1 ? .82 : variant === 2 ? 1.12 : 1;
        const twistScale = variant === 1 ? 1.35 : variant === 2 ? .78 : 1;
        const rollScale = variant === 1 ? 1.18 : variant === 2 ? .9 : 1;
        body.rotation.set(pitch * pitchScale + bounce, sign * twist * twistScale, sign * roll * rollScale);
        body.position.set(-sign * slide * .16, height * (variant === 1 ? .94 : 1), -slide);
        if(braced){
          body.rotation.x*=.44;
          body.rotation.z*=.55;
          body.position.set(0,height-.54*THREE.MathUtils.smoothstep(t,.12,1),0);
        }
        model.position.y = baseHeight;
        weapon.flash.visible = false;
        if (headBone) {
          root.updateMatrixWorld(true);
          headBone.getWorldPosition(fallPoint);
          const lift = root.position.y+.14 - fallPoint.y;
          if (lift > 0) body.position.y += lift;
        }
      },
      pose(gait, moving, crouch, pitch, recoil, flinch = 0, side = 1, travelX = 0, travelZ = 1, cycleLength = 1.28, ready = 1, reload = 0, zone = 'body', time = 0) {
        // Keep fast aim/recoil responsive; let the weight of the torso follow
        // locomotion and turning over a few frames instead of snapping as one block.
        const dt = motionTime === null ? 0 : Math.max(0, Math.min(.05, time - motionTime));
        const yaw = root.rotation.y;
        const yawDelta = Math.atan2(Math.sin(yaw-lastYaw), Math.cos(yaw-lastYaw));
        if (motionTime === null || time <= motionTime) {
          motion.brake=0;
          Object.assign(motion, { moving, crouch, ready, travelX, travelZ, turn: 0 });
        } else {
          motion.brake=THREE.MathUtils.damp(motion.brake,Math.max(0,motion.moving-moving),15,dt);
          for (const [key, target, rate] of [['moving',moving,10],['crouch',crouch,12],['ready',ready,14],['travelX',travelX,9],['travelZ',travelZ,9]]) {
            motion[key] = THREE.MathUtils.damp(motion[key], target, rate, dt);
          }
          motion.turn = THREE.MathUtils.damp(motion.turn, dt > 0 ? THREE.MathUtils.clamp(yawDelta/dt,-3,3) : 0, 8, dt);
        }
        motionTime = time;
        lastYaw = yaw;
        ({moving,crouch,ready,travelX,travelZ} = motion);
        // A direction reversal shortens the stride before extending it again.
        const directionLength = Math.hypot(travelX,travelZ);
        if(directionLength > 1) { travelX /= directionLength; travelZ /= directionLength; }
        const breath = Math.sin(time*2.15+offset);
        const look=time+offset;
        const impulse=motion.turn*.014+.016*moving*Math.cos(gait*2);
        lag=THREE.MathUtils.damp(lag,impulse,10,dt);
        roll=THREE.MathUtils.damp(roll,lag,14,dt);
        if(pack){
          pack.quaternion.copy(packRest);
          pack.rotateZ(roll);
          pack.rotateX(.012*moving*Math.sin(2*gait-.55));
        }
        const idle = breath * (1 - moving);
        const armHit = zone === 'arm' || zone === 'shoulder';
        body.rotation.x = -(armHit ? .05 : .16) * flinch;
        weapon.magazine.position.y = rifleAnchors.magazine[1] - .13 * Math.sin(Math.PI * reload);
        const lateralStep = moving * travelX;
        body.rotation.z = side * .12 * flinch - lateralStep * .085;
        body.rotation.y = -.18 * lateralStep + (armHit ? side * .22 * flinch : 0);
        body.rotation.y -= motion.turn * .035;
        body.rotation.z -= motion.turn * .018 * moving;
        body.rotation.x += .045 * moving - .045 * recoil + motion.brake*travelZ*.17;
        body.rotation.z -= motion.brake*travelX*.14;
        const mid = gait - .52 * Math.PI;
        const rise = (Math.cos(2 * mid) * .022 * (1 - .4 * ready) - .02 - .035 * ready) * moving;
        body.rotation.z -= Math.cos(mid) * .045 * moving;
        model.position.y = baseHeight - .021 - crouch * world.rigCrouch + rise + .006 * idle;
        const step = Math.sin(gait) * moving;
        weapon.group.position.set(-.145 + .021 * step, world.shoulder - crouch * world.rigCrouch + rise * .75 + .007 * idle,
          .145 - recoil * .049 + .014 * Math.cos(2 * gait) * moving);
        const low = 1 - ready;
        weapon.group.position.y -= low * .17;
        weapon.group.rotation.set(pitch + low * .48 + recoil * .09 + .028 * step + .009 * idle,
          crouch * .05 + lateralStep * .18 - .046 * step,
          -.07 - low * .12 + .036 * step + (armHit ? side * .23 * flinch : 0) + .28 * Math.sin(Math.PI * reload));
        model.position.x = -center.x * lateral - Math.cos(mid) * .02 * moving * (1 - crouch * .5);

        pose(weapon.group, gait, moving, crouch, pitch, travelX, travelZ, cycleLength, reload,
          zone === 'head' ? flinch : 0, ready, breath, recoil, motion.turn, look, dt);
      },
    };
  }
  // Shared by all active rigs, including units instantiated after the initial load.
  let support=null;
  const soldiers = Array.from({ length: 3 }, () => createSoldier());
  soldiers.createSoldier = createSoldier;
  soldiers.setSupport=sample=>{
    support=sample;
    for(const soldier of soldiers)soldier.root.userData.floor=sample;
  };
  return soldiers;
}
