import * as THREE from 'three';
import { createWeaponKit } from './weapon-kit.js';

// Mk14 EBR: 7.62 x 51 mm designated marksman rifle. Dark-earth chassis,
// side-folding skeleton stock, 20-round box magazine and a 4x optic.
const DEFAULT_HOUSING = new THREE.Vector3(.51, .65, .90);

export function createDmrModel() {
  const kit = createWeaponKit();
  const { materials: m, box, cylinder, cone, torus, group, metric } = kit;
  const root = new THREE.Group();
  root.name = 'dmr';
  root.add(metric);

  // Receiver and chassis.
  box(m.tan, 0, .022, .025, .064, .086, .30, .010);
  box(m.gunmetal, 0, .070, -.035, .052, .030, .34, .008);
  box(m.darksteel, 0, .087, -.035, .048, .010, .31, .003);
  kit.rail(.093,-.035,.295);
  box(m.tan, 0, .006, -.20, .070, .070, .30, .012);
  // Vent slots in the handguard.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      box(m.black, side * .036, .010, -.285 + i * .045, .004, .018, .030, .001);
    }
  }
  // Barrel, gas block and muzzle brake.
  cylinder(m.darksteel, 0, .038, -.44, .0125, .55, 'z', 18);
  box(m.gunmetal, 0, .040, -.245, .044, .052, .055, .006);
  cylinder(m.steel, 0, .038, -.700, .017, .075, 'z', 16);
  for (let i = 0; i < 3; i++) {
    box(m.black, 0, .038, -.725 + i * .020, .040, .010, .006, .001);
  }
  // Gas tube above the barrel.
  cylinder(m.steel, 0, .064, -.43, .005, .28, 'z', 10);

  // Skeleton folding stock.
  box(m.tan, 0, .030, .215, .058, .060, .12, .008);
  box(m.gunmetal, 0, .070, .310, .038, .022, .21, .006);
  box(m.gunmetal, 0, -.010, .310, .038, .022, .21, .006);
  box(m.tan, 0, .055, .405, .052, .105, .034, .008);
  box(m.rubber, 0, .052, .428, .048, .112, .014, .005);
  box(m.tan, 0, .082, .315, .050, .045, .12, .008);
  box(m.black, 0, .106, .315, .044, .010, .10, .003);

  // Pistol grip and trigger guard.
  box(m.polymer, 0, -.075, .043, .040, .145, .056, .012, -.22);
  box(m.black, 0, -.024, -.025, .020, .010, .085, .004);
  torus(m.gunmetal, 0, -.036, -.012, .030, .004, 'x');
  box(m.gunmetal, 0, -.042, -.052, .008, .030, .006, .002, -.35);

  // 20-round box magazine: own group so the reload can strip it.
  const magazine = group('dmr-magazine', 0, -.102, -.055);
  // Build the magazine in absolute metric space, then reparent those meshes
  // into the moving group so the reload can strip it as one assembly.
  box(m.darksteel, 0, -.105, -.055, .052, .145, .092, .010);
  box(m.tan, 0, -.172, -.048, .056, .020, .098, .006);
  box(m.black, 0, -.060, -.055, .054, .018, .095, .004);
  for (let i = 0; i < 4; i++) box(m.gunmetal, 0, -.095 - i * .028, -.103, .040, .008, .010, .002);
  const magMeshes = metric.children.filter(child => child.isMesh).slice(-7);
  for (const mesh of magMeshes) {
    metric.remove(mesh);
    mesh.position.set(mesh.position.x, mesh.position.y + .102, mesh.position.z + .055);
    magazine.add(mesh);
  }

  // Trigger.
  box(m.steel, 0, -.050, -.006, .008, .030, .007, .002, -.28);

  // Compact reflex sight on the top rail. An open rectangular hood keeps the
  // sight picture clear at aim; the illuminated dot is the shared HUD reticle.
  box(m.black, 0, .098, -.064, .038, .014, .112, .004);
  box(m.darksteel, 0, .110, -.101, .032, .012, .028, .002);
  for (const side of [-1,1]) {
    box(m.gunmetal,side*.032,.029,.089,.004,.035,.125,.002);
    box(m.tan,side*.034,.027,.089,.003,.026,.116,.001);
    for (const z of [.042,.133]) {
      cylinder(m.darksteel,side*.036,.028,z,.005,.003,'x');
      cylinder(m.black,side*.038,.028,z,.0025,.001,'x',6);
    }
    for (let i=0;i<6;i++) box(m.black,side*.033,.049,.068+i*.013,.003,.004,.008,.001);
  }
  box(m.black,0,.034,.177,.060,.059,.008,.003);
  box(m.tan,0,.034,.186,.061,.057,.010,.004);
  box(m.gunmetal, 0, .118, -.105, .032, .007, .012, .002);
  box(m.gunmetal, 0, .150, -.105, .032, .007, .012, .002);
  for (const side of [-1, 1]) {
    box(m.gunmetal, side * .0145, .134, -.105, .005, .036, .012, .002);
    cylinder(m.darksteel,side*.016,.115,-.102,.004,.004,'x');
    cylinder(m.black,side*.018,.115,-.102,.002,.001,'x',6);
    for(const z of [.055,.108,.157]) {
      cylinder(m.darksteel,side*.032,.012,z,.0029,.0024,'x');
    }
    box(m.gunmetal,side*.029,.032,.218,.004,.035,.066,.002);
    for(let i=0;i<8;i++) box(m.tan,side*.031,.032,.195+i*.0065,.002,.029,.003,.0008,-.18);
  }
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(.026, .030), m.glass);
  glass.position.set(0, .134, -.108);
  metric.add(glass);

  // Folding bipod under the handguard.
  for (const side of [-1, 1]) {
    cylinder(m.gunmetal, side * .018, -.005, -.34, .0055, .18, 'z', 8);
    box(m.black, side * .018, -.010, -.43, .012, .012, .020, .003);
  }

  // Charging handle and ejection port.
  const bolt = box(m.steel, .035, .060, -.045, .018, .012, .075, .003);
  bolt.name = 'dmr-bolt';
  box(m.black, -.032, .050, -.030, .008, .028, .105, .003);
  cylinder(m.steel, -.036, .060, -.030, .006, .020, 'x', 10);

  const anchorMetres = {
    grip: new THREE.Vector3(0, -.018, .020),
    support: new THREE.Vector3(0, -.008, -.330),
    magazine: new THREE.Vector3(0, -.100, -.055),
    muzzle: new THREE.Vector3(0, .038, -.742),
    sight: new THREE.Vector3(0, .134, -.108),
    chargingHandle: new THREE.Vector3(.035, .060, -.045),
  };
  let housingScale = DEFAULT_HOUSING;
  let anchorCache = {};
  function refit(scale = DEFAULT_HOUSING) {
    housingScale = scale;
    kit.refit(scale);
    anchorCache = kit.anchorsToModel(anchorMetres, scale);
    return root;
  }
  refit();

  const smooth = THREE.MathUtils.smoothstep;
  function pose({ reload = 0, kick = 0 } = {}) {
    const out = smooth(reload, .10, .38);
    magazine.position.y = -.102 - out * .22;
    magazine.position.z = -.055 + out * .02;
    magazine.rotation.x = out * .24;
    magazine.visible = reload < .40 || reload > .82;
    // Bolt/charging handle kick.
    const boltMesh = metric.getObjectByName('dmr-bolt');
    if (boltMesh) boltMesh.position.z = -.045 + .018 * Math.sin(Math.PI * Math.min(1, kick * 4));
    return anchorCache;
  }

  const gun = {
    root, metric, anchors: anchorCache, housingScale, refit,
    pose, magazine, setAmmo() {},
    get supportAnchor() { return anchorCache.support; },
  };
  root.userData.weapon = {
    id: 'dmr',
    gripR: anchorCache.grip.toArray(),
    gripL: anchorCache.support.toArray(),
    mag: anchorCache.magazine.toArray(),
    muzzle: anchorCache.muzzle.toArray(),
    sight: anchorCache.sight.toArray(),
    chargingHandle: anchorCache.chargingHandle.toArray(),
    parts: ['dmr-magazine'],
  };
  kit.finish(root);
  return gun;
}
