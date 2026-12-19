import * as THREE from 'three';
import { createWeaponKit } from './weapon-kit.js';

// M249 SAW: 5.56 x 45 mm belt-fed squad automatic. Olive/black furniture,
// perforated heat shield, folding bipod and a 100-round soft assault pack.
const DEFAULT_HOUSING = new THREE.Vector3(.51, .65, .90);

export function createLmgModel() {
  const kit = createWeaponKit();
  const { materials: m, box, cylinder, torus, group, metric } = kit;
  const root = new THREE.Group();
  root.name = 'lmg';
  root.add(metric);

  // Receiver, top cover and feed tray.
  box(m.olive, 0, .025, .050, .082, .105, .355, .012);
  box(m.darksteel, 0, .083, .020, .076, .050, .300, .010);
  box(m.black, 0, .112, .020, .068, .012, .270, .004);
  kit.rail(.119,.020,.262);
  for(const side of [-1,1]) {
    box(m.gunmetal,side*.029,.118,.02,.0045,.003,.247,.001);
    box(m.black,side*.041,.061,.018,.0015,.002,.254,.0006);
    for(const z of [-.095,-.067,.028,.053,.088,.137]) {
      cylinder(m.darksteel,side*.041,.049,z,.0047,.003,'x');
      cylinder(m.black,side*.043,.049,z,.0023,.0013,'x',6);
    }
  }
  // Feed cover on the left side, hinged at the top.
  const feedCover = group('lmg-feed-cover', -.038, .090, -.010);
  feedCover.add(box(m.darksteel, 0, 0, 0, .010, .050, .160, .006));
  feedCover.add(box(m.black, -.006, -.010, 0, .006, .030, .120, .004));
  for(const z of [-.046,.046]) {
    feedCover.add(cylinder(m.gunmetal,-.009,-.010,z,.004,.003,'x'));
    feedCover.add(cylinder(m.black,-.0108,-.010,z,.002,.001,'x',6));
  }
  for (const side of [-1,1]) {
    box(m.gunmetal,side*.041,.042,.136,.004,.034,.147,.002);
    for (let i=0;i<8;i++) box(m.olive,side*.043,.042,.083+i*.015,.004,.023,.008,.001,-.27);
    for (const z of [.073,.20]) cylinder(m.darksteel,side*.044,.042,z,.005,.002,'x');
  }
  box(m.black,0,.086,.170,.069,.032,.008,.003);
  box(m.gunmetal,0,.086,.175,.054,.024,.006,.002);
  // Ejection port and charging handle.
  box(m.black, .040, .050, -.030, .008, .030, .090, .004);
  const charging = box(m.steel, .050, .065, -.045, .022, .014, .060, .004);
  charging.name = 'lmg-charging';

  // Barrel, gas block, heat shield and flash hider.
  cylinder(m.darksteel, 0, .030, -.400, .0115, .560, 'z', 18);
  box(m.gunmetal, 0, .030, -.205, .055, .070, .075, .008);
  // Perforated heat shield: a cage of rings over the barrel.
  for (let i = 0; i < 8; i++) {
    torus(m.gunmetal, 0, .030, -.245 - i * .045, .027, .004, 'z');
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      box(m.gunmetal, side * .026, .030, -.265 - i * .048, .006, .012, .028, .002);
    }
  }
  cylinder(m.steel, 0, .030, -.675, .017, .060, 'z', 14);
  for (let i = 0; i < 4; i++) box(m.black, 0, .030, -.700 + i * .016, .030, .008, .005, .001);

  // Carry handle, sight and top rail.
  box(m.black, 0, .135, -.035, .028, .040, .095, .006);
  cylinder(m.gunmetal, 0, .132, -.045, .0045, .090, 'z', 10);
  box(m.darksteel, 0, .150, -.030, .028, .012, .070, .004);
  torus(m.gunmetal,0,.160,.012,.007,.002,'z');
  for(const side of [-1,1]) {
    box(m.black,side*.011,.155,.012,.004,.022,.012,.0014);
    cylinder(m.darksteel,side*.015,.150,.012,.006,.007,'x');
    cylinder(m.black,side*.019,.150,.012,.0027,.002,'x',6);
  }
  for(const side of [-1,1]) box(m.black,side*.009,.108,-.204,.007,.092,.018,.002,0,0,side*.10);
  box(m.gunmetal,0,.151,-.204,.017,.005,.014,.001);
  box(m.gunmetal,0,.156,-.204,.0028,.008,.004,.0008);

  // Collapsible stock with a straight buffer tube and shoulder pad.
  cylinder(m.gunmetal, 0, .030, .305, .020, .220, 'z', 14);
  box(m.gunmetal, 0, .058, .398, .022, .014, .170, .004);
  box(m.gunmetal, 0, -.020, .398, .022, .014, .170, .004);
  box(m.olive, 0, .018, .472, .046, .082, .040, .010);
  box(m.rubber, 0, .010, .498, .050, .092, .018, .006);
  box(m.black, 0, .066, .385, .018, .010, .120, .004);
  torus(m.gunmetal, 0, -.028, .468, .012, .003, 'x');

  // Pistol grip, trigger guard and trigger.
  box(m.polymer, 0, -.075, .070, .042, .150, .058, .012, -.18);
  box(m.black, 0, -.020, .015, .022, .010, .090, .004);
  torus(m.gunmetal, 0, -.038, .040, .032, .004, 'x');
  box(m.steel, 0, -.046, .020, .008, .032, .006, .002, -.30);

  // 100-round assault pack, belt and feed chute.
  const ammoBox = group('lmg-ammo-box', 0, -.185, -.040);
  ammoBox.add(box(m.black, 0, 0, 0, .105, .150, .190, .016));
  ammoBox.add(box(m.olive, 0, .066, 0, .098, .026, .176, .008));
  ammoBox.add(box(m.rubber, 0, -.070, 0, .090, .012, .170, .006));
  for (let i = 0; i < 5; i++) ammoBox.add(box(m.brass, .048, .030 - i * .024, .020, .018, .009, .013, .002));
  box(m.polymer,0,-.068,-.059,.064,.09,.104,.008);
  box(m.gunmetal,0,-.018,-.152,.022,.025,.063,.005);
  box(m.gunmetal,0,-.103,-.056,.078,.018,.116,.004);
  // Belt links climb from the pack into the feed tray.
  for (let i = 0; i < 5; i++) {
    const y = -.080 + i * .022, z = -.070 + i * .010;
    box(m.brass, .030, y, z, .018, .010, .014, .002);
    box(m.gunmetal, .040, y + .005, z, .010, .014, .008, .002);
  }
  box(m.darksteel, .040, .025, -.055, .045, .020, .070, .006);

  // Folding bipod under the heat shield. The legs hang down from the gas block
  // and meet the deck when the gun is braced, rather than floating in profile.
  for (const side of [-1, 1]) {
    cylinder(m.gunmetal, side * .020, -.054, -.390, .006, .152, 'y', 8);
    box(m.black, side * .020, -.132, -.390, .014, .010, .022, .003);
    cylinder(m.steel, side * .020, -.140, -.390, .004, .026, 'y', 8);
  }
  box(m.gunmetal, 0, -.124, -.390, .046, .008, .012, .003);

  // Sling loop.
  torus(m.gunmetal, 0, -.012, -.155, .014, .003, 'x');

  const anchorMetres = {
    grip: new THREE.Vector3(0, -.018, .050),
    support: new THREE.Vector3(0, -.020, -.320),
    magazine: new THREE.Vector3(0, -.180, -.040),
    muzzle: new THREE.Vector3(0, .030, -.708),
    sight: new THREE.Vector3(0, .160, -.050),
    chargingHandle: new THREE.Vector3(.050, .065, -.045),
  };
  let anchorCache = {};
  function refit(scale = DEFAULT_HOUSING) {
    kit.refit(scale);
    anchorCache = kit.anchorsToModel(anchorMetres, scale);
    return root;
  }
  refit();

  const smooth = THREE.MathUtils.smoothstep;
  function pose({ reload = 0, kick = 0 } = {}) {
    const drop = smooth(reload, .05, .25);
    const seat = smooth(reload, .62, .88);
    ammoBox.position.y = -.185 - drop * .20 + seat * .20;
    ammoBox.rotation.x = (drop-seat) * .18;
    ammoBox.visible = reload < .34 || reload > .68;
    feedCover.rotation.z = -.75 * (smooth(reload, .03, .12) * (1 - smooth(reload, .86, .97)));
    const handle = metric.getObjectByName('lmg-charging');
    if (handle) handle.position.z = -.045 + .020 * kick;
    return anchorCache;
  }

  const gun = {
    root, metric, anchors: anchorCache, refit, pose, ammoBox, feedCover, setAmmo() {},
    get supportAnchor() { return anchorCache.support; },
  };
  root.userData.weapon = {
    id: 'lmg',
    gripR: anchorCache.grip.toArray(),
    gripL: anchorCache.support.toArray(),
    mag: anchorCache.magazine.toArray(),
    muzzle: anchorCache.muzzle.toArray(),
    sight: anchorCache.sight.toArray(),
    chargingHandle: anchorCache.chargingHandle.toArray(),
    parts: ['lmg-ammo-box'],
  };
  kit.finish(root);
  return gun;
}
