import { meleeWeapons } from './melee.js';

const rifleHandling = {adsRate:18, adsSpread:.28, movingSpread:.9, falloffStart:12, falloffLength:30};
export const weapons = {
  carbine: {
    ...rifleHandling,
    recoilPattern: { up: [1, 1.05, 1.08, 1.14, 1.24, 1.36, 1.48, 1.6], side: [0, .16, -.2, .24, -.3, .36, -.42, .46] },
    label: '卡宾枪',
    damage: 39,
    interval: 100,
    spread: 0.009,
    recoil: 1.3,
    capacity: 30,
    reserve: 210,
    reload: 1650,
    pellets: 1,
    automatic: true,
  },
  m4a1: {
    ...rifleHandling,
    recoilPattern: { up: [.95, 1, 1.04, 1.1, 1.18, 1.28, 1.4, 1.5], side: [0, -.14, .18, -.22, .26, -.32, .36, -.4] },
    label:'M4A1', damage:35, interval:82, spread:.008, recoil:1.05,
    capacity:30, reserve:210, reload:1750, pellets:1, automatic:true,
  },
  l96: {
    ...rifleHandling,
    recoilPattern: { up: [2.7], side: [.1] },
    label:'AWM', damage:300, lethalHit:true, interval:1080, boltCycle:950, spread:.003, recoil:2.6,
    capacity:5, reserve:35, reload:2400, pellets:1, automatic:false,
  },
  shotgun: {
    ...rifleHandling,
    recoilPattern: { up: [2.5], side: [0] },
    label: '霰弹枪',
    // 12 gauge buckshot: full power inside the pattern's point-blank window,
    // then a steep drop past 30 m instead of the old gentle rifle-style ramp.
    falloffStart: 8, falloffLength: 26, falloffFloor: .26,
    damage: 30,
    interval: 700,
    // Ten pellets in a tighter cone. At 10 m the pattern is still about a
    // torso wide, while 8 m is close enough for every pellet to connect.
    spread: 0.050,
    recoil: 2.5,
    capacity: 6,
    reserve: 42,
    // Six shells, loaded one at a time, then one stroke of the action.
    reload: 3300,
    reloadPerShell: 6,
    pellets: 10,
    automatic: false,
    // Each shot is followed by working the slide.
    pumpCycle: 620,
  },
  smg: {
    ...rifleHandling,
    recoilPattern: { up: [.72, .78, .84, .9, .96, 1.04, 1.12, 1.2], side: [0, -.22, .26, -.3, .34, -.38, .42, -.46] },
    label: '冲锋枪', falloffStart:10, falloffLength:24,
    damage: 26,
    interval: 62,
    spread: 0.013,
    recoil: 0.85,
    capacity: 30,
    reserve: 210,
    reload: 1750,
    pellets: 1,
    automatic: true,
  },
  gatling: {
    ...rifleHandling,
    recoilPattern: { up: [.82, .9, .96, 1.02, 1.08, 1.14, 1.2, 1.26, 1.32, 1.38], side: [0, -.18, .22, -.26, .3, -.34, .38, -.42, .44, -.46] },
    label: '加特林', adsRate: 7.5, adsSpread: .42, movingSpread: 1.7,
    falloffStart: 18, falloffLength: 55, falloffFloor: .38,
    damage: 28,
    interval: 50,
    spread: .018,
    recoil: 1.45,
    capacity: 200,
    reserve: 400,
    reload: 5600,
    pellets: 1,
    automatic: true,
    // The motor has to bring six barrels up to speed before the first round
    // leaves the cluster; releasing the trigger lets them coast down.
    spinUp: 420,
    spinDown: 680,
    heavy: true,
  },
  dmr: {
    ...rifleHandling,
    recoilPattern: { up: [1.7, 1.8, 1.9, 2.0, 2.1, 2.2, 2.3, 2.4], side: [.08, -.10, .12, -.14, .16, -.18, .20, -.22] },
    label: 'Mk14 EBR', adsRate: 12, adsSpread: .12, movingSpread: 1.3,
    falloffStart: 28, falloffLength: 55, falloffFloor: .5,
    damage: 78,
    interval: 250,
    spread: .0032,
    recoil: 1.9,
    capacity: 20,
    reserve: 80,
    reload: 2700,
    pellets: 1,
    automatic: false,
    marksman: true,
  },
  doublebarrel: {
    ...rifleHandling,
    recoilPattern: { up: [3.0, 3.2], side: [0, .12] },
    label: '双管霰弹枪', adsRate: 16, adsSpread: .24, movingSpread: .9,
    falloffStart: 7, falloffLength: 20, falloffFloor: .18,
    damage: 14,
    interval: 220,
    spread: .042,
    recoil: 2.8,
    capacity: 2,
    reserve: 24,
    reload: 2600,
    reloadPerShell: 2,
    pellets: 12,
    automatic: false,
    doubleBarrel: true,
    noRack: true,
  },
  lmg: {
    ...rifleHandling,
    recoilPattern: { up: [1.05, 1.10, 1.15, 1.20, 1.26, 1.32, 1.38, 1.44], side: [0, -.20, .23, -.26, .29, -.32, .35, -.38] },
    label: 'M249 SAW', adsRate: 14, adsSpread: .34, movingSpread: 1.45,
    falloffStart: 18, falloffLength: 45, falloffFloor: .45,
    damage: 38,
    interval: 88,
    spread: .011,
    recoil: 1.15,
    capacity: 100,
    reserve: 200,
    reload: 6500,
    pellets: 1,
    automatic: true,
    noRack: true,
    heavy: true,
    support: true,
  },
  rpg: {
    ...rifleHandling,
    recoilPattern: { up: [3.4], side: [.12] },
    label: 'RPG-7 火箭筒', adsRate: 9, adsSpread: .42, movingSpread: 1.8,
    damage: 320,
    interval: 1100,
    spread: 0,
    recoil: 3.2,
    capacity: 1,
    reserve: 4,
    reload: 3400,
    pellets: 1,
    automatic: false,
    rocket: true,
    rocketSpeed: 58,
    rocketRadius: 9.5,
    rocketDamage: 320,
    noRack: true,
  },
  pistol: {
    ...rifleHandling,
    recoilPattern: { up: [1.4, 1.5, 1.6], side: [.1, -.12, .14] },
    label: '手枪', adsRate: 14, adsSpread: .3, movingSpread: .8, falloffStart: 8, falloffLength: 22,
    damage: 46,
    interval: 200,
    spread: 0.006,
    recoil: 1.9,
    capacity: 12,
    reserve: 84,
    reload: 1400,
    pellets: 1,
    automatic: false,
  },
  knife: {
    ...rifleHandling,
    label: '战术匕首', melee: true, dropLocked: true, style: 'slash', range: 2.1,
    damage: 130,
    interval: 380,
    spread: 0,
    recoil: 0.2,
    capacity: 0,
    reserve: 0,
    reload: 1,
    pellets: 1,
    automatic: false,
  },
  stiletto: {
    ...rifleHandling,
    label: '穿刺匕首', melee: true, dropLocked: true, style: 'thrust', range: 2.35,
    damage: 170,
    interval: 460,
    spread: 0,
    recoil: 0.16,
    capacity: 0,
    reserve: 0,
    reload: 1,
    pellets: 1,
    automatic: false,
  },
  bowie: {
    ...rifleHandling,
    label: '猎刀', melee: true, dropLocked: true, style: 'cleave', range: 2.5,
    damage: 105,
    interval: 640,
    spread: 0,
    recoil: 0.3,
    capacity: 0,
    reserve: 0,
    reload: 1,
    pellets: 1,
    automatic: false,
  },
};
export { meleeWeapons };

