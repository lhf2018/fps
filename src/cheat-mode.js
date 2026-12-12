// Cheat mode is a player-only set of toggles chosen on the deployment screen.
// The master switch lives beside Rules and Weather; every effect below is
// applied only to the local player, never to bots or mission hostiles.

export const cheatDamageScales = [2, 3, 5, 10];

export const cheatDefaults = Object.freeze({
  cheat: '0',
  cheatNoDeath: '1',
  cheatAmmo: '1',
  cheatGrenade: '1',
  cheatDamage: '1',
  cheatDamageScale: '2',
  cheatSpeed: '0',
  cheatAccuracy: '0',
});

export const cheatMasterOptions = [
  { value: '0', label: '关闭' },
  { value: '1', label: '开启' },
];

// Each row is rendered inside the deployment panel. "damage" is the only row
// with an extra multiplier picker; the rest are simple on/off switches.
export const cheatToggleOptions = [
  { key: 'cheatNoDeath', label: '不死亡', note: '生命值最低保留 1' },
  { key: 'cheatAmmo', label: '无限弹药', note: '无需换弹' },
  { key: 'cheatGrenade', label: '无限手雷', note: '投掷不消耗' },
  { key: 'cheatDamage', label: '伤害倍率', note: '仅玩家输出' },
  { key: 'cheatSpeed', label: '移动加速', note: '移动速度 ×1.5' },
  { key: 'cheatAccuracy', label: '精准射击', note: '无扩散 · 无后坐' },
];

const flag = (enabled, settings, key) => enabled && settings?.get?.(key) === '1';

export function readCheatSettings(settings) {
  const enabled = settings?.get?.('cheat') === '1';
  const requestedScale = Number(settings?.get?.('cheatDamageScale'));
  const damageScale = cheatDamageScales.includes(requestedScale) ? requestedScale : cheatDamageScales[0];
  return Object.freeze({
    enabled,
    noDeath: flag(enabled, settings, 'cheatNoDeath'),
    infiniteAmmo: flag(enabled, settings, 'cheatAmmo'),
    infiniteGrenades: flag(enabled, settings, 'cheatGrenade'),
    damageMultiplier: flag(enabled, settings, 'cheatDamage') ? damageScale : 1,
    speedMultiplier: flag(enabled, settings, 'cheatSpeed') ? 1.5 : 1,
    perfectAccuracy: flag(enabled, settings, 'cheatAccuracy'),
  });
}

// Damage from the local player is scaled; every NPC shot or explosion keeps
// its normal damage so the cheat never buffs the opposing team.
export function playerDamageScale(cheat, attackerId) {
  return cheat?.enabled && attackerId === 0 ? cheat.damageMultiplier : 1;
}

export function cheatSummary(cheat) {
  if (!cheat?.enabled) return '关闭';
  const active = [];
  if (cheat.noDeath) active.push('不死亡');
  if (cheat.infiniteAmmo) active.push('无限弹药');
  if (cheat.infiniteGrenades) active.push('无限手雷');
  if (cheat.damageMultiplier > 1) active.push('伤害 ×' + cheat.damageMultiplier);
  if (cheat.speedMultiplier > 1) active.push('加速');
  if (cheat.perfectAccuracy) active.push('精准');
  return active.length ? active.join(' · ') : '开启';
}
