import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const standard = (color, roughness, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });

export function createMissionProps(dockConcrete) {
  const caseMetal = standard(0x545c56, .76, .27);
  const edge = standard(0x252c2b, .77, .32);
  const latch = standard(0x8a8b76, .53, .61);
  const screen = new THREE.MeshStandardMaterial({ color: 0x6badbc, emissive: 0x5daec3, emissiveIntensity: .65 });
  const screenRead = new THREE.MeshStandardMaterial({ color: 0x8fcfa2, emissive: 0x77e39a, emissiveIntensity: 1.15 });
  const light = new THREE.MeshStandardMaterial({ color: 0xd94f29, emissive: 0xf84c29, emissiveIntensity: .85 });
  const alarmIdle = standard(0x6b3c2b, .69, .12);
  const concrete = dockConcrete.clone();
  concrete.color.set(0xe7e4d8);
  concrete.normalScale.set(.67,.67);
  concrete.vertexColors = true;
  // Use the scanned albedo for irregular edges in the faded paint and rain stains.
  concrete.onBeforeCompile = shader => {
    shader.vertexShader='varying vec3 castPosition;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\ncastPosition=position;');
    shader.fragmentShader='varying vec3 castPosition;\n'+shader.fragmentShader.replace(
      '#include <map_fragment>',`#include <map_fragment>
        float grain=dot(diffuseColor.rgb,vec3(.30,.59,.11));
        float face=smoothstep(.15,.20,abs(castPosition.z));
        float band=1.-smoothstep(.078,.088,abs(castPosition.y-.91));
        float stripe=smoothstep(.43,.49,fract(castPosition.x*2.1-castPosition.y*2.6));
        float paint=face*band*smoothstep(.10,.33,grain);
        diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.065,.067,.059),vec3(.61,.42,.13),stripe),.65*paint);
        float seam=exp(-abs(abs(castPosition.x)-.82)*25.);
        float stain=seam*smoothstep(.25,1.34,castPosition.y)*face;
        diffuseColor.rgb*=vec3(1.)-vec3(.15,.24,.28)*stain;
      `);
  };
  const reflectors = standard(0xc09242, .63, .14);
  const box = new THREE.BoxGeometry(1, 1, 1);
  function part(group, material, x, y, z, width, height, depth) {
    const mesh = new THREE.Mesh(box, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(width, height, depth);
    group.add(mesh);
    return mesh;
  }
  function decal(group, label, color, width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#182021';
    ctx.fillRect(0, 0, 256, 96);
    ctx.strokeStyle = color;
    ctx.lineWidth = 6;
    ctx.strokeRect(5, 5, 246, 86);
    ctx.fillStyle = color;
    ctx.font = 'bold 42px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 128, 48, 224);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(width, height),
      new THREE.MeshBasicMaterial({ map, polygonOffset: true, polygonOffsetFactor: -1 }));
    group.add(plate);
    return plate;
  }
  function prop(kind, stenciled, color) {
    const group = new THREE.Group();
    if (kind === 'exit') {
      const asphaltPaint = new THREE.MeshBasicMaterial({ color: 0x84c6a2, transparent: true, opacity: .68,
        side: THREE.DoubleSide, depthWrite: false, forceSinglePass: true });
      const line = new THREE.RingGeometry(1.42, 1.48, 48, 1, .07, 1.43);
      for (let i = 0; i < 4; i++) {
        const stripe = new THREE.Mesh(line, asphaltPaint);
        stripe.rotation.set(-Math.PI / 2, 0, i * Math.PI * .5);
        group.add(stripe);
      }
      const paint = decal(group, stenciled, color, .86, .32);
      paint.rotation.x = -Math.PI / 2;
      paint.position.y = .002;
      return group;
    }
    if (kind === 'terminal' || kind === 'alarm') {
      const isTerminal = kind === 'terminal';
      part(group, edge, 0, .10, 0, .46, .20, .40);
      part(group, caseMetal, 0, .51, 0, .38, .80, .33);
      part(group, edge, 0, .91, 0, .46, .22, .39).rotation.x = -.17;
      if (isTerminal) {
        const panel = part(group, screen, 0, .935, .198, .33, .127, .012);
        panel.rotation.x = -.17;
        for (const x of [-.12, -.06, 0, .06, .12]) {
          part(group, latch, x, .842, .202, .036, .018, .013);
        }
        group.userData.setRead = read => { panel.material = read ? screenRead : screen; };
      } else {
        const beacon = part(group, light, 0, 1.067, 0, .16, .093, .13);
        part(group, latch, 0, .91, .205, .14, .11, .015);
        const switchLamp = part(group, light, 0, .91, .221, .079, .068, .02);
        const warning = new THREE.PointLight(0xff3b1f, 7, 6, 2);
        warning.position.set(0, 1.08, .1);
        group.add(warning);
        group.userData.setAlarm = active => {
          beacon.material = switchLamp.material = active ? light : alarmIdle;
          warning.intensity = active ? 7 : 0;
        };
      }
      decal(group, stenciled, color, .33, .12).position.set(0, .63, .171);
    } else {
      const isBattery = kind === 'battery';
      const width = isBattery ? .34 : .63, depth = isBattery ? .28 : .42;
      const height = isBattery ? .41 : .25;
      part(group, caseMetal, 0, height * .48, 0, width, height * .96, depth);
      part(group, edge, 0, height, 0, width + .017, .058, depth + .012);
      for (const x of [-width * .34, width * .34]) {
        part(group, latch, x, height - .034, depth * .51, .046, .084, .032);
      }
      if (isBattery) {
        part(group, latch, 0, height + .046, 0, .17, .037, .082);
        part(group, screen, 0, height - .09, depth * .51, .09, .026, .012);
      }
      decal(group, stenciled, color, width * .80, height * .39).position.set(0, height * .44, depth * .505);
    }
    group.name = kind + '-equipment';
    return group;
  }
  function cover() {
    const group = new THREE.Group();
    const outline = new THREE.Shape();
    outline.moveTo(-.39, 0);
    outline.lineTo(.39, 0);
    outline.lineTo(.39, .23);
    outline.lineTo(.235, .53);
    outline.lineTo(.15, 1.38);
    outline.lineTo(-.15, 1.38);
    outline.lineTo(-.235, .53);
    outline.lineTo(-.39, .23);
    outline.closePath();
    const geometry = new THREE.ExtrudeGeometry(outline, { depth: 2.75, bevelSize: .014, bevelThickness: .014, bevelSegments: 2 });
    geometry.translate(0, 0, -1.375);
    geometry.rotateY(Math.PI / 2);
    const {position, normal, uv} = geometry.attributes;
    const colors = new Float32Array(position.count * 3);
    for (let i=0; i<position.count; i++) {
      const x=position.getX(i), y=position.getY(i), z=position.getZ(i);
      const end = Math.abs(normal.getX(i)) > .7;
      uv.setXY(i, (end ? z : x)*1.4, (Math.abs(normal.getY(i)) > .7 ? z : y)*1.4);
      const dry = THREE.MathUtils.smoothstep(y,.045,.51);
      colors.set([.67+.33*dry,.68+.32*dry,.65+.35*dry],i*3);
    }
    geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
    const body = new THREE.Mesh(geometry, concrete);
    body.name = 'concrete-barrier';
    body.castShadow = body.receiveShadow = true;
    group.add(body);
    const eye = new THREE.TorusGeometry(.052,.009,8,20,Math.PI);
    for (const x of [-.82,.82]) {
      const loop = new THREE.Mesh(eye,latch);
      loop.position.set(x,1.388,0);
      group.add(loop);
    }
    for (const x of [-1.13, 1.13]) {
      for (const sign of [-1, 1]) {
        const tab = part(group, reflectors, x, .76, sign * .232, .17, .37, .012);
        tab.rotation.x = -sign * .1;
      }
    }
    return group;
  }
  return { prop, cover };
}

