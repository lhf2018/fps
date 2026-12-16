import {world} from './world-scale.js';
import {react} from './hit-reactions.js';
import {weapons} from './weapons.js';
import {createHardpoint} from './hardpoint.js';
import { resolveBattle } from './battle-rules.js';

export function battleDamage(weapon, distance, zone = 'body', hardcore = false) {
  if (weapon.lethalHit) return weapon.damage;
  const defaults = weapon.pellets > 1 ? weapons.shotgun : weapons.carbine;
  const start = weapon.falloffStart ?? defaults.falloffStart;
  const drop = Math.min(1, Math.max(0, (distance - start) / (weapon.falloffLength ?? defaults.falloffLength)));
  // Buckshot keeps its punch up close and then loses it faster than a rifle
  // round; falloffFloor lets a weapon define where that curve bottoms out.
  const floor = weapon.falloffFloor ?? 0.4;
  const zoneFactor = ({ head: 1.5, body: 1, shoulder: .95, arm: .75, leg: .75, limbs: 0.75 }[zone] ?? 1);
  if (hardcore) {
    if (zone === 'head') return 1000;
    return weapon.damage * (1 - drop * (1 - floor) * .5) * 1.65 * zoneFactor;
  }
  return weapon.damage * (1 - drop * (1 - floor)) * zoneFactor;
}

export function createStats() {
  const perWeapon = () => ({ shots: 0, hits: 0, kills: 0 });
  return {
    score: 0,
    kills: 0,
    deaths: 0,
    assists: 0,
    holdSeconds: 0,
    damage: 0,
    headshots: 0,
    streak: 0,
    bestStreak: 0,
    respawns: 0,
    weapons: Object.fromEntries(Object.keys(weapons).map(id => [id, perWeapon()])),
  };
}

export function createMatch(difficulty = 'normal', spec = {}) {
  const { type = 'tdm', goal = 50, limit = 480, hardcore = false, countdown = 0 } = typeof spec === 'object' ? spec : resolveBattle(spec, '50', '8');
  return { difficulty, rule: type, type, hardcore, countdown, hardpoint: type === 'hardpoint' ? createHardpoint() : null, time: 0, limit, goal, result: null, scores: { blue: 0, red: 0 }, reconUntil: {blue: 0, red: 0}, actors: [] };
}

export function decideResult(match) {
  const { blue, red } = match.scores;
  const scoreReached = match.goal !== null && Math.max(blue, red) >= match.goal;
  if(match.hardpoint&&match.limit!=null&&match.time+1e-8>=match.limit&&match.hardpoint.control==='contested'&&!scoreReached){
    match.overtime=true;return null;
  }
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
    y: world.eye,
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
    hurtAt: -100, flinchPower:0, downUntil:0, crouch:0,
  };
}

export function respawnActor(actor, point, time, initial = false) {
  Object.assign(actor, {
    ...point,
    y: world.eye,
    hp: 100,
    armor: 50,
    alive: true,
    phase: initial ? 'spawn' : 'respawn',
    protectedUntil: time + 1.5,
    hurtAt: -100, flinchPower:0, downUntil:0, crouch:0,
    lastShot: -100,
    lastKill: -Infinity,
    chain: 0,
    yaw: actor.team === 'blue' ? 0 : Math.PI,
    pitch: 0,
  });
  actor.contributors.clear();
  if (!initial) actor.stats.respawns++;
}

export function killActor(match, victim, killer, emit, zone = 'body', weapon = killer?.weapon ?? 'carbine') {
  if (match.result || !victim.alive || !killer || killer.team === victim.team) return false;
  victim.alive = false;
  victim.hp = victim.armor = 0;
  victim.phase = 'dead';
  victim.reviveAt = match.time + 0.22;
  victim.stats.deaths++;
  const shutdown=victim.stats.streak>=3,revenge=killer.lastAttacker===victim.id;
  const rescue=match.actors.some(a=>a!==killer&&a.team===killer.team&&a.alive&&a.hp<40&&match.time-a.contributors.get(victim)<3);
  victim.lastAttacker=killer.id;killer.lastAttacker=null;
  victim.stats.streak = 0;
  killer.stats.kills++;
  // Thrown explosives are not entries in the firearm table, so credit only
  // real weapons there while the kill event still carries the frag identity.
  if (killer.stats.weapons[weapon]) killer.stats.weapons[weapon].kills++;
  killer.chain = match.time - killer.lastKill < 4 ? killer.chain + 1 : 1;
  killer.lastKill = match.time;
  const head = zone === 'head';
  const points = 100 + (head ? 50 : 0) + Math.min(100, (killer.chain - 1) * 25);
  killer.stats.killPoints=(killer.stats.killPoints||0)+points;
  killer.stats.score += points;
  killer.stats.bestStreak = Math.max(killer.stats.bestStreak, ++killer.stats.streak);
  if (killer.stats.streak % 3 === 0) match.reconUntil[killer.team] = match.time + 6;
  if (match.type==='tdm') match.scores[killer.team]++;
  for (const [other, time] of victim.contributors) {
    if (other === killer || time < match.time - 5) continue;
    other.stats.assists++;
    other.stats.score += 40;
    emit('assist', other, victim);
  }
  emit('kill', killer, victim, {
    first:!match.firstBlood,streak:killer.stats.streak,shutdown,revenge,rescue,points, head, zone, chain: killer.chain,
    weapon, grenade: weapon === 'frag',
    distance: Math.round(Math.hypot(killer.x - victim.x, killer.z - victim.z)),
  });
  match.firstBlood=true;
  emit('death', victim, killer);
  if (match.type==='tdm') match.result = decideResult(match);
  return true;
}

export function damageActor(match, victim, attacker, amount, zone, emit, weapon = attacker?.weapon, options = null) {
  if (match.demolition?.winner || match.result || !attacker?.alive || !victim?.alive || victim.team === attacker.team || !(amount > 0))
    return false;
  attacker.protectedUntil = 0;
  if (match.time < victim.protectedUntil) return false;
  const applied = Math.min(amount, victim.hp + victim.armor);
  const absorbed = Math.min(victim.armor, applied);
  victim.armor -= absorbed;
  victim.hp = Math.max(0, victim.hp - (applied - absorbed));
  // Cheat modes only touch the local player: damage still reads on screen,
  // but the health pool floors at one so no death event can fire.
  if (options?.noDeath && victim.hp <= 0.000001) victim.hp = 1;
  victim.hurtAt = match.time;
  react(victim,zone,applied,match.time,(attacker.x-victim.x)*Math.cos(victim.yaw)-(attacker.z-victim.z)*Math.sin(victim.yaw));
  victim.contributors.set(attacker, match.time);
  attacker.stats.damage += applied;
  if (zone === 'head') attacker.stats.headshots++;
  emit('hit', attacker, victim, zone);
  emit('damage', attacker, victim, applied);
  if (victim.hp <= 0.000001) killActor(match, victim, attacker, emit, zone, weapon);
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
