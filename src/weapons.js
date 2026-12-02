const rifleHandling = {adsRate:18, adsSpread:.28, movingSpread:.9, falloffStart:12, falloffLength:30};
export const weapons = {
  carbine: {
    ...rifleHandling,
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
    label:'M4A1', damage:35, interval:82, spread:.008, recoil:1.05,
    capacity:30, reserve:210, reload:1750, pellets:1, automatic:true,
  },
  l96: {
    ...rifleHandling,
    label:'AWM', damage:300, lethalHit:true, interval:1080, boltCycle:950, spread:.003, recoil:2.6,
    capacity:5, reserve:35, reload:2400, pellets:1, automatic:false,
  },
  shotgun: {
    ...rifleHandling,
    label: '霰弹枪', falloffStart:5, falloffLength:17,
    damage: 24,
    interval: 680,
    spread: 0.066,
    recoil: 2.5,
    capacity: 6,
    reserve: 42,
    reload: 2050,
    pellets: 8,
    automatic: false,
  },
};

export function boltProgress(weapon, age) {
  if (!weapon.boltCycle || age < 0 || age >= weapon.boltCycle) return 0;
  return age / weapon.boltCycle;
}

// Values 0 and 1 are present in existing replay archives.
export const replayWeapons = ['carbine', 'shotgun', 'm4a1', 'l96'];

const playerReports = {carbine:'shot-ax', m4a1:'shot-m4a1', l96:'shot-sniper', shotgun:'shot-shotgun'};

export function shotSound(weapon, perspective = 'player') {
  if (perspective === 'player' || weapon === 'carbine' || weapon === 'l96') {
    return playerReports[weapon] ?? playerReports.carbine;
  }
  return (perspective === 'far' ? 'foley-far' : 'near') + '-' + (weapon === 'shotgun' ? 'shotgun' : 'carbine');
}