export function boltProgress(weapon, age) {
  if (!weapon.boltCycle || age < 0 || age >= weapon.boltCycle) return 0;
  return age / weapon.boltCycle;
}

// Pump-action shotguns cycle the slide after every shot instead of a bolt.
export function pumpProgress(weapon, age) {
  if (!weapon.pumpCycle || age < 0 || age >= weapon.pumpCycle) return 0;
  return age / weapon.pumpCycle;
}

// Values 0 and 1 are present in existing replay archives; new weapons append after them.
export const replayWeapons = ['carbine', 'shotgun', 'm4a1', 'l96', 'smg', 'pistol', ...meleeWeapons, 'gatling', 'dmr', 'doublebarrel', 'lmg', 'rpg'];

const playerReports = {carbine:'shot-ax', m4a1:'shot-m4a1', l96:'shot-sniper', shotgun:'shot-shotgun', smg:'shot-m4a1', gatling:'shot-gatling', pistol:'shot-ax', dmr:'shot-dmr', doublebarrel:'shot-doublebarrel', lmg:'shot-lmg', rpg:'shot-rpg'};

export function shotSound(weapon, perspective = 'player') {
  // These reports are synthetic and carry their own identity; the near/far
  // recordings only exist for the legacy carbine/shotgun pair.
  if (perspective === 'player' || ['carbine', 'l96', 'pistol', 'dmr', 'doublebarrel', 'lmg', 'rpg'].includes(weapon)) {
    return playerReports[weapon] ?? playerReports.carbine;
  }
  return (perspective === 'far' ? 'foley-far' : 'near') + '-' + (weapon === 'shotgun' ? 'shotgun' : 'carbine');
}

// Primary gun slot options, ordered for the launcher and the in-game loadout picker.
export const primaryWeapons = ['carbine', 'm4a1', 'l96', 'shotgun', 'smg', 'gatling', 'dmr', 'doublebarrel', 'lmg', 'rpg'];
