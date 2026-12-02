const durations = {head:.36, body:.28, shoulder:.30, arm:.24, leg:.43};
export function react(actor, zone, amount, time, side) {
  actor.flinchPower = Math.min(1.6, reactionWeight(actor,time) + .45 + amount/90);
  actor.hitZone = zone;
  actor.hitSide = side >= 0 ? 1 : -1;
  actor.flinchDuration = durations[zone] ?? durations.body;
  actor.reactionAt = time;
  if (amount >= 66 || (zone === 'leg' && actor.flinchPower > 1.25)) actor.downUntil = time + .70;
  actor.nextFire = Math.max(actor.nextFire ?? 0,time+actor.flinchDuration,actor.downUntil ?? 0);
}
export function reactionWeight(actor,time) {
  return (actor.flinchPower || 0) * Math.max(0,1-(time-(actor.reactionAt ?? 0))/(actor.flinchDuration || 1));
}
