import {shotRange} from './world-scale.js';
import {createLatestQueue} from './gpu-lifecycle.js';
import {navLinkClear} from './riposte/navigation.js';
import {startOperation,tickOperation} from './operations.js';
import {updateHardpoint,sectors,radius} from './hardpoint.js';
import {createSectorBeacons} from './hardpoint-visuals.js';
import {callSign} from './call-signs.js';
import {intersectSoldier} from './character-calibration.js';
import {world as dimensions} from './world-scale.js';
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
import { beginRound, tickRound, equipRound,squadLine } from './demolition.js';
import { chooseSpawnPoint } from './battle-spawn.js';
import { createBattleMap } from './battle-map.js';
import { createReplay } from './battle-replay.js';
import { createFallDust } from './battle-death-fx.js';
import { bakePickup, clonePickup } from './pickup-bake.js';
import { resetBot, tickBot } from './battle-ai.js';
import { isDockWalkable } from './hostile-soldiers.js';
import { weapons } from './weapons.js';
import { playerDamageScale } from './cheat-mode.js';

export function createBattleMode({
  scene,
  concrete,
  demolition=false, sector='yard',
  obstacles,
  route,
  staticHit,
  makeSoldier,
  worldWeapon,
  onEvent,
  onSpawn,
  onNearMiss,
  onBotGrenade,
  onTrace,
  onFootstep,
  groundHeight,
  blocksSight,
  random,
  cheat = null,
}) {
  const clipQueue=createLatestQueue();
  const root = new THREE.Group();
  scene.add(root);
  root.visible = false;
  const map = createBattleMap(root, concrete, demolition,sector);
  const sectorsRoot = new THREE.Group();
  root.add(sectorsRoot);
  let updateBeacons;
  const bodies = new THREE.Group();
  const fallen = new Map();
  // Pool corpse rigs by actor across spawns.
  let bodyWarm = 0;
  root.add(bodies);
  const dust = createFallDust(bodies);
  const pickups = [];
  let pickupSerial = 0;
  const pickupPools=new Map();
  const PICKUP_SHOW2 = 30 ** 2, PICKUP_HIDE2 = 32 ** 2;
  function prewarmPickups() {
    for(const [id,spec] of Object.entries(weapons)) {
      if(spec.melee || pickupPools.has(id))continue;
      const pool=[];
      const source=worldWeapon(id);if(!source){pickupPools.set(id,pool);continue;}
      // Bake once per type, then share the merged geometry across the pool.
      const baked=bakePickup(source);
      for(let i=0;i<40;i++) {
        const model=i===0?baked:clonePickup(baked);
        model.visible=false;
        // One attached representative per type is sufficient to draw shared shader
        // variants. Idle clones stay detached, avoiding a per-frame matrix walk.
        if(i===0)root.add(model);pool.push(model);
      }
      pickupPools.set(id,pool);
    }
  }
  function releasePickup(pickup) {pickup.model.userData.inUse=false;pickup.model.visible=false;root.remove(pickup.model);}


  function dropSoldier(actor,attacker) {
    let body=fallen.get(actor.id);
    if(!body){
      const model=makeSoldier(actor.weapon, actor.team);
      body={model};
      fallen.set(actor.id,body);
      bodies.add(model.root);
    }
    const model=body.model;
    body.started=match.time;
    body.landed=false;
    body.side=actor.hitSide ?? 1;
    body.variant=actor.hitZone==='leg'?1:actor.hitZone==='head'?2:actor.id % 3;
    body.heading=actor.model.root.rotation.y;
    body.turn=0;
    // Bias the fall away from the impact, then deflect along a nearby wall.
    const direction=attacker?Math.atan2(attacker.x-actor.x,attacker.z-actor.z)-body.heading:0;
    const bias=THREE.MathUtils.clamp(Math.atan2(Math.sin(direction),Math.cos(direction)),-.7,.7);
    body.braced=true;
    for(const turn of [bias,0,.65,-.65,1.3,-1.3,Math.PI]){
      const heading=body.heading+turn;
      if([.55,1.1,1.65].every(d=>isDockWalkable(obstacles,
        actor.x-Math.sin(heading)*d,actor.z-Math.cos(heading)*d))){
        body.turn=turn;body.braced=false;break;
      }
    }
    model.reset();
    model.root.position.copy(actor.model.root.position);
    model.root.rotation.copy(actor.model.root.rotation);
    model.root.visible=true;
    model.pose(actor.gait,0,0,-actor.pitch,0);
    model.fall(0,body.side,body.variant);
    actor.model.root.visible=actor.model.beam.visible=false;
  }

  function prewarmBodies(limit = 1) {
    if (!match) return 0;
    let built = 0;
    while (bodyWarm < match.actors.length && built < limit) {
      const actor = match.actors[bodyWarm++];
      if (!actor || fallen.has(actor.id)) continue;
      const model = makeSoldier(actor.weapon, actor.team);
      model.root.visible = false;
      bodies.add(model.root);
      fallen.set(actor.id, { model });
      built++;
    }
    return Math.max(0, match.actors.length - bodyWarm);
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
        model.fall(fall,side,body.variant,body.braced);
      }
    }
    dust.tick(match.time);
  }
  function spawnPickup(weaponId, x, z, auto = true) {
    if (!weaponId || weapons[weaponId]?.melee) return null;
    const pool=pickupPools.get(weaponId);
    if(!pool)throw Error('Pickup type not prewarmed: '+weaponId);
    let model=pool.find(model=>!model.userData.inUse);
    if(!model) {
      const oldest=pickups.find(p=>p.weapon===weaponId);
      if(!oldest)return null;
      pickups.splice(pickups.indexOf(oldest),1);releasePickup(oldest);model=oldest.model;
    }
    if (!model) return null;
    model.userData.inUse = true;
    model.visible = true;
    model.position.set(x, 0.06, z);
    model.rotation.set(0, random() * Math.PI * 2, 0);
    root.add(model);
    const pickup = { id: pickupSerial++, weapon: weaponId, x, z, model, spawned: match.time, auto };
    pickups.push(pickup);
    while (pickups.length > 40) {
      const stale = pickups.shift();
      releasePickup(stale);
    }
    return pickup;
  }
  function dropWeapon(weaponId, x, z, auto = true) {
    return spawnPickup(weaponId, x, z, auto);
  }
  function nearestPickup(x, z, autoOnly = false) {
    let best = null;
    for (const pickup of pickups) {
      if (autoOnly && !pickup.auto) continue;
      const dist = Math.hypot(pickup.x - x, pickup.z - z);
      if (!best || dist < best.dist) best = { id: pickup.id, weapon: pickup.weapon, x: pickup.x, z: pickup.z, dist };
    }
    return best;
  }
  function removePickup(id) {
    const index = pickups.findIndex(p => p.id === id);
    if (index < 0) return false;
    const pickup = pickups.splice(index, 1)[0];
    releasePickup(pickup);
    return true;
  }
  function updatePickups() {
    const bob = 0.06 + Math.sin(match.time * 3.2) * 0.012;
    const player = match.actors[0];
    for (const pickup of pickups) {
      pickup.model.position.y = bob+(groundHeight?.(pickup.x,pickup.z)??0);
      // A gun on the ground is a few pixels past ~30 m but still costs ~8 draws, and a
      // late fight leaves dozens of them around the map. Hide the far ones.
      if (player) {
        const d2 = (pickup.x - player.x) ** 2 + (pickup.z - player.z) ** 2;
        pickup.model.visible = d2 < (pickup.model.visible ? PICKUP_HIDE2 : PICKUP_SHOW2);
      }
      // A weapon the player drops stays inert until they step away, so the
      // same key or auto pickup cannot grab it again immediately.
      if (pickup.auto === false && player
          && Math.hypot(pickup.x - player.x, pickup.z - player.z) > 1.8) {
        pickup.auto = true;
      }
    }
  }
  function clearPickups() {
    for (const pickup of pickups) releasePickup(pickup);
    pickups.length = 0;
  }
  const replay = createReplay(),
    models = [],
    deaths = [],
    feed = [];
  const sight = new THREE.Ray();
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
  const enemyMarker = new THREE.BoxGeometry(0.105, 0.105, 0.105);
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
    const limit=Math.max(0,d-.1);
    return !staticHit(sight,limit)&&!blocksSight?.(sight,limit);
  }
  // Player damage and no-death are resolved here in one place so every bullet,
  // melee swing and frag thrown by actor 0 obeys the same cheat settings while
  // NPC damage keeps the stock rules.
  const playerScale = attacker => playerDamageScale(cheat, attacker?.id);
  const applyDamage = (victim, attacker, amount, zone, weapon) =>
    damageActor(match, victim, attacker, amount, zone, recordCombatEvent, weapon,
      cheat?.noDeath && victim?.id === 0 ? { noDeath: true } : null);
  function recordCombatEvent(type, a, b, value) {
    const e = { type, time: match.time, actor: a.id, target: b?.id, weapon: value?.weapon ?? a.weapon, value };
    latestEvent = e;
    replay.record(e);
    if(type==='kill'){
      const rank=(value.chain||1)*100+(value.head?30:0)+a.stats.streak;
      if(rank>(match.highlightScore||0)){match.highlightScore=rank;match.highlightPending=true}
    }
    if (type === 'kill') {
      feed.unshift(e);
      feed.length = Math.min(4, feed.length);
    }
    if(type==='damage' && b.model){
      b.nextPose=0;
      if(b.hp>0&&b.hp<30&&b.helpRound!==match.demolition?.round){
        b.helpRound=match.demolition?.round;
        squadLine(match,'help',b);
      }
    }
    if(type==='death'&&a.id)squadLine(match,'down',a);
    if (type === 'death') {
      if(a.id===0 && b){
        const losses=match.losses??=[];
        losses.push([+a.x.toFixed(1),+a.z.toFixed(1),Math.round(Math.hypot(a.x-b.x,a.z-b.z))]);
        if(losses.length>256)losses.shift();
      }
      if(match.hardpoint&&match.hardpoint.control===b.team){
        const point=sectors[match.hardpoint.index];
        if(Math.hypot(b.x-point.x,b.z-point.z)<=radius)b.stats.defenses=(b.stats.defenses||0)+1;
      }
      if (a.model) dropSoldier(a,b);
      if (a.id !== 0) dropWeapon(a.weapon, a.x, a.z);
      deaths.push({ x: a.x, z: a.z, time: e.time, team:a.team });
      if (deaths.length > 24) deaths.shift();
      const decisive = match.goal !== null && match.scores[b.team] >= match.goal;
      if(match.highlightPending || a.id===0 || decisive)replay.capture(match);
      if(match.highlightPending){match.highlight=replay.clip(5);match.highlightPending=false}
      if (a.id === 0 || decisive) {
        if (decisive) finalClip = replay.clip(5.2);
        else {
          // 5.2 s of replay is ~300 frame objects and a few hundred thousand numbers.
          // Building it inside the death tick made the killing frame longer than the
          // death pause itself, so hand the caller a lazy getter and build it on the
          // next task, while the fall animation is already running.
          let built = null;
          const build = () => { built ??= replay.clip(5.2); return built; };
          lastClip = build;
          clipQueue.submit(build);
        }
      }
    }
    onEvent(e, lastClip);
  }
  function spawn(a, initial = false) {
    const side = match.demolition ? (a.team===match.demolition.attack?'blue':'red') : a.team;
    const p = chooseSpawnPoint(points[side], a, match, visible, deaths);
    if (!p) {
      a.reviveAt = match.time + 0.05;
      return false;
    }
    respawnActor(a, p, match.time, initial);
    a.groundY=0;
    if (match.demolition) {
      equipRound(match,a);
      if (a.model) {
        a.model.beam.visible=false;
        if (a.model.mark) a.model.mark.visible=a.team==='blue';
      }
      a.yaw=side==='blue'?0:Math.PI;
      a.protectedUntil=match.time;
    }
    a.noiseTime = -Infinity;
    a.noiseUntil = 0;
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
    const a = createActor(id, team, callSign(id));
    const roll = id % 12;
    a.weapon = roll === 0 ? 'l96' : roll === 1 || roll === 7 ? 'm4a1'
      : roll === 2 ? 'dmr' : roll === 3 ? 'lmg' : roll === 4 ? 'shotgun'
      : roll === 5 ? 'doublebarrel' : roll === 9 ? 'smg' : 'carbine';
    if (!models[id]) {
      const m = makeSoldier(a.weapon, team),
        mark = new THREE.Mesh(team === 'red' ? enemyMarker : teamMarker, teamMaterials[team]);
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
  function resetBattle(active, difficulty, rule, teamSize) {
    prewarmPickups();
    root.visible = active;
    dust.clear();
    clearPickups();
    for(const {model} of fallen.values()) model.root.visible=false;
    for (const m of models) if (m) m.root.visible = m.beam.visible = false;
    bodyWarm = 0;
    if (!active) return;
    match = createMatch(difficulty,rule);
    startOperation(match);
    if (match.type==='demolition') {
      beginRound(match,teamSize,random);
      map.port.reset();
      map.updateObjective(match.demolition,0);
    }
    sectorsRoot.visible = !!match.hardpoint;
    if (match.hardpoint) {
      updateBeacons ??= createSectorBeacons(sectorsRoot);
      updateBeacons(match.hardpoint,0);
    }
    ticks = 0;
    deaths.length = feed.length = 0;
    finalClip = lastClip = null;
    replay.reset();
    world.match = match;
    world.reaction = { easy: 1.65, normal: 1, hard: 0.7, expert:.58 }[difficulty] ?? 1;
    points = { blue: map.points('blue', route, obstacles, teamSize), red: map.points('red', route, obstacles, teamSize) };
    const p = createActor(0, 'blue', '玩家');
    match.actors.push(p);
    spawn(p, true);
    for (let i = 1; i < teamSize * 2; i++) spawnBot(i < teamSize ? 'blue' : 'red');
    replay.capture(match);
  }
  function markNoise(a, x, z, radius, duration = 1.8) {
    if(match.time<a.noiseUntil && a.noiseRadius>radius && match.time-a.noiseTime<.45)return;
    a.noiseTime = match.time;
    a.noiseUntil = match.time + duration;
    a.noiseX = x;
    a.noiseZ = z;
    a.noiseRadius = radius;
  }
  function beginShot(a,report=1) {
    a.protectedUntil = 0;
    a.lastShot = match.time;
    a.shotX = a.x;
    a.shotZ = a.z;
    markNoise(a, a.x, a.z, a.weapon === 'shotgun' || a.weapon === 'doublebarrel' ? 52 : a.weapon === 'rpg' ? 64 : 44*report, 2.2);
    a.stats.weapons[a.weapon].shots++;
    recordCombatEvent('shot', a);
  }
  function traceActor(a, ray, max) {
    let target = null;
    for (const other of match.actors) {
      if (other === a || !other.alive) continue;
      const lower = other.model ? (other.crouch ?? 0)*dimensions.rigCrouch : dimensions.eye+(other.groundY ?? 0)-other.y;
      if (intersectSoldier(ray,max,other.x,other.groundY ?? 0,other.z,other.yaw,lower,impact)) {
        target = other;
        max = impact.distance;
      }
    }
    return target;
  }
  const ear = new THREE.Vector3(), offset = new THREE.Vector3();
  function shootPellet(a,ray,max) {
    const target = traceActor(a,ray,max);
    const zone = impact.zone;
    const listener = match.actors[0];
    if (target) max = impact.distance;
    if (listener?.alive && a !== listener && target !== listener) {
      const point = ear.set(listener.x, listener.y - .25, listener.z);
      const along = offset.subVectors(point,ray.origin).dot(ray.direction);
      if (along > .5 && along < max) {
        const miss = ray.distanceToPoint(point);
        if (miss < 1.6 && match.time >= (listener.whizUntil ?? 0)) {
          listener.whizUntil = match.time + .11;
          ray.at(along,offset).sub(point);
          onNearMiss?.(offset.x,offset.z,1 - miss / 1.6);
        }
      }
    }
    map.port?.shatter(ray,max);
    onTrace?.(ray,max);
    replay.record({type:'ray',time:match.time,actor:a.id,weapon:a.weapon,
      value:[...ray.origin.toArray(),...ray.direction.toArray(),max]});
    if (
      !target ||
      !applyDamage(target, a, battleDamage(weapons[a.weapon], max, zone, match.hardcore) * playerScale(a), zone, a.weapon)
    )
      return null;
    ray.at(max, impact.point);
    impact.normal.copy(ray.direction).negate();
    Object.assign(impact, { distance: max, killed: !target.alive, weak: zone === 'head' });
    return impact;
  }
  function shoot(a, ray) {
    beginShot(a);
    const w = weapons[a.weapon];
    let hit = false;
    for (let i = 0; i < w.pellets; i++) {
      pellet.copy(ray);
      pellet.direction.x += (random() - 0.5) * w.spread * 2;
      pellet.direction.y += (random() - 0.5) * w.spread * 2;
      pellet.direction.normalize();
      const limit = staticHit(pellet)?.distance ?? shotRange;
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
    groundHeight,
    deaths,
    route,
    visible,
    random,
    shoot,
    footstep: (bot) => {
      markNoise(bot, bot.x, bot.z, bot.phase === 'engage' ? 8 : 13, 1.1);
      onFootstep?.(bot);
    },
    botGrenade: (bot, x, z, kind) => onBotGrenade?.(bot, x, z, kind),
    coverPoints: map.covers.flatMap(({ bounds: b }) =>
      [b.min.z - 1, b.max.z + 1].map((z) => ({ x: (b.min.x + b.max.x) / 2, z })),
    ),
    corridor:(bot,goal)=>navLinkClear(obstacles,bot.x,bot.z,0,goal.x,goal.z,0),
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
  function tickBattle(dt, input, deferPlayerSpawn=false) {
    if (match.result) return match.result;
    const d=match.demolition;
    if (d?.winner) {
      d.pause-=dt;
      if (d.pause>0) return null;
      if (match.scores[d.winner]>=match.goal) return match.result=d.winner;
      beginRound(match,match.actors.length/2,random);
      match.countdown=match.demolition.classic?18:12;
      map.port.reset();
      map.updateObjective(match.demolition,match.time);
      clearPickups();
      dust.clear();
      deaths.length=feed.length=0;
      replay.reset();
      lastClip=null;
      for (const body of fallen.values()) body.model.root.visible=false;
      for (const a of match.actors) a.alive=false;
      for (const a of match.actors) spawn(a,true);
      return null;
    }
    if (match.countdown > 1e-6) {
      match.countdown = Math.max(0, match.countdown - dt);
      if (match.countdown < 1e-6) match.countdown = 0;
      return null;
    }
    match.time += dt;
    updateBodies();
    updatePickups();
    const p = match.actors[0];
    if (p.alive) Object.assign(p, input);
    for (const a of match.actors) {
      if (match.result) break;
      if (a.model?.mark) {
        a.model.mark.visible = a.alive && (a.team === p.team || match.reconUntil[p.team] > match.time);
      }
      if (a.model && match.time - a.lastShot > 0.045) a.model.beam.visible = false;
      if (!a.alive) {
        if (a.model) a.model.root.visible = false;
        if (!d && !match.wave && (a.id !== 0 || !deferPlayerSpawn) && match.time + 1e-8 >= a.reviveAt) spawn(a);
      } else if (a.model) tickBot(a, world, dt);
      else if (a.protectedUntil <= match.time) a.phase = 'engage';
    }
    if (match.hardpoint && !match.result) {
      updateHardpoint(match, dt);
      updateBeacons(match.hardpoint,match.time);
    }
    if (++ticks % 2 === 0) replay.capture(match);
    if (d) {
      tickRound(match,dt,input.interacting);
      if (d.winner && match.scores[d.winner]>=match.goal && feed.length) {
        replay.capture(match);
        finalClip=replay.clip(5.2);
      }
      map.updateObjective(d,match.time);
      return null;
    }
    if(match.wave||match.chapter||match.zones)match.result=tickOperation(match,dt,spawn);
    if(match.chapter||match.wave)return match.result;
    return (match.result ??= decideResult(match));

  }
  return {
    covers: map.covers,
    bodies,
    pickups: () => pickups.slice(),
    dropWeapon,
    nearestPickup,
    removePickup,
    meleeHit(ray, max, weapon = weapons.knife) {
      const a = match.actors[0];
      if (!a?.alive) return null;
      const target = traceActor(a, ray, max);
      if (!target) return null;
      const zone = impact.zone;
      if (!applyDamage(target, a, (weapon.damage ?? weapons.knife.damage) * playerScale(a), zone, weapon)) return null;
      ray.at(impact.distance, impact.point);
      impact.normal.copy(ray.direction).negate();
      Object.assign(impact, { distance: impact.distance, killed: !target.alive, weak: zone === 'head' });
      return impact;
    },
    recordFoley(name, gain) {
      recordCombatEvent('foley',match.actors[0],null,{name,gain});
    },
    explode(x, y, z, radius = 8.5, damage = 210, attackerId = 0, weapon = 'frag') {
      const attacker = match.actors[attackerId];
      if (!attacker?.alive) return 0;
      let hits = 0;
      const origin = new THREE.Vector3(x, y, z);
      for (const target of match.actors) {
        if (!target.alive || target.team === attacker.team) continue;
        const distance = origin.distanceTo(new THREE.Vector3(target.x, target.y - .6, target.z));
        if (distance > radius) continue;
        // A high-explosive charge keeps lethal energy across most of its radius.
        const amount = damage * (1 - distance / radius) * .92 * playerScale(attacker);
        if (applyDamage(target, attacker, amount, 'body', weapon)) hits++;
      }
      return hits;
    },
    rocketProximity(x, y, z, attackerId = 0, radius = .85) {
      const attacker = match.actors[attackerId];
      if (!attacker) return false;
      return match.actors.some(a => a.alive && a.team !== attacker.team
        && Math.hypot(a.x - x, a.z - z) < radius
        && y > (a.groundY ?? 0) + .25 && y < a.y + .55);
    },
    noise(x, z, radius) {
      const a = match.actors[0];
      if (a?.alive) markNoise(a, x, z, radius, 1.2);
    },
    get finalClip() { return finalClip; },
    resetBattle,
    prewarmBodies,
    prewarmPickups,
    disposePickups() {
      clearPickups();
      // worldWeapon(non-melee) clones Object3Ds only. Geometry/material/textures
      // belong to the source weapon and are shared with soldiers and viewmodels.
      for(const pool of pickupPools.values()){
        for(const model of pool)root.remove(model);
        // The baked merges are owned by the pool (one set per weapon type).
        for(const g of pool[0]?.userData.ownedGeometries??[])g.dispose();
      }
      pickupPools.clear();
    },
    tickBattle,
    spawnBot,
    shootPellet,
    aimDistance(a,ray,limit) { return traceActor(a,ray,limit) ? impact.distance : limit; },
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
      return typeof lastClip === 'function' ? lastClip() : lastClip;
    },
    getScoreboard: () => getScoreboard(match),
    navigationDebug:()=>match.actors.filter(a=>a.id && a.alive).map(a=>({id:a.id,style:a.style,duty:a.duty,slot:a.slot,goal:a.goal,reason:a.routeReason,path:a.path,rawPath:a.rawPath,trajectory:a.trajectory,observations:a.observations,personallyVisible:a.personallyVisible,replans:a.replans,blockedFor:a.blockedFor})),
    getMatchState: () => ({
      demolition:match.demolition && {...match.demolition,cash:match.actors[0].cash,history:match.history},
      rule:match.rule,goal:match.goal,limit:match.limit,hardcore:match.hardcore,countdown:match.countdown,
      time: match.time, smokes:match.smokes?.length ?? 0, hardpoint:match.hardpoint && {...match.hardpoint},
      fallen: [...fallen].filter(([,body])=>body.model.root.visible).map(([id,body])=>({
        id,x:body.model.root.position.x,z:body.model.root.position.z,age:match.time-body.started,
        tilt:body.model.fallAngle,
      })),
      scores: { ...match.scores },
      result: match.result,
      actors: match.actors.map(({ id, name, team, x, y, z, hp, armor, alive, protectedUntil, phase, hitZone,downUntil,hitSide }) => ({
        id,
        name,
        team,
        x,
        y,
        z,
        hp,
        armor,
        alive,
        protectedUntil, hitZone,downUntil,hitSide,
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
    damageActor(id, by, amount, zone='body', weapon) {
      return applyDamage(match.actors[id], match.actors[by], amount, zone, weapon);
    },
    get latestEvent() {
      return latestEvent;
    },
  };
}
