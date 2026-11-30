export const weapons = {
  carbine: {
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
    label:'M4A1', damage:35, interval:82, spread:.008, recoil:1.05,
    capacity:30, reserve:210, reload:1750, pellets:1, automatic:true,
  },
  l96: {
    label:'L96A1', damage:145, interval:1080, spread:.003, recoil:2.6,
    capacity:5, reserve:35, reload:2400, pellets:1, automatic:false,
  },
  shotgun: {
    label: '霰弹枪',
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

// Values 0 and 1 are present in existing replay archives.
export const replayWeapons = ['carbine', 'shotgun', 'm4a1', 'l96'];

export function shotSound(weapon, perspective = 'battle') {
  if (weapon === 'l96' && perspective === 'battle') return 'shot-sniper';
  return perspective + '-' + (weapon === 'shotgun' ? 'shotgun' : 'carbine');
}
