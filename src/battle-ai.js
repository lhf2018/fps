import {assignment} from './operations.js';
import {identity} from './call-signs.js';
import { roundGoal, squadLine } from './demolition.js';
import { advance, assignDuties, objectiveGoal, patrolGoal, resetMovement } from './battle-movement.js';
import { reactionWeight } from './hit-reactions.js';
import { readySpring, strideLength } from './frontline-motion.js';
import * as THREE from 'three';
import { weapons } from './weapons.js';

const aimRay = new THREE.Ray();
const aimAt = new THREE.Vector3();
export function resetBot(bot, time, random) {
  resetMovement(bot,random);
  Object.assign(bot, {
    path: [], goal:null, replans:0, blockedFor:0, trajectory:[], observations:[],
    role: bot.weapon === 'l96' ? 'sniper' : identity(bot.id).behavior,
    nextPlan: time + random() * 0.65,
    nextFire: time + 0.5 + random(),
    noiseTime: -Infinity, noiseUntil: 0, noiseRadius: 0,
    target: null,
    memory: null, lastSeen: -Infinity, teamKnownAt:-Infinity, strafeSide: bot.id%2 ? 1 : -1,
    readyWeight: 0, readyVelocity: 0, movingWeight: 0, turnGoal: bot.yaw, travelX:0, travelZ:1, cycleLength:1.28, nextPose:0,
    reloadEnds: 0, reloadProgress: 0, burst: 0,
    grenades: 1, grenadeReady: time + 7 + random() * 8,
    rounds: weapons[bot.weapon].capacity,
    reserve: weapons[bot.weapon].reserve,
    gait: random() * 4,
    stepAccum: 0,
  });
}

