// Relative turn inertia, forward reach (m), time to settle after stopping (s).
const profiles = {
  pistol: [.62,.72,.07], smg:[.78,.96,.085], m4a1:[.94,1.15,.11],
  l96:[1.32,1.4,.17], dmr:[1.16,1.32,.14], lmg:[1.42,1.32,.18],
  gatling:[1.65,1.45,.22], rpg:[1.38,1.35,.17],
  shotgun:[1.12,1.31,.13], doublebarrel:[1.06,1.1,.12],
};
const standard=[1,1.24,.12];
export function handling(id) { return profiles[id] ?? standard; }

export function reloadTime(id,weapon,rounds) {
  // A retained round skips the final charging action on box-fed guns.
  return rounds>0 && ['carbine','m4a1','pistol','smg','dmr'].includes(id)
    ? Math.round(weapon.reload*.84) : weapon.reload;
}

export function movementPenalty(id,previous,speed,dt) {
  const target=Math.min(1,speed/5);
  return Math.max(target,previous-dt/handling(id)[2]);
}
export function newBurst(timeMs,lastMs) { return timeMs-lastMs>=320; }

export function footstepRadius(surface,crouch,slow,sprint) {
  const base=crouch?3:slow?4.5:12+5*sprint;
  return base*(surface==='water'?1.3:surface==='metal'?1.18:1);
}

export function voicePriority(id,local) {
  if(local || /^(frontline-(head|kill)|battle-(hit|kill)|hit-confirm|kill-confirm)$/.test(id))return 4;
  if(/^(whiz|(?:foley-)?step-|near-|(?:foley-)?hurt)/.test(id))return 3;
  return /^(shot-|foley-far-|enemy-)/.test(id)?2:1;
}
