import {weapons} from './weapons.js';
import { battleRules } from './battle-rules.js';

export function battleDamage(weapon, distance, zone = 'body') {
  const start = weapon.pellets > 1 ? 5 : 12;
  const drop = Math.min(1, Math.max(0, (distance - start) / (weapon.pellets > 1 ? 17 : 30)));
  return weapon.damage * (1 - drop * 0.6) * ({ head: 1.5, body: 1, limbs: 0.75 }[zone] ?? 1);
}

export function createStats() {
  const perWeapon = () => ({ shots: 0, hits: 0, kills: 0 });
  return {
    score: 0,
    kills: 0,
    deaths: 0,
    assists: 0,
    damage: 0,
    headshots: 0,
    streak: 0,
    bestStreak: 0,
    respawns: 0,
    weapons: Object.fromEntries(Object.keys(weapons).map(id => [id, perWeapon()])),
  };
}

export function createMatch(difficulty = 'normal', rule = 'classic') {
  if(!Object.hasOwn(battleRules,rule)) rule='classic';
  const {goal,limit}=battleRules[rule];
  return { difficulty, rule, time: 0, limit, goal, result: null, scores: { blue: 0, red: 0 }, reconUntil: {blue: 0, red: 0}, actors: [] };
}

export function decideResult(match) {
  const { blue, red } = match.scores;
  const scoreReached = match.goal !== null && Math.max(blue, red) >= match.goal;
  const timedOut = match.limit !== null && match.time + 1e-8 >= match.limit;
  if (!scoreReached && !timedOut) return null;
  return blue === red ? 'draw' : blue > red ? 'blue' : 'red';
}

export function createActor(id, team, name) {
  return {
    id,
    team,
    name,
    x: 0,
    z: 0,
    y: 1.7,
    yaw: 0,
    pitch: 0,
    weapon: 'carbine',
    phase: 'spawn',
    alive: false,
    hp: 0,
    armor: 0,
    stats: createStats(),
    contributors: new Map(),
    lastShot: -100,
    hurtAt: -100,
  };
}

export function respawnActor(actor, point, time, initial = false) {
  Object.assign(actor, {
    ...point,
    y: 1.7,
    hp: 100,
    armor: 50,
    alive: true,
    phase: initial ? 'spawn' : 'respawn',
    protectedUntil: time + 1.5,
    hurtAt: -100,
    lastShot: -100,
    lastKill: -Infinity,
    chain: 0,
    yaw: actor.team === 'blue' ? 0 : Math.PI,
    pitch: 0,
  });
  actor.contributors.clear();
  if (!initial) actor.stats.respawns++;
}

export function killActor(match, victim, killer, emit, zone = 'body') {
  if (match.result || !victim.alive || !killer || killer.team === victim.team) return false;
  victim.alive = false;
  victim.hp = victim.armor = 0;
  victim.phase = 'dead';
  victim.reviveAt = match.time + 0.22;
  victim.stats.deaths++;
  victim.stats.streak = 0;
  killer.stats.kills++;
  killer.stats.weapons[killer.weapon].kills++;
  killer.chain = match.time - killer.lastKill < 4 ? killer.chain + 1 : 1;
  killer.lastKill = match.time;
  const head = zone === 'head';
  const points = 100 + (head ? 50 : 0) + Math.min(100, (killer.chain - 1) * 25);
  killer.stats.score += points;
  killer.stats.bestStreak = Math.max(killer.stats.bestStreak, ++killer.stats.streak);
  if (killer.stats.streak % 3 === 0) match.reconUntil[killer.team] = match.time + 6;
  match.scores[killer.team]++;
  for (const [other, time] of victim.contributors) {
    if (other === killer || time < match.time - 5) continue;
    other.stats.assists++;
    other.stats.score += 40;
    emit('assist', other, victim);
  }
  emit('kill', killer, victim, {points, head, chain: killer.chain, distance: Math.round(Math.hypot(killer.x - victim.x, killer.z - victim.z))});
  emit('death', victim, killer);
  match.result = decideResult(match);
  return true;
}

export function damageActor(match, victim, attacker, amount, zone, emit) {
  if (match.result || !attacker?.alive || !victim?.alive || victim.team === attacker.team || !(amount > 0))
    return false;
  attacker.protectedUntil = 0;
  if (match.time < victim.protectedUntil) return false;
  const applied = Math.min(amount, victim.hp + victim.armor);
  const absorbed = Math.min(victim.armor, applied);
  victim.armor -= absorbed;
  victim.hp = Math.max(0, victim.hp - (applied - absorbed));
  victim.hurtAt = match.time;
  victim.contributors.set(attacker, match.time);
  attacker.stats.damage += applied;
  if (zone === 'head') attacker.stats.headshots++;
  emit('hit', attacker, victim, zone);
  emit('damage', attacker, victim, applied);
  if (victim.hp <= 0.000001) killActor(match, victim, attacker, emit, zone);
  return true;
}

export function getScoreboard(match) {
  return match.actors
    .map(({ id, name, team, phase, stats }) => {
      const totals = Object.values(stats.weapons).reduce((sum, w) => ({
        hits:sum.hits+w.hits, shots:sum.shots+w.shots,
      }), {hits:0, shots:0});
      return {
        id,
        name,
        team,
        phase,
        ...stats,
        kd: stats.kills / Math.max(1, stats.deaths),
        accuracy: totals.hits / Math.max(1, totals.shots),
      };
    })
    .sort((a, b) => b.score - a.score || b.kills - a.kills || a.deaths - b.deaths || a.id - b.id);
}
