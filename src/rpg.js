import * as THREE from 'three';
import { createWeaponKit } from './weapon-kit.js';

// RPG-7V: 40 mm rocket-propelled grenade launcher. The tube, venturi bell,
// wooden heat shield and bulbous PG-7V warhead are the identifying shapes.
const DEFAULT_HOUSING = new THREE.Vector3(.51, .65, .90);

export function createRpgModel() {
  const kit = createWeaponKit();
  const { materials: m, box, cylinder, cone, torus, group, metric } = kit;
  const root = new THREE.Group();
  root.name = 'rpg';
  root.add(metric);

  for (const z of [-.046,.093,.17]) {
    cylinder(m.gunmetal,0,.030,z,.030,.009,'z',40);
    torus(m.darksteel,0,.030,z+.004,.029,.0012);
  }
  for (let i=0;i<8;i++) {
    const angle = i*Math.PI/4;
    box(m.wood,.0335*Math.cos(angle),.03+.0335*Math.sin(angle),-.175,.002,.012,.20,.0008,0,0,angle);
  }
  // Main tube, rear venturi and front mouth.
  cylinder(m.olive, 0, .030, -.145, .028, .760, 'z', 48);
  cylinder(m.gunmetal, 0, .030, .270, .040, .130, 'z', 24);
  cylinder(m.olive, 0, .030, .205, .048, .040, 'z', 24);
  const bell = new THREE.Mesh(new THREE.CylinderGeometry(.044, .068, .135, 24, 1, true), m.gunmetal);
  bell.rotation.x = Math.PI / 2;
  bell.position.set(0, .030, .300);
  metric.add(bell);
  cylinder(m.black, 0, .030, .335, .062, .010, 'z', 24);
  cylinder(m.steel, 0, .030, -.515, .030, .032, 'z', 18);
  torus(m.gunmetal, 0, .030, -.531, .030, .004, 'z');

  // Wooden heat shield around the middle of the tube.
  cylinder(m.wood, 0, .030, -.175, .0345, .210, 'z', 22);
  for (let i = 0; i < 4; i++) cylinder(m.black, 0, .030, -.095 - i * .052, .0365, .007, 'z', 40);
  // Reinforcement bands at both ends of the wood.
  torus(m.gunmetal, 0, .030, -.072, .0355, .004, 'z');
  torus(m.gunmetal, 0, .030, -.278, .0355, .004, 'z');

  // Pistol grip, trigger, trigger guard and front support grip.
  box(m.wood, 0, -.075, .020, .040, .145, .060, .012, -.20);
  box(m.black, 0, -.020, .005, .024, .010, .090, .004);
  torus(m.gunmetal, 0, -.038, .014, .032, .004, 'x');
  box(m.steel, 0, -.045, .000, .008, .032, .006, .002, -.28);
  // Folded bipod / support spigot under the heat shield.
  for (const side of [-1, 1]) {
    cylinder(m.gunmetal, side * .012, -.006, -.195, .005, .150, 'z', 8);
    box(m.black, side * .012, -.012, -.205, .012, .012, .020, .003);
  }
  // Shoulder rest at the rear.
  box(m.wood, 0, -.020, .360, .042, .035, .130, .010);
  box(m.rubber, 0, -.020, .430, .048, .060, .020, .006);

  // Iron sights: a folding rear leaf and a protected front post.
  box(m.black, 0, .073, .055, .018, .022, .026, .003);
  box(m.steel, 0, .086, .055, .006, .016, .018, .002);
  box(m.black, 0, .064, -.340, .022, .030, .024, .003);
  box(m.steel, 0, .082, -.340, .004, .016, .006, .001);
  // Left-side optic rail block (RPG-7 style).
  box(m.darksteel, -.036, .050, -.030, .020, .024, .120, .005);

  // PG-7V rocket: bulbous warhead, tapered neck, long motor tube and fins.
  const rocket = group('rpg-rocket', 0, .030, -.585);
  const warhead = new THREE.Mesh(new THREE.ConeGeometry(.062, .180, 28, 1, false), m.olive);
  warhead.rotation.x = -Math.PI / 2;
  warhead.position.z = -.085;
  rocket.add(warhead);
  const shoulder = new THREE.Mesh(new THREE.CylinderGeometry(.034, .060, .070, 36), m.olive);
  shoulder.rotation.x = Math.PI / 2;
  shoulder.position.z = .020;
  rocket.add(shoulder);
  const motor = new THREE.Mesh(new THREE.CylinderGeometry(.029, .029, .280, 22), m.darksteel);
  motor.rotation.x = Math.PI / 2;
  motor.position.z = .195;
  rocket.add(motor);
  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(.033, .026, .040, 22, 1, true), m.gunmetal);
  nozzle.rotation.x = Math.PI / 2;
  nozzle.position.z = .355;
  rocket.add(nozzle);
  for (let i = 0; i < 4; i++) {
    const angle = i * Math.PI / 2;
    const fin = box(m.darksteel, 0, 0, .300, .006, .070, .070, .002);
    fin.position.x = Math.cos(angle) * .035;
    fin.position.y = Math.sin(angle) * .035;
    fin.rotation.z = angle;
    rocket.add(fin);
  }
  // A thin white marking band on the warhead.
  const band = cylinder(m.steel, 0, 0, 0, .041, .009, 'z', 36);
  rocket.add(band);
  band.position.set(0, 0, -.065);
  // Carry handle and sling loops.
  box(m.black, 0, .073, -.155, .020, .018, .060, .004);
  torus(m.gunmetal, 0, -.010, -.120, .016, .003, 'y');
  torus(m.gunmetal, 0, -.010, .240, .016, .003, 'y');

  const anchorMetres = {
    grip: new THREE.Vector3(0, -.015, .020),
    support: new THREE.Vector3(0, -.020, -.185),
    magazine: new THREE.Vector3(0, .030, -.585),
    muzzle: new THREE.Vector3(0, .030, -.680),
    sight: new THREE.Vector3(0, .086, .055),
    chargingHandle: new THREE.Vector3(0, .073, .055),
  };
  let anchorCache = {};
  function refit(scale = DEFAULT_HOUSING) {
    kit.refit(scale);
    anchorCache = kit.anchorsToModel(anchorMetres, scale);
    return root;
  }
  refit();

  const smooth = THREE.MathUtils.smoothstep;
  let loadedRound = 1;
  function setAmmo(count) {
    loadedRound = count > 0 ? 1 : 0;
  }
  function pose({ reload = 0, kick = 0 } = {}) {
    // The rocket leaves on firing; the fresh round is slid in from the muzzle
    // during the second half of the reload.
    const loaded = loadedRound > 0 && kick < .008 && !(reload > 0 && reload < .55);
    rocket.visible = loaded;
    if (reload > 0) {
      const slide = smooth(reload, .50, .82);
      rocket.position.z = -.585 - (1 - slide) * .34;
    } else rocket.position.z = -.585;
    return anchorCache;
  }

  const gun = {
    root, metric, anchors: anchorCache, refit, pose, rocket, setAmmo,
    get supportAnchor() { return anchorCache.support; },
  };
  root.userData.weapon = {
    id: 'rpg',
    gripR: anchorCache.grip.toArray(),
    gripL: anchorCache.support.toArray(),
    mag: anchorCache.magazine.toArray(),
    muzzle: anchorCache.muzzle.toArray(),
    sight: anchorCache.sight.toArray(),
    chargingHandle: anchorCache.chargingHandle.toArray(),
    parts: ['rpg-rocket'],
  };
  kit.finish(root);
  return gun;
}