export function createDroneDesigns(types) {
  const dark = standard(0x24292d, .69, .56);
  const alloy = standard(0x858e92, .56, .43);
  const rubber = standard(0x161c20, .83);
  const rotorMetal = standard(0x34404a, .48, .52);
  const designs = {};
  const unitBox = new THREE.BoxGeometry();
  const ring = new THREE.TorusGeometry(1, .055, 7, 24);
  const cylinder = new THREE.CylinderGeometry(1, 1, 1, 16);
  for (const [id, type] of Object.entries(types)) {
    const armor = id === 'armor', scout = id === 'scout';
    const width = armor ? .65 : scout ? .40 : .50;
    const depth = armor ? .65 : scout ? .60 : .57;
    const podX = armor ? .43 : scout ? .46 : .37;
    const podZ = scout ? .23 : .28;
    const rotorRadius = scout ? .155 : armor ? .22 : .18;
    const paint = standard(armor ? 0xa58d6b : scout ? 0x779a94 : 0x909b9d, .67, .23);
    const lens = new THREE.MeshStandardMaterial({
      color: type.color, emissive: type.color, emissiveIntensity: .73, roughness: .26, metalness: .18,
    });
    const body = new THREE.Group();
    const batches = new Map();
    function add(geometry, material, x, y, z, sx = 1, sy = 1, sz = 1, pitch = 0, yaw = 0, roll = 0) {
      const piece = new THREE.Mesh(geometry, material);
      piece.position.set(x, y, z);
      piece.scale.set(sx, sy, sz);
      piece.rotation.set(pitch, yaw, roll);
      piece.updateMatrix();
      const copy = geometry.index ? geometry.toNonIndexed() : geometry.clone();
      copy.applyMatrix4(piece.matrix);
      if (!batches.has(material)) batches.set(material, []);
      batches.get(material).push(copy);
    }
    function panel(material, x, y, z, w, h, d, radius) {
      const geometry = new RoundedBoxGeometry(w, h, d, 2, radius);
      add(geometry, material, x, y, z);
      geometry.dispose();
    }
    panel(dark, 0, -.038, 0, width, .235, depth, .065);
    panel(paint, 0, .069, -.026, width * .94, .17, depth, .064);
    panel(alloy, 0, -.04, -.115, width * .67, .07, .55, .018);
    for (const sign of [-1, 1]) {
      add(unitBox, paint, sign * width * .35, .156, -.07, .074, .022, .37);
      for (let i = 0; i < 5; i++) {
        add(unitBox, rubber, sign * width * .29, .151, -.15 + i * .044, .075, .015, .014);
      }
      add(unitBox, dark, sign * width * .32, -.139, .09, .044, .13, .045, -.28);
      add(unitBox, alloy, sign * width * .32, -.208, .018, .043, .035, .34);
      if (armor) panel(paint, sign * .298, -.015, -.02, .13, .153, .42, .021);
      else add(unitBox, alloy, sign * width * .49, .064, -.25, .04, .08, .10);
    }
    const core = new THREE.Vector3(0, .17, .40);
    add(cylinder, rubber, 0, .15, .341, .144, .11, .144, Math.PI / 2);
    add(cylinder, alloy, 0, .164, .399, .130, .03, .130, Math.PI / 2);
    add(cylinder, lens, core.x, core.y, core.z + .024, .069, .016, .069, Math.PI / 2);
    panel(paint, 0, .105, .34, width * .82, .059, .074, .014);
    for (const sign of [-1, 1]) {
      add(unitBox, alloy, sign * width * .33, .017, depth * .49, .067, .073, .029, 0, sign * .25);
    }
    const rotorSlots = [];
    for (const side of [-1, 1]) for (const end of [-1, 1]) {
      const x = podX * side, z = podZ * end;
      const yaw = side * end * .68;
      add(unitBox, alloy, x * .77, .035, z * .78, .34, .056, .092, 0, -yaw);
      add(cylinder, dark, x, .067, z, .078, .128, .078);
      add(cylinder, alloy, x, .139, z, .056, .03, .056);
      if (armor) add(ring, paint, x, .16, z, rotorRadius + .025, rotorRadius + .025, .28, Math.PI / 2);
      add(unitBox, lens, x, .08, z - end * .061, .032, .025, .013);
      rotorSlots.push(new THREE.Vector3(x, .173, z));
    }
    for (const [material, parts] of batches) {
      body.add(new THREE.Mesh(mergeGeometries(parts), material));
      for (const geometry of parts) geometry.dispose();
    }
    const blade = new THREE.BoxGeometry(rotorRadius * 1.9, .009, .035);
    const crossed = blade.clone().rotateY(Math.PI / 2);
    const rotor = mergeGeometries([blade, crossed]);
    blade.dispose();
    crossed.dispose();
    designs[id] = { body, core, rotor, rotorSlots };
  }
  unitBox.dispose();
  ring.dispose();
  cylinder.dispose();
  return id => {
    const design = designs[id];
    const model = design.body.clone();
    const rotors = design.rotorSlots.map(position => {
      const rotor = new THREE.Mesh(design.rotor, rotorMetal);
      rotor.position.copy(position);
      model.add(rotor);
      return rotor;
    });
    const core = new THREE.Object3D();
    core.position.copy(design.core);
    model.add(core);
    return { model, core, rotors };
  };
}
