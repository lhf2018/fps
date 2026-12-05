import {sectors} from './hardpoint.js';
import { reactionWeight } from './hit-reactions.js';
import { readySpring, strideLength } from './frontline-motion.js';
import * as THREE from 'three';
import { weapons } from './weapons.js';

const aimRay = new THREE.Ray();
const aimAt = new THREE.Vector3();
export function resetBot(bot, time, random) {
  Object.assign(bot, {
    path: [], goal:null, replans:0, blockedFor:0, trajectory:[], observations:[],
    nextPlan: time + random() * 0.65,
    nextFire: time + 0.5 + random(),
    target: null,
    memory: null, lastSeen: -Infinity, strafeSide: bot.id%2 ? 1 : -1,
    readyWeight: 0, readyVelocity: 0, movingWeight: 0, turnGoal: bot.yaw, travelX:0, travelZ:1, cycleLength:1.28, nextPose:0,
    reloadEnds: 0, reloadProgress: 0, burst: 0,
    rounds: weapons[bot.weapon].capacity,
    reserve: weapons[bot.weapon].reserve,
    gait: random() * 4,
    stepAccum: 0,
  });
}

export function tickBot(bot, world, dt) {
  const { match, visible, route, shoot, random, open, footstep } = world;
  const t = match.time;
  if (t >= bot.nextPlan) {
    bot.nextPlan = t + 0.7 + random() * 0.5;
    let best = Infinity,
      enemy = null,
      sight = false;
    for (const a of match.actors) {
      if (!a.alive || a.team === bot.team) continue;
      const d = Math.hypot(a.x - bot.x, a.z - bot.z);
      const seen = d < 34 && visible(bot, a);
      if (!seen && !(match.reconUntil?.[bot.team] > t)) continue;
      const alliesOnTarget=match.actors.reduce((n,ally)=>n+Number(ally!==bot && ally.alive && ally.team===bot.team && ally.target===a),0);
      const cost = (seen ? 0 : 40) + d + Math.min(3,alliesOnTarget)*1.65 - (bot.target===a?3:0);
      if (cost < best) {
        best = cost;
        enemy = a;
        sight = seen;
      }
    }
    if (bot.target !== enemy)
      bot.nextFire = Math.max(bot.nextFire, t + (0.18 + random() * 0.48) * world.reaction);
    bot.target = enemy;
    const eastPatrol = bot.x > 24 || (match.actors.length > 12 && bot.id % 4 === 3);
    const lane = eastPatrol ? 38 : ((bot.id % 3) - 1) * 9;
    let goal = { x: lane, z: -12 };
    if(enemy){
      bot.memory={x:enemy.x,z:enemy.z};
      bot.observations.push({source:sight?'vision':'recon',time:t,precision:sight?0:2,x:enemy.x,z:enemy.z});
      if(bot.observations.length>12)bot.observations.shift();
      if(sight)bot.lastSeen=t;
      bot.teamKnownAt=t;bot.personallyVisible=sight;
    }
    bot.cover=null;
    if (!enemy) {
      bot.phase = 'patrol';
      if(bot.memory && t-bot.lastSeen<3.2){
        bot.phase='seek';
        goal=bot.memory;
      }else if(Math.abs(bot.z+12)<6){
        goal={x:eastPatrol ? 36 : lane*.7,z:bot.team==='blue'?-22:-4};
      }
    }
    else if (t - bot.hurtAt < 1.8 || (bot.hp < 35 && sight)) {
      bot.phase = bot.hp < 35 ? 'retreat' : 'take-cover';
      let safest = -Infinity;
      for (const p of world.coverPoints) {
        const d = Math.hypot(p.x - bot.x, p.z - bot.z);
        if(!open(bot,p.x,p.z))continue;
        const occupied=match.actors.some(ally=>ally!==bot && ally.team===bot.team && ally.alive && ally.cover===p);
        const score = -d + (visible(p, enemy) ? 0 : 22) - (occupied ? 14 : 0);
        if (score > safest) {
          safest = score;
          goal = bot.cover = p;
        }
      }
    } else if (sight && Math.hypot(enemy.x-bot.x,enemy.z-bot.z)<(bot.weapon === 'shotgun' ? 11 : bot.weapon === 'smg' ? 18 : 23)) {
      bot.phase='engage';
      const dx=bot.memory.x-bot.x,dz=bot.memory.z-bot.z,len=Math.max(.01,Math.hypot(dx,dz));
      const offset=bot.strafeSide*(1.2+random()*1.6);
      const candidate={x:bot.x+dz/len*offset,z:bot.z-dx/len*offset};
      goal=open(bot,candidate.x,candidate.z) && visible(candidate,enemy)?candidate:bot;
      if(!world.corridor?.(bot,candidate))bot.strafeSide*=-1;
    }
    else {
      bot.phase = bot.id % 3 && Math.abs(enemy.z-bot.z)>10 ? 'flank' : 'seek';
      goal =
        bot.phase === 'flank' && Math.abs(bot.z - enemy.z) > 8
          ? { x: lane, z: bot.memory.z + (bot.team === 'blue' ? 4 : -4) }
          : bot.memory;
    }
    if (match.hardpoint && bot.phase !== 'retreat' && bot.phase !== 'take-cover') {
      const sector = sectors[match.hardpoint.index];
      const angle = bot.id * 2.39996;
      const spot = {x:sector.x + 2*Math.cos(angle), z:sector.z + 2*Math.sin(angle)};
      if (Math.hypot(bot.x-sector.x, bot.z-sector.z) > 3 || !sight) {
        goal = Math.hypot(bot.x-spot.x,bot.z-spot.z)<.9 ? bot : spot;
        if (!sight) bot.phase = 'objective';
      } else if (Math.hypot(goal.x-sector.x,goal.z-sector.z)>3) goal = bot;
    }
    const changed=!bot.goal || Math.hypot(goal.x-bot.goal.x,goal.z-bot.goal.z)>2;
    const next=bot.path[0];
    if(goal===bot)bot.path=[];
    else if(changed || !next || bot.blockedFor>1.5){
      bot.goal={x:goal.x,z:goal.z};bot.routeReason=changed?'goal-changed':!next?'route-complete':'no-progress';
      bot.path=route(bot,goal).slice(1);bot.rawPath=bot.path.map(p=>[...p]);bot.replans++;bot.blockedFor=0;
    }
  }
  const next = bot.path[0];
  const oldX=bot.x,oldZ=bot.z;
  let moving = 0;
  if (next && t >= bot.downUntil) {
    const dx = next[0] - bot.x,
      dz = next[1] - bot.z,
      d = Math.hypot(dx, dz);
    const strideFactor = bot.hitZone === 'leg' ? 1-.45*Math.min(1,reactionWeight(bot,t)) : 1;
    const following=bot.path[1];
    const corner=following ? Math.abs(Math.atan2(following[0]-next[0],following[1]-next[1])-Math.atan2(dx,dz)) : 0;
    const cornerSpeed=corner>.7 && d<1.5 ? .55 : 1;
    const scale = Math.min(1, (dt * cornerSpeed * strideFactor * (bot.phase==='engage'?1.75:3.1)) / Math.max(0.001, d));
    const x = bot.x + dx * scale,
      z = bot.z + dz * scale;
    if (open(bot, x, z)) {
      bot.x = x;
      bot.z = z;
      moving = 1;
    } else if(bot.blockedFor>.55) {
      const side = bot.id % 2 ? 1 : -1;
      const slideX = bot.x - dz * scale * side,
        slideZ = bot.z + dx * scale * side;
      if (open(bot, slideX, slideZ)) {
        bot.x = slideX;
        bot.z = slideZ;
        moving = 1;
      }
    }
    bot.blockedFor=moving?0:bot.blockedFor+dt;
    if (scale === 1 && moving) bot.path.shift();
    bot.turnGoal = Math.atan2(-dx, -dz);
  }
  const enemy = bot.target;
  if(enemy?.alive && bot.personallyVisible && bot.phase==='engage')bot.turnGoal=Math.atan2(bot.x-enemy.x,bot.z-enemy.z);
  const turn=Math.atan2(Math.sin(bot.turnGoal-bot.yaw),Math.cos(bot.turnGoal-bot.yaw));
  bot.yaw+=THREE.MathUtils.clamp(turn,-dt*5.8,dt*5.8);
  if (enemy?.alive && Math.abs(turn)<.22 && t >= bot.nextFire && bot.phase === 'engage' && visible(bot, enemy)) {
    const weapon = weapons[bot.weapon];
    const error = world.reaction * (0.17 + Math.hypot(bot.x - enemy.x, bot.z - enemy.z) * 0.024);
    bot.model.root.position.set(bot.x,0,bot.z);
    bot.model.root.rotation.y=bot.yaw+Math.PI;
    bot.model.muzzle.getWorldPosition(aimRay.origin);
    aimAt.set(
      enemy.x + (random() - 0.5) * error * 2,
      enemy.y - 0.58 + (random() - 0.5) * error * 2,
      enemy.z + (random() - 0.5) * error * 2,
    );
    aimRay.direction.subVectors(aimAt, aimRay.origin).normalize();

    bot.pitch = Math.asin(aimRay.direction.y);
    shoot(bot, aimRay);
    if (!bot.burst) bot.burst = 2 + Math.floor(random() * 5);
    bot.nextFire = t + weapon.interval / 1000 + (--bot.burst === 0 ? 0.24 + random() * 0.42 : 0);
    if (--bot.rounds === 0) {
      if (!bot.reserve) bot.nextFire = Infinity;
      bot.rounds = Math.min(weapons[bot.weapon].capacity, bot.reserve);
      bot.reserve -= bot.rounds;
      bot.nextFire += weapons[bot.weapon].reload / 1000;
      bot.reloadEnds = t + weapons[bot.weapon].reload / 1000;
    }
  }
  const model = bot.model;
  model.root.position.set(bot.x, 0, bot.z);
  model.root.rotation.y = bot.yaw + Math.PI;
  const dx=bot.x-oldX,dz=bot.z-oldZ,distance=Math.hypot(dx,dz);
  if(distance>1e-5){
    const yaw=model.root.rotation.y;
    const lateral=(dx*Math.cos(yaw)-dz*Math.sin(yaw))/distance;
    const forward=(dx*Math.sin(yaw)+dz*Math.cos(yaw))/distance;
    bot.travelX=THREE.MathUtils.damp(bot.travelX,lateral,16,dt);
    bot.travelZ=THREE.MathUtils.damp(bot.travelZ,forward,16,dt);
    bot.cycleLength = strideLength(distance / dt, forward, bot.phase === 'take-cover' ? .65 : 0);
    bot.gait+=distance*2*Math.PI/bot.cycleLength;
    bot.stepAccum = (bot.stepAccum ?? 0) + distance;
    if (bot.stepAccum >= (bot.phase === 'engage' ? 1.15 : 0.8)) {
      bot.stepAccum = 0;
      footstep?.(bot);
    }
  }
  if(!bot.trajectory.length || t-bot.trajectory.at(-1).time>.25){bot.trajectory.push({x:bot.x,z:bot.z,time:t});if(bot.trajectory.length>80)bot.trajectory.shift();}
  bot.movingWeight=THREE.MathUtils.damp(bot.movingWeight,Number(distance>1e-5),17,dt);
  bot.reloadProgress = t < bot.reloadEnds ? 1 - (bot.reloadEnds - t) * 1000 / weapons[bot.weapon].reload : 0;
  readySpring(bot, bot.phase === 'engage' || t - bot.lastShot < 1.2, dt);
  const kneel = Math.max(0,Math.min(1,(bot.downUntil-t)*5));
  bot.crouch = THREE.MathUtils.damp(bot.crouch,Math.max(bot.phase === 'take-cover' ? .65 : 0,kneel*1.8),16,dt);
  model.showFlash(t - bot.lastShot < 0.06);
  if (t >= (bot.nextPose ?? 0)) {
    bot.nextPose = t + (bot.movingWeight>.02 ? 1/30-.00001 : .075);
    model.pose(
      bot.gait,
      bot.movingWeight,
      bot.crouch,
      -bot.pitch,
      Math.exp(-Math.max(0,t-bot.lastShot)*22),
      reactionWeight(bot,t),
      bot.hitSide ?? 1,
      bot.travelX, bot.travelZ, bot.cycleLength, bot.readyWeight, bot.reloadProgress, bot.hitZone, t,
    );
  }
}
