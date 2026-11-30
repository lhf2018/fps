import * as THREE from 'three';
import {
  createActor,
  createMatch,
  decideResult,
  damageActor,
  killActor,
  respawnActor,
  getScoreboard,
  battleDamage,
} from './battle-combat.js';
import { chooseSpawnPoint } from './battle-spawn.js';
import { createBattleMap } from './battle-map.js';
import { createReplay } from './battle-replay.js';
import { createFallDust } from './battle-death-fx.js';
import { resetBot, tickBot } from './battle-ai.js';
import { isDockWalkable } from './hostile-soldiers.js';
import { weapons } from './weapons.js';

export function createBattleMode({
  scene,
  concrete,
  obstacles,
  route,
  staticHit,
  makeSoldier,
  onEvent,
  onSpawn,
  random,
}) {
  const root = new THREE.Group();
  scene.add(root);
  root.visible = false;
  const map = createBattleMap(root, concrete);
  const bodies = new THREE.Group();
  const fallen = new Map();
  root.add(bodies);
  const dust = createFallDust(bodies);

  function dropSoldier(actor) {
    let body=fallen.get(actor.id);
    if(!body){
      const model=makeSoldier(actor.weapon);
      body={model};
      fallen.set(actor.id,body);
      bodies.add(model.root);
    }
    const model=body.model;
    body.started=match.time;
    body.landed=false;
    body.side=actor.hitSide ?? 1;
    body.heading=actor.model.root.rotation.y;
    body.turn=0;
    // Near a wall, rotate the fall towards the first clear patch of deck.
    for(const turn of [0,.65,-.65,1.3,-1.3,Math.PI]){
      const heading=body.heading+turn;
      if([.55,1.1,1.65].every(d=>isDockWalkable(obstacles,
        actor.x-Math.sin(heading)*d,actor.z-Math.cos(heading)*d))){
        body.turn=turn;break;
      }
    }
    model.reset();
    model.root.position.copy(actor.model.root.position);
    model.root.rotation.copy(actor.model.root.rotation);
    model.root.visible=true;
    model.pose(actor.gait,0,0,-actor.pitch,0);
    model.fall(0,body.side);
    actor.model.root.visible=actor.model.beam.visible=false;
  }

  function updateBodies() {
    for(const body of fallen.values()){
      const {model,started,side,heading,turn}=body;
      if(!model.root.visible)continue;
      const age=match.time-started;
      if(!body.landed && age>=.46){
        body.landed=true;
        dust.emit(model.root.position.x,model.root.position.z,heading+turn,match.time);
      }
      if(age>=4){model.root.visible=false;continue;}
      if(age<.65){
        const fall=THREE.MathUtils.smoothstep(age,0,.58);
        model.root.rotation.y=heading+turn*fall;
        model.fall(fall,side);
      }
    }
    dust.tick(match.time);
  }
  const replay = createReplay(),
    models = [],
    deaths = [],
    feed = [];
  const sight = new THREE.Ray(),
    sphere = new THREE.Sphere(),
    contact = new THREE.Vector3();
  const pellet = new THREE.Ray();
  const impact = {
    object: { userData: { surface: 'soft' } },
    point: new THREE.Vector3(),
    normal: new THREE.Vector3(),
  };
  const beamGeometry = new THREE.BoxGeometry(0.017, 0.017, 1);
  const beamMaterial = new THREE.MeshBasicMaterial({ color: 0xffcd83 });
  const axis = new THREE.Vector3(0, 0, 1);
  const teamMaterials = {
    blue: new THREE.MeshBasicMaterial({ color: 0x76cfff }),
    red: new THREE.MeshBasicMaterial({ color: 0xff816f }),
  };
  const teamMarker = new THREE.OctahedronGeometry(0.085);
  let match = createMatch(),
    points,
    ticks = 0,
    finalClip = null,
    lastClip = null,
    latestEvent = null;
  function visible(a, b) {
    sight.origin.set(a.x, (a.y ?? 1.7) - 0.16, a.z);
    sight.direction.set(b.x - a.x, (b.y ?? 1.7) - 0.32 - sight.origin.y, b.z - a.z);
    const d = sight.direction.length();
    sight.direction.normalize();
    return (staticHit(sight)?.distance ?? Infinity) >= d - 0.1;
  }
  function recordCombatEvent(type, a, b, value) {
    const e = { type, time: match.time, actor: a.id, target: b?.id, weapon: a.weapon, value };
    latestEvent = e;
    replay.record(e);
    if (type === 'kill') {
      feed.unshift(e);
      feed.length = Math.min(4, feed.length);
    }
    if(type==='damage' && b.model){
      const side=(a.x-b.x)*Math.cos(b.yaw)-(a.z-b.z)*Math.sin(b.yaw);
      b.hitSide=side>=0?1:-1;
      b.nextPose=0;
    }
    if (type === 'death') {
      if (a.model) dropSoldier(a);
      deaths.push({ x: a.x, z: a.z, time: e.time });
      if (deaths.length > 24) deaths.shift();
      const decisive = match.goal !== null && match.scores[b.team] >= match.goal;
      if (a.id === 0 || decisive) {
        replay.capture(match);
        const clip = replay.clip(5.2);
        if (a.id === 0) lastClip = clip;
        if (decisive) finalClip = clip;
      }
    }
    onEvent(e, lastClip);
  }
  function spawn(a, initial = false) {
    const p = chooseSpawnPoint(points[a.team], a, match, visible, deaths);
    if (!p) {
      a.reviveAt = match.time + 0.05;
      return false;
    }
    respawnActor(a, p, match.time, initial);
    if (a.model) {
      a.model.reset();
      a.model.root.visible = true;
      a.model.root.position.set(a.x, 0, a.z);
      resetBot(a, match.time, random);
    } else onSpawn(a);
    recordCombatEvent(initial ? 'spawn' : 'respawn', a);
    return true;
  }
  function spawnBot(team) {
    const id = match.actors.length;
    if (id >= 24 || !['blue', 'red'].includes(team)) return null;
    const a = createActor(id, team, (team === 'blue' ? '蓝' : '红') + ' · ' + String(id).padStart(2, '0'));
    a.weapon = id % 4 === 0 ? 'shotgun' : 'carbine';
    if (!models[id]) {
      const m = makeSoldier(a.weapon),
        mark = new THREE.Mesh(teamMarker, teamMaterials[team]);
      mark.position.y = 1.96;
      m.root.add(mark);
      root.add(m.root);
      m.mark = mark;
      models[id] = m;
    }
    a.model = models[id];
    a.model.mark.material = teamMaterials[team];
    if (!a.model.beam) {
      a.model.beam = new THREE.Mesh(beamGeometry, beamMaterial);
      root.add(a.model.beam);
    }
    a.model.beam.visible = false;
    match.actors.push(a);
    spawn(a, true);
    return id;
  }
  function resetBattle(active, difficulty, rule) {
    root.visible = active;
    dust.clear();
    for(const {model} of fallen.values()) model.root.visible=false;
    for (const m of models) if (m) m.root.visible = m.beam.visible = false;
    if (!active) return;
    match = createMatch(difficulty,rule);
    ticks = 0;
    deaths.length = feed.length = 0;
    finalClip = lastClip = null;
    replay.reset();
    world.match = match;
    world.reaction = { easy: 1.65, normal: 1, hard: 0.7 }[difficulty] ?? 1;
    points = { blue: map.points('blue', route, obstacles), red: map.points('red', route, obstacles) };
    const p = createActor(0, 'blue', '玩家');
    match.actors.push(p);
    spawn(p, true);
    for (let i = 1; i < 12; i++) spawnBot(i < 6 ? 'blue' : 'red');
    replay.capture(match);
  }
  function beginShot(a) {
    a.protectedUntil = 0;
    a.lastShot = match.time;
    a.shotX = a.x;
    a.shotZ = a.z;
    a.stats.weapons[a.weapon].shots++;
    recordCombatEvent('shot', a);
  }
  function shootPellet(a, ray, max) {
    let target = null,
      zone = '';
    for (const other of match.actors) {
      if (other === a || !other.alive) continue;
      for (const [part, offset, radius] of zones) {
        sphere.center.set(other.x, other.y - offset, other.z);
        sphere.radius = radius;
        if (!ray.intersectSphere(sphere, contact)) continue;
        const d = contact.distanceTo(ray.origin);
        if (d >= max) continue;
        target = other;
        zone = part;
        max = d;
      }
    }
    if (
      !target ||
      !damageActor(match, target, a, battleDamage(weapons[a.weapon], max, zone), zone, recordCombatEvent)
    )
      return null;
    ray.at(max, impact.point);
    impact.normal.copy(ray.direction).negate();
    Object.assign(impact, { distance: max, killed: !target.alive, weak: zone === 'head' });
    return impact;
  }
  const zones = [
    ['head', 0.06, 0.21],
    ['body', 0.54, 0.38],
    ['limbs', 1.14, 0.32],
    ['limbs', 1.5, 0.23],
  ];
  function shoot(a, ray) {
    beginShot(a);
    const w = weapons[a.weapon];
    let hit = false;
    for (let i = 0; i < w.pellets; i++) {
      pellet.copy(ray);
      pellet.direction.x += (random() - 0.5) * w.spread * 2;
      pellet.direction.y += (random() - 0.5) * w.spread * 2;
      pellet.direction.normalize();
      const limit = staticHit(pellet)?.distance ?? 40;
      const impact = shootPellet(a, pellet, limit);
      if (impact) hit = true;
      if (i === 0) {
        const beam = a.model.beam;
        const length = Math.min(9, impact?.distance ?? limit);
        beam.visible = true;
        beam.scale.z = length;
        beam.position.copy(pellet.origin).addScaledVector(pellet.direction, length / 2);
        beam.quaternion.setFromUnitVectors(axis, pellet.direction);
      }
    }
    if (hit) a.stats.weapons[a.weapon].hits++;
  }
  const world = {
    match,
    route,
    visible,
    random,
    shoot,
    coverPoints: map.covers.flatMap(({ bounds: b }) =>
      [b.min.z - 1, b.max.z + 1].map((z) => ({ x: (b.min.x + b.max.x) / 2, z })),
    ),
    open: (bot, x, z) =>
      isDockWalkable(obstacles, x, z) &&
      !match.actors.some(
        (other) =>
          other.alive &&
          other !== bot &&
          Math.hypot(other.x - x, other.z - z) < 0.5 &&
          Math.hypot(other.x - bot.x, other.z - bot.z) >= Math.hypot(other.x - x, other.z - z),
      ),
  };
  function tickBattle(dt, input) {
    if (match.result) return match.result;
    match.time += dt;
    updateBodies();
    const p = match.actors[0];
    if (p.alive) Object.assign(p, input);
    for (const a of match.actors) {
      if (match.result) break;
      if (a.model && match.time - a.lastShot > 0.045) a.model.beam.visible = false;
      if (!a.alive) {
        if (a.model) a.model.root.visible = false;
        if (match.time + 1e-8 >= a.reviveAt) spawn(a);
      } else if (a.model) tickBot(a, world, dt);
      else if (a.protectedUntil <= match.time) a.phase = 'engage';
    }
    if (++ticks % 2 === 0) replay.capture(match);
    return (match.result ??= decideResult(match));
  }
  return {
    covers: map.covers,
    bodies,
    recordFoley(name, gain) {
      recordCombatEvent('foley',match.actors[0],null,{name,gain});
    },
    get finalClip() { return finalClip; },
    resetBattle,
    tickBattle,
    spawnBot,
    shootPellet,
    beginShot,
    replay,
    feed,
    get player() {
      return match.actors[0];
    },
    get match() {
      return match;
    },
    get clip() {
      return lastClip;
    },
    getScoreboard: () => getScoreboard(match),
    getMatchState: () => ({
      rule:match.rule,goal:match.goal,limit:match.limit,
      time: match.time,
      fallen: [...fallen].filter(([,body])=>body.model.root.visible).map(([id,body])=>({
        id,x:body.model.root.position.x,z:body.model.root.position.z,age:match.time-body.started,
        tilt:body.model.fallAngle,
      })),
      scores: { ...match.scores },
      result: match.result,
      actors: match.actors.map(({ id, team, x, y, z, hp, armor, alive, protectedUntil, phase }) => ({
        id,
        team,
        x,
        y,
        z,
        hp,
        armor,
        alive,
        protectedUntil,
        phase,
      })),
    }),
    forceKill(id) {
      const a = match.actors[id];
      return (
        a &&
        killActor(
          match,
          a,
          match.actors.find((b) => b.alive && b.team !== a.team),
          recordCombatEvent,
        )
      );
    },
    damageActor(id, by, amount) {
      return damageActor(match, match.actors[id], match.actors[by], amount, 'body', recordCombatEvent);
    },
    get latestEvent() {
      return latestEvent;
    },
  };
}
