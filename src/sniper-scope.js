// AWM optic ladder: one press enters 2x, a second press steps to 4x,
// and a third press collapses the optic. There is deliberately no 6x stop.
export const SNIPER_MAGNIFICATIONS = Object.freeze([2, 4]);

export function nextSniperScope(level) {
  if (level === 2) return 4;
  if (Number(level) >= 4) return 0;
  return 2;
}

export function sniperFov(baseFov, zoom) {
  return baseFov / Math.max(1, Number(zoom) || 1);
}

export function sniperLookScale(level) {
  return level ? 1 / Math.sqrt(level) : 1;
}

export function sniperScopeLabel(level) {
  return level ? level.toFixed(1) + '×' : '';
}
