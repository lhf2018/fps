import * as THREE from 'three';
import { createWeaponKit } from './weapon-kit.js';

// Classic side-by-side 12 gauge double. Blued steel barrels, colour-case
// receiver, walnut straight-hand stock, double triggers and twin hammers.
const DEFAULT_HOUSING = new THREE.Vector3(.51, .65, .90);

export function createDoubleBarrelModel() {
  const kit = createWeaponKit();
  const { materials: m, box, cylinder, torus, group, metric } = kit;
  const root = new THREE.Group();
  root.name = 'doublebarrel';
  root.add(metric);

  // Continuous oval sections keep the grain flowing over the curved profile.
  const rings = [[.08,-.008,.021,.028],[.114,-.012,.019,.028],
    [.163,-.020,.017,.026],[.20,-.023,.019,.031],[.247,-.027,.022,.039],
    [.304,-.043,.024,.051],[.359,-.059,.025,.057],[.393,-.070,.025,.055]];
  const wood = new THREE.PlaneGeometry(1,1,36,rings.length-1);
  const pos = wood.attributes.position;
  rings.forEach(([z,y,w,h],j) => {
    for (let i=0;i<=36;i++) {
      const angle=i*Math.PI/18;
      pos.setXYZ(j*37+i,w*Math.cos(angle),y-h*Math.sin(angle),z);
    }
  });
  wood.computeVertexNormals();
  metric.add(new THREE.Mesh(wood,m.wood));
  box(m.rubber, 0, -.072, .397, .048, .108, .016, .006, .10);
  box(m.gunmetal, 0, -.006, .09, .048, .060, .012, .005);
  box(m.black, 0, -.050, .080, .030, .012, .055, .004);

  // Colour-case boxlock receiver.
  box(m.gunmetal, 0, .020, .015, .062, .070, .155, .010);
  for (const side of [-1, 1]) {
    box(m.darksteel, side * .0315, .020, .010, .004, .048, .115, .004);
    box(m.steel, side * .0335, .030, .008, .002, .006, .095, .001);
  }
  box(m.black, 0, .056, .012, .030, .009, .125, .003);
  // Top lever and breech face.
  box(m.steel, 0, .064, .045, .012, .006, .060, .002, 0, .18);
  box(m.darksteel, 0, .064, .012, .014, .007, .020, .002);
  box(m.steel, 0, .020, -.066, .058, .058, .014, .004);
  // Twin hammers.
  for (const side of [-1, 1]) {
    const hammer = box(m.darksteel, side * .020, .062, .085, .012, .034, .016, .004, -.35);
    hammer.name = side < 0 ? 'doublebarrel-hammer-l' : 'doublebarrel-hammer-r';
  }
  // Double trigger and guard.
  torus(m.gunmetal, 0, -.020, .020, .032, .004, 'x');
  for (const side of [-1, 1]) box(m.steel, side * .010, -.038, .015, .006, .027, .006, .002, -.25);

  // Barrels. The whole assembly shares one group so a future break-open pose
  // can rotate the tubes without disturbing the receiver.
  const barrels = group('doublebarrel-barrels', 0, .022, -.080);
  function barrelMesh(x) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(.0142, .0142, .73, 22, 1, false), m.darksteel);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.set(x, 0, -.365);
    barrels.add(mesh);
    const bore = new THREE.Mesh(new THREE.CylinderGeometry(.0110, .0110, .735, 22, 1, true), m.black);
    bore.rotation.x = Math.PI / 2;
    bore.position.set(x, 0, -.365);
    barrels.add(bore);
    const muzzle = new THREE.Mesh(new THREE.TorusGeometry(.0142, .0022, 6, 20), m.steel);
    muzzle.position.set(x, 0, -.732);
    barrels.add(muzzle);
  }
  barrelMesh(-.0185);
  barrelMesh(.0185);
  const start = metric.children.length;
  // Top and bottom ribs, front bead.
  box(m.gunmetal, 0, .0148, -.365, .017, .007, .72, .002);
  box(m.gunmetal, 0, -.0148, -.365, .026, .008, .71, .002);
  cylinder(m.steel, 0, .021, -.735, .0035, .010, 'z', 10);
  // Forend.
  box(m.wood, 0, -.028, -.335, .058, .062, .205, .014);
  box(m.wood, 0, -.015, -.445, .048, .046, .055, .012);
  box(m.black, 0, -.061, -.330, .040, .008, .16, .003);
  // Barrel band and sling swivel.
  box(m.steel, 0, -.008, -.445, .060, .012, .012, .003);
  torus(m.gunmetal, 0, -.055, -.438, .012, .003, 'y');
  for (const piece of metric.children.slice(start)) barrels.add(piece);
  // Receiver engraving plates.
  for (const side of [-1, 1]) {
    cylinder(m.steel, side * .0345, .020, .010, .010, .002, 'x', 18);
  }

  // Two live shells in the chambers.
  const shells = group('doublebarrel-shells', 0, .022, -.028);
  function shell(x) {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.CylinderGeometry(.0108, .0108, .072, 18), m.brass);
    hull.rotation.x = Math.PI / 2;
    hull.position.z = .030;
    g.add(hull);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(.0105, .0105, .060, 18), new THREE.MeshStandardMaterial({
      color: 0x8e2b22, roughness: .62, metalness: .10,
    }));
    body.rotation.x = Math.PI / 2;
    body.position.z = -.030;
    g.add(body);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(.0110, .0016, 6, 18), m.brass);
    rim.position.z = .066;
    g.add(rim);
    g.position.x = x;
    shells.add(g);
    return g;
  }
  const shellL = shell(-.0185), shellR = shell(.0185);

  const anchorMetres = {
    grip: new THREE.Vector3(0, -.012, .075),
    support: new THREE.Vector3(0, -.010, -.415),
    magazine: new THREE.Vector3(0, -.020, -.085),
    muzzle: new THREE.Vector3(0, .022, -.812),
    sight: new THREE.Vector3(0, .046, -.020),
    chargingHandle: new THREE.Vector3(0, .064, .040),
  };
  let anchorCache = {};
  function refit(scale = DEFAULT_HOUSING) {
    kit.refit(scale);
    anchorCache = kit.anchorsToModel(anchorMetres, scale);
    return root;
  }
  refit();

  const smooth = THREE.MathUtils.smoothstep;
  let loaded = 2;
  function setAmmo(count) {
    loaded = THREE.MathUtils.clamp(Math.round(count), 0, 2);
  }
  function pose({ reload = 0, kick = 0 } = {}) {
    const open = smooth(reload, .04, .22) * (1 - smooth(reload, .86, .98));
    // A modest break angle: enough to read the action, small enough that the
    // static support-hand anchor still sits on the forend.
    barrels.rotation.x = -.12 * open;
    shells.visible = reload <= .18 || reload >= .78;
    if (reload <= .18 || reload >= .78) {
      shellL.visible = loaded >= 1;
      shellR.visible = loaded >= 2;
    } else {
      shellL.visible = reload >= .78;
      shellR.visible = reload >= .52 && reload < .80;
    }
    const lever = metric.getObjectByName('doublebarrel-hammer-l');
    if (lever) lever.rotation.x = -.35 + .22 * open;
    const leverR = metric.getObjectByName('doublebarrel-hammer-r');
    if (leverR) leverR.rotation.x = -.35 + .22 * open;
    return anchorCache;
  }

  const gun = {
    root, metric, anchors: anchorCache, refit, pose, barrels, shells, setAmmo,
    get supportAnchor() { return anchorCache.support; },
  };
  root.userData.weapon = {
    id: 'doublebarrel',
    gripR: anchorCache.grip.toArray(),
    gripL: anchorCache.support.toArray(),
    mag: anchorCache.magazine.toArray(),
    muzzle: anchorCache.muzzle.toArray(),
    sight: anchorCache.sight.toArray(),
    chargingHandle: anchorCache.chargingHandle.toArray(),
    parts: [],
  };
  kit.finish(root);
  return gun;
}
