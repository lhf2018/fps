import { sectors } from './hardpoint.js';

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function scoreSpawn(p, actor, match, visible, deaths) {
  if (!p.reachable) return -Infinity;
  let enemy = 60,
    ally = 60,
    pressure = 0,
    enemyCenter = 0,
    count = 0;
  for (const a of match.actors) {
    if (!a.alive || actor === a) continue;
    const d = distance(p, a);
    if (d < 1) return -Infinity;
    if (a.team === actor.team) {
      ally = Math.min(ally, d);
      continue;
    }
    enemy = Math.min(enemy, d);
    enemyCenter += a.z;
    count++;
    if (visible(p, a)) pressure += 16 / (1 + d / 12) + (match.time - a.lastShot < 2 ? 8 : 0);
    if (match.time - a.hurtAt < 3 && d < 12) pressure += 6;
  }
  for (const death of deaths) if (match.time - death.time < 7) pressure += 12 / (1 + distance(death, p));
  const behind = (p.z - enemyCenter / Math.max(1, count)) * (actor.team === 'blue' ? 1 : -1);
  // Hardpoint: weight spawns toward the active sector so neither team gets a permanent
  // positional advantage as the point rotates (symmetric for both teams).
  const sector = match.hardpoint ? sectors[match.hardpoint.index] : null;
  const pointBias = sector ? Math.max(0, 26 - Math.hypot(p.x - sector.x, p.z - sector.z)) * 0.32 : 0;
  return (
    Math.min(30, enemy) * 0.8 +
    Math.min(10, behind) * 0.25 +
    p.cover * 2 -
    Math.abs(Math.min(ally, 20) - 5) * 0.3 -
    pressure +
    pointBias
  );
}

export function chooseSpawnPoint(points, actor, match, visible, deaths) {
  let best,
    score = -Infinity;
  for (const p of points) {
    const value = scoreSpawn(p, actor, match, visible, deaths);
    if (value > score) {
      best = p;
      score = value;
    }
  }
  return best;
}