export function tickBot(bot, world, dt) {
  const { match, visible, route, shoot, random, open, footstep } = world;
  const t = match.time;
  const segmentHitsCircle = (x1, z1, x2, z2, cx, cz, radius) => {
    const vx = x2 - x1, vz = z2 - z1;
    const length2 = vx * vx + vz * vz;
    const t = length2 ? Math.max(0, Math.min(1, ((cx - x1) * vx + (cz - z1) * vz) / length2)) : 0;
    const px = x1 + vx * t - cx, pz = z1 + vz * t - cz;
    return px * px + pz * pz <= radius * radius;
  };
  const canSee = (bot, target) => {
    const dx = target.x - bot.x, dz = target.z - bot.z;
    const distance = Math.hypot(dx, dz);
    if (distance > 34) return false;
    if (match.smokes?.some(cloud =>
      cloud.until > performance.now() / 1000
      && segmentHitsCircle(bot.x, bot.z, target.x, target.z, cloud.x, cloud.z, cloud.radius))) return false;
    // A narrow forward cone plus a close peripheral bubble: a bot facing away
    // no longer notices a player standing behind it.
    if (distance > 3.2) {
      const facing = Math.atan2(-dx, -dz);
      const off = Math.atan2(Math.sin(facing - bot.yaw), Math.cos(facing - bot.yaw));
      if (Math.abs(off) > 1.05) return false;
    }
    return visible(bot, target);
  };
  const hear = (bot, target) => {
    const until = target.noiseUntil ?? -Infinity;
    if (until < t || t - (target.noiseTime ?? -Infinity) > 2.4) return false;
    const x = target.noiseX ?? target.x, z = target.noiseZ ?? target.z;
    return Math.hypot(x - bot.x, z - bot.z) < (target.noiseRadius ?? 0);
  };
  if (t >= bot.nextPlan) {
    assignDuties(match);
    bot.nextPlan = t + (.32 + random() * .24)*Math.sqrt(world.reaction||1);
    let best = Infinity,
      enemy = null,
      sight = false, report=null;
    for (const a of match.actors) {
      if (!a.alive || a.team === bot.team) continue;
      const d = Math.hypot(a.x - bot.x, a.z - bot.z);
      const seen = canSee(bot, a);
      const heard = !seen && hear(bot, a);
      const shared = !seen && !heard && match.actors.find(ally =>
        ally !== bot && ally.alive && ally.team === bot.team && ally.target === a
        && ally.personallyVisible && t - ally.lastSeen < 1.4 && ally.memory);
      if (!seen && !heard && !shared && !(match.reconUntil?.[bot.team] > t)) continue;
      const alliesOnTarget=match.actors.reduce((n,ally)=>n+Number(ally!==bot && ally.alive && ally.team===bot.team && ally.target===a),0);
      const point=heard?{x:a.noiseX??a.x,z:a.noiseZ??a.z}:shared?shared.memory:a;
      const cost = (seen ? 0 : heard ? 18 : shared ? 26 : 40) + (seen?d:Math.hypot(bot.x-point.x,bot.z-point.z)) + Math.min(3,alliesOnTarget)*1.65 - (bot.target===a?3:0);
      if (cost < best) {
        best = cost;
        enemy = a;
        sight = seen;
        report=point;
      }
    }
    if (bot.target !== enemy)
      bot.nextFire = Math.max(bot.nextFire, t + (0.18 + random() * 0.48) * world.reaction);
    bot.target = enemy;
    const eastPatrol = bot.x > 24 || (match.actors.length > 12 && bot.id % 4 === 3);
    const lane = eastPatrol ? 38 : bot.role === 'flank' ? ((bot.id % 2) ? 15 : -15) : ((bot.id % 3) - 1) * 9;
    let goal = { x: lane, z: bot.role === 'sniper' ? (bot.team === 'blue' ? -6 : -22) : -12 };
    bot.personallyVisible=sight;
    if(enemy){
      const heard = !sight && hear(bot, enemy);
      const precision = sight ? 0 : heard ? 2.4 : 1.8;
      const mx = report.x, mz = report.z;
      bot.memory={x:mx,z:mz};
      bot.observations.push({source:sight?'vision':heard?'sound':'recon',time:t,precision,x:mx,z:mz});
      if(bot.observations.length>12)bot.observations.shift();
      if(sight) {
        bot.lastSeen=t;
        const round=match.demolition;
        if(round) {
          if(bot.team==='blue' && (!round.contacts.blue || t-round.contacts.blue.time>6))
            squadLine(match,'contact',bot);
          round.contacts[bot.team]={x:mx,z:mz,time:t};
        }
      }
      bot.teamKnownAt=t;
    }
    bot.cover=null;
    const engage = bot.weapon === 'shotgun' || bot.weapon === 'doublebarrel' ? 11
      : bot.weapon === 'smg' ? 18 : bot.weapon === 'l96' ? 46 : bot.weapon === 'dmr' ? 38
      : bot.weapon === 'lmg' ? 26 : 23;
    if (!enemy) {
      bot.phase = 'patrol';
      if(bot.memory && t-bot.teamKnownAt<3.2){
        bot.phase='seek';
        goal=bot.memory;
      } else if (!match.hardpoint || bot.duty==='patrol') goal=patrolGoal(bot,world);
    }
    else if (t - bot.hurtAt < 1.8 || (bot.hp < 35 && sight)) {
      bot.phase = bot.hp < 35 ? 'retreat' : 'take-cover';
      let safest = -Infinity;
      for (const p of world.coverPoints) {
        const d = Math.hypot(p.x - bot.x, p.z - bot.z);
        if(!open(bot,p.x,p.z))continue;
        const occupied=match.actors.some(ally=>ally!==bot && ally.team===bot.team && ally.alive && ally.cover===p);
        const score = -d + (visible(p, bot.memory) ? 0 : 22) - (occupied ? 14 : 0)
          + (bot.hp<35 ? Math.min(14,Math.hypot(p.x-bot.memory.x,p.z-bot.memory.z))*.7 : 0);
        if (score > safest) {
          safest = score;
          goal = bot.cover = p;
        }
      }
    } else if (sight && Math.hypot(enemy.x-bot.x,enemy.z-bot.z)<engage) {
      bot.phase='engage';
      const dx=bot.memory.x-bot.x,dz=bot.memory.z-bot.z,len=Math.max(.01,Math.hypot(dx,dz));
      const offset=bot.strafeSide*(1.2+random()*1.6);
      goal=bot;
      for (const scale of [1,-1,.5,-.5]) {
        const candidate={x:bot.x+dz/len*offset*scale,z:bot.z-dx/len*offset*scale};
        if (open(bot,candidate.x,candidate.z) && (world.corridor?.(bot,candidate)??true) && visible(candidate,enemy)) {
          goal=candidate;
          if (scale<0) bot.strafeSide*=-1;
          break;
        }
      }
    }
    else {
      const covered=match.actors.some(a=>a!==bot && a.team===bot.team && a.alive &&
        a.target===enemy && a.personallyVisible && a.phase==='engage');
      bot.phase = (bot.role==='flank' || (covered && bot.style==='explorer')) && Math.abs(bot.memory.z-bot.z)>8 ? 'flank' : 'seek';
      goal =
        bot.phase === 'flank'
          ? { x: lane, z: bot.memory.z + (bot.team === 'blue' ? 4 : -4) }
          : bot.memory;
    }
    if (match.hardpoint && bot.phase !== 'retreat' && bot.phase !== 'take-cover') {
      goal=objectiveGoal(bot,world,goal,sight);
    }
    if(!sight&&(match.chapter||match.zones)){
      const task=assignment(match,bot);
      if(task){bot.phase='objective';goal=task}
    }
    if (bot.detour && (t>=bot.detour.until || Math.hypot(bot.detour.goal.x-bot.x,bot.detour.goal.z-bot.z)<1)) bot.detour=null;
    if (match.demolition && (!sight || match.demolition.action?.id===bot.id || match.demolition.planted)) {
      goal=roundGoal(match,bot);
    }
    if (bot.detour && match.demolition?.action?.id!==bot.id) goal=bot.detour.goal;
    // Hold a nearby angle for a beat. Never stall a carrier, defuser or capturer.
    if(enemy && !sight && !match.demolition && !match.hardpoint && !match.wave && !match.chapter && !match.zones &&
      bot.phase==='seek' && (bot.style==='careful'||bot.role==='sniper') &&
      t-enemy.noiseTime<.75 && Math.hypot(bot.x-bot.memory.x,bot.z-bot.memory.z)<12)goal=bot;
    const changed=!bot.goal || Math.hypot(goal.x-bot.goal.x,goal.z-bot.goal.z)>(bot.phase==='engage' ? .9 : 2);
    if (goal===bot) {
      bot.path=[];
      bot.goal=null;
      bot.stalled=bot.blockedFor=0;
      bot.rerouted=false;
    } else if (changed || !bot.path.length || (bot.rerouted && bot.blockedFor>=1)) {
      bot.goal={x:goal.x,z:goal.z};
      bot.routeReason=bot.detour?'detour':bot.rerouted?'no-progress':changed?'goal-changed':'route-complete';
      bot.path=route(bot,goal).slice(1);
      bot.rawPath=bot.path.map(p=>[...p]);
      bot.replans++;
      bot.blockedFor=0;
      if (!bot.path.length && goal===bot.patrol) bot.patrol=null;
    }
  }
  // Respect the collision grid but skip redundant staircase corners on clear runs.
  if (world.corridor && bot.path.length>1 && bot.shortcutFrom!==bot.path[0]) {
    for (let i=Math.min(6,bot.path.length-1);i>0;i--) {
      const [x,z]=bot.path[i];
      if (world.corridor(bot,{x,z})) { bot.path.splice(0,i); break; }
    }
    bot.shortcutFrom=bot.path[0];
  }
  const next = bot.path[0];
  const oldX=bot.x,oldZ=bot.z;

  if (next && t >= bot.downUntil) {
    const dx = next[0] - bot.x,
      dz = next[1] - bot.z,
      d = Math.hypot(dx, dz);
    const strideFactor = bot.hitZone === 'leg' ? 1-.45*Math.min(1,reactionWeight(bot,t)) : 1;
    const following=bot.path[1];
    const corner=following ? Math.abs(Math.atan2(following[0]-next[0],following[1]-next[1])-Math.atan2(dx,dz)) : 0;
    const cornerSpeed=corner>.7 && d<1.5 ? .55 : 1;
    const roleSpeed = bot.role === 'entry' ? 1.12 : bot.role === 'anchor' ? .84 : bot.role === 'sniper' ? .72 : bot.role === 'support' ? .92 : 1;
    const cautious=match.demolition?.clutch[bot.team] && !match.demolition.planted && match.demolition.remaining>25;
    const tempo=cautious?1.9:bot.phase==='engage'?1.75:3.1*(1+.12*Math.sin(t*1.6+bot.id));
    advance(bot,world,dt,next,tempo*bot.pace*cornerSpeed*strideFactor*roleSpeed);
    if (d>.09) bot.turnGoal = Math.atan2(-dx, -dz);
  }
  bot.vx=(bot.x-oldX)/dt;
  bot.vz=(bot.z-oldZ)/dt;
  if(world.groundHeight){
    bot.groundY=world.groundHeight(bot.x,bot.z);
    bot.y=1.7+bot.groundY;
  }
  const enemy = bot.target;
  if (match.demolition?.action?.id!==bot.id && bot.grenades > 0 && t >= bot.grenadeReady && enemy?.alive && bot.memory) {
    const lobDistance = Math.hypot(bot.memory.x - bot.x, bot.memory.z - bot.z);
    const screen=bot.phase==='retreat'||(bot.role==='support' && enemy.weapon==='l96' && bot.personallyVisible);
    if (lobDistance > 7 && lobDistance < 20 && (screen||!bot.personallyVisible) &&
      world.botGrenade?.(bot, bot.memory.x, bot.memory.z, screen?'smoke':'frag')) {
      bot.grenades--;
      bot.grenadeReady = t + 16 + random() * 10;
    }
  }
  if(enemy?.alive && bot.personallyVisible && (bot.phase==='engage' || bot.phase==='take-cover' || bot.phase==='retreat')) {
    bot.turnGoal=Math.atan2(bot.x-enemy.x,bot.z-enemy.z);
  } else if (bot.memory && !bot.personallyVisible && t-bot.teamKnownAt<2.4 &&
    Math.hypot(bot.x-bot.memory.x,bot.z-bot.memory.z)<14) {
    bot.turnGoal=Math.atan2(bot.x-bot.memory.x,bot.z-bot.memory.z);
  } else if (!enemy && !next) {
    // Idle sentries sweep their arc instead of staring at a fixed heading.
    bot.turnGoal += Math.sin(t * .7 + bot.id * 2.3) * dt * 1.15;
  }
  const glance=!enemy && next ? Math.sin(t*1.9+bot.id)*(bot.style==='careful' ? .38 : .18) : 0;
  const desired=bot.turnGoal+glance-bot.yaw;
  const turn=Math.atan2(Math.sin(desired),Math.cos(desired));
  bot.yaw+=THREE.MathUtils.clamp(turn,-dt*5.8,dt*5.8);
  const peeking = bot.phase !== 'take-cover' || bot.peekOut;
  if (match.demolition?.action?.id!==bot.id && enemy?.alive && bot.personallyVisible && Math.abs(turn)<.22 && t >= bot.nextFire && (bot.phase === 'engage' || (bot.phase === 'take-cover' && peeking)) && canSee(bot, enemy)) {
    const weapon = weapons[bot.weapon];
    const error = world.reaction * (0.17 + Math.hypot(bot.x - enemy.x, bot.z - enemy.z) * 0.024);
    bot.model.root.position.set(bot.x,bot.groundY??0,bot.z);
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
  model.root.position.set(bot.x, bot.groundY??0, bot.z);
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
  const peekCycle = Math.sin(t * 2.15 + bot.id * 1.7);
  bot.peekOut = bot.phase !== 'take-cover' || peekCycle > .55;
  const coverCrouch = bot.phase === 'take-cover' ? .78 - .66 * Math.max(0, peekCycle) : 0;
  bot.crouch = THREE.MathUtils.damp(bot.crouch,Math.max(coverCrouch,kneel*1.8),16,dt);
  model.showFlash(t - bot.lastShot < 0.06);
  if (t >= (bot.nextPose ?? 0)) {
    const viewer=match.actors[0];
    const range2=(bot.x-viewer.x)**2+(bot.z-viewer.z)**2;
    const hz=range2<64 ? 60 : range2<484 ? 30 : range2<1024 ? 18 : 12;
    bot.nextPose=t+1/(bot.movingWeight>.02?hz:Math.min(hz,20))-.00001;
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
