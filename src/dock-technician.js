import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export function createDockTechnician() {
  const coat = new THREE.MeshStandardMaterial({ color: 0x303e4b, roughness: .92 });
  const trousers = new THREE.MeshStandardMaterial({ color: 0x333b3c, roughness: .97 });
  const boots = new THREE.MeshStandardMaterial({ color: 0x22272a, roughness: .88 });
  const vest = new THREE.MeshStandardMaterial({ color: 0xc5a13b, roughness: .78 });
  const stripe = new THREE.MeshStandardMaterial({ color: 0xbac4ae, roughness: .53, metalness: .12 });
  const skin = new THREE.MeshStandardMaterial({ color: 0x956247, roughness: .75 });
  const helmet = new THREE.MeshStandardMaterial({ color: 0xd3b049, roughness: .51, metalness: .13 });
  const root = new THREE.Group();
  root.name = 'dock-technician';
  root.position.set(-2.75, 0, .45);
  function mesh(parent, material, shape, x, y, z) {
    const part = new THREE.Mesh(shape, material);
    part.position.set(x, y, z);
    parent.add(part);
    return part;
  }
  function box(parent, material, x, y, z, w, h, d, bevel = .013) {
    return mesh(parent, material, new RoundedBoxGeometry(w, h, d, 2, bevel), x, y, z);
  }
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = shadowCanvas.height = 32;
  const brush = shadowCanvas.getContext('2d');
  const contact = brush.createRadialGradient(16, 16, 0, 16, 16, 16);
  contact.addColorStop(0, '#0c0d0eaa');
  contact.addColorStop(.43, '#0c0d0e86');
  contact.addColorStop(1, '#0c0d0e00');
  brush.fillStyle = contact;
  brush.fillRect(0, 0, 32, 32);
  const shadowMap = new THREE.CanvasTexture(shadowCanvas);
  shadowMap.colorSpace = THREE.SRGBColorSpace;
  const shadow = mesh(root, new THREE.MeshBasicMaterial({ map: shadowMap, transparent: true, depthWrite: false }),
    new THREE.PlaneGeometry(.85, .61), 0, -.003, 0);
  shadow.rotation.x = -Math.PI / 2;
  box(root, trousers, 0, .896, 0, .349, .217, .201, .049);
  box(root, boots, 0, .956, .012, .354, .045, .211, .017);
  const upper = new THREE.Group();
  upper.position.y = .94;
  root.add(upper);
  mesh(upper, coat, new THREE.CylinderGeometry(.23, .171, .49, 14), 0, .24, 0).scale.z = .61;
  box(upper, vest, 0, .27, .09, .365, .42, .14, .064);
  box(upper, vest, 0, .25, -.10, .368, .37, .11, .045);
  for (const side of [-1, 1]) {
    box(upper, stripe, side * .121, .31, .164, .035, .30, .009);
    box(upper, stripe, side * .121, .28, -.156, .035, .25, .009);
  }
  box(upper, boots, 0, .25, .169, .014, .435, .013);
  box(upper, stripe, 0, .167, .162, .35, .038, .014);
  box(upper, boots, .14, .34, .178, .062, .096, .029);
  box(upper, boots, .142, .409, .179, .014, .09, .017);
  mesh(upper, coat, new THREE.CylinderGeometry(.085, .095, .095, 12), 0, .505, 0);

  const head = new THREE.Group();
  head.position.set(0, .54, 0);
  upper.add(head);
  mesh(head, skin, new THREE.SphereGeometry(1, 16, 12), 0, .10, .008).scale.set(.105, .145, .098);
  mesh(head, skin, new THREE.SphereGeometry(.02, 8, 6), 0, .102, .111).scale.set(.9, 1.1, 1.2);
  for (const side of [-1, 1]) {
    mesh(head, skin, new THREE.SphereGeometry(.023, 8, 7), side * .095, .091, .004);
    box(head, boots, side * .043, .133, .099, .041, .009, .013);
    box(head, boots, side * .043, .116, .108, .019, .010, .007, .002);
  }
  box(head, boots, 0, .056, .103, .062, .008, .006, .002);
  const shell = new THREE.SphereGeometry(.133, 18, 10, 0, Math.PI * 2, 0, Math.PI * .51);
  mesh(head, helmet, shell, 0, .167, 0).scale.set(1, .71, 1.02);
  mesh(head, helmet, new THREE.CylinderGeometry(1, 1, .025, 20), 0, .165, .036).scale.set(.132, 1, .155);

  const arms = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * .218, .414, 0);
    const lower = new THREE.Group();
    lower.position.set(0, -.237, 0);
    arm.add(lower);
    upper.add(arm);
    mesh(arm, coat, new THREE.CapsuleGeometry(.065, .142, 4, 10), 0, -.094, 0);
    mesh(lower, coat, new THREE.CapsuleGeometry(.053, .12, 4, 10), 0, -.083, .002);
    mesh(lower, boots, new THREE.SphereGeometry(.048, 10, 8), 0, -.212, .017).scale.set(.84, 1.19, .78);
    arms.push({ arm, lower, side });
    const x = side * .114;
    const trouserLeg = mesh(root, trousers, new THREE.CapsuleGeometry(.087, .64, 4, 10), x, .51, 0);
    trouserLeg.rotation.z = side * .067;
    box(root, stripe, x * 1.19, .252, 0, .159, .035, .169);
    box(root, boots, x * 1.24, .083, .049, .163, .165, .277, .033).rotation.y = side * .10;
  }
  let talkingUntil = 0;
  function reset() {
    root.rotation.y = .42;
    talkingUntil = 0;
  }
  function tick(dt, time, player) {
    const dx = player.x - root.position.x, dz = player.z - root.position.z;
    const yaw = dx * dx + dz * dz < 36 ? Math.atan2(dx, dz) : .42 + .17 * Math.sin(time * .54);
    const difference = yaw - root.rotation.y;
    root.rotation.y += Math.atan2(Math.sin(difference), Math.cos(difference)) * (1 - Math.exp(-4 * dt));
    upper.position.y = .94 + .008 * Math.sin(time * 2);
    head.rotation.x = .045 * Math.sin(time * 1.4);
    const gesturing = time < talkingUntil;
    for (const { arm, lower, side } of arms) {
      const talk = gesturing && side === 1;
      arm.rotation.z = THREE.MathUtils.damp(arm.rotation.z, side * (talk ? .43 : .14), 8, dt);
      arm.rotation.x = -.12 + .034 * Math.sin(time * 1.8 + side);
      lower.rotation.x = THREE.MathUtils.damp(lower.rotation.x, talk ? -.95 - .15 * Math.sin(time * 10) : -.18, 9, dt);
    }
  }
  const bounds = new THREE.Box3(
    new THREE.Vector3(root.position.x - .29, 0, root.position.z - .24),
    new THREE.Vector3(root.position.x + .29, 1.72, root.position.z + .24),
  );
  reset();
  return { root, bounds, reset, tick, talk(time) { talkingUntil = time + 2.3; } };
}
