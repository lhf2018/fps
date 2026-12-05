import {navLinkClear} from './riposte/navigation.js';
import {weapons} from './weapons.js';
import {battleDamage} from './battle-combat.js';
import {world} from './world-scale.js';
import {react, reactionWeight} from './hit-reactions.js';
import * as THREE from 'three';
import { dockBounds } from './dock-scene.js';

const startPositions = [[-5.1, -6.3], [4.8, -12.7], [-11.6, -12.1], [12, -9],
  [-11.5, 3.1], [9.7, 4.5], [-6.8, -20], [6.8, -21], [-11.8, -31.5], [8, -29]];
const gridStep = .72;
const bodyRadius = world.radius;
const columns = Math.ceil((dockBounds.right - dockBounds.left) / gridStep);
const rows = Math.ceil((dockBounds.front - dockBounds.back) / gridStep);
const gridSize = columns * rows;

export function isDockWalkable(obstacles,x,z) {
    return x > dockBounds.left + .35 && x < dockBounds.right - .35
      && z > dockBounds.back + .35 && z < dockBounds.front - .35
      && !obstacles.some(({ min, max }) => min.y < 1.57 && max.y > .24
        && x > min.x - bodyRadius && x < max.x + bodyRadius
        && z > min.z - bodyRadius && z < max.z + bodyRadius);
  }

export function createHostiles(soldiers, root, obstacles, staticHit, damage, onFire, random) {
  const tracerMaterial = new THREE.MeshBasicMaterial({ color: 0xfbb466 });
  const tracerGeometry = new THREE.BoxGeometry(.019, .019, 1);
  const units = soldiers.map((model, index) => {
    const tracer = new THREE.Mesh(tracerGeometry, tracerMaterial);
    root.add(model.root, tracer);
    return {
      id: 'soldier', index, model, tracer, phase: 'dead', hp: 0, path: [],
      serial: 0, shots: 0, nextPlan: 0, nextFire: 0, burst: 0, flashUntil: 0, drop: 0,
      movement: 0, crouch: 0, gait: 0, recoil: 0, evadeUntil: 0,
      body: new THREE.Vector3(), weak: new THREE.Vector3(), sight: false,
    };
  });
  const from = new THREE.Vector3(), eye = new THREE.Vector3(), to = new THREE.Vector3();
  const delta = new THREE.Vector3(), up = new THREE.Vector3(0, 0, 1);
  const ray = new THREE.Ray();
  const edgeClear = new Int8Array(gridSize*4).fill(-1);
  const blocked = new Uint8Array(gridSize), distance = new Int16Array(gridSize);
  const fromCell = new Int16Array(gridSize), queue = new Int16Array(gridSize);
  let shotCount = 0, entryCursor = 0, gridDirty = true;

  const open=(x,z)=>isDockWalkable(obstacles,x,z);

  function blocksPlayer(x, z, feet) {
    return units.some(unit => unit.phase !== 'dead' && feet < unit.model.root.position.y + world.height && (unit.model.root.position.x - x) ** 2
      + (unit.model.root.position.z - z) ** 2 < .53 ** 2);
  }

  function rebuildGrid() {
    edgeClear.fill(-1);
    for (let i = 0; i < gridSize; i++) blocked[i] = Number(!open(xAt(i), zAt(i)));
  }
  function xAt(i) { return dockBounds.left + (i % columns + .5) * gridStep; }
  function zAt(i) { return dockBounds.back + (Math.floor(i / columns) + .5) * gridStep; }
  function cellOf(x, z) {
    const column = THREE.MathUtils.clamp(Math.floor((x - dockBounds.left) / gridStep), 0, columns - 1);
    const row = THREE.MathUtils.clamp(Math.floor((z - dockBounds.back) / gridStep), 0, rows - 1);
    const nearest = row * columns + column;
    if (!blocked[nearest]) return nearest;
    for (let radius = 1; radius <= 4; radius++) {
      for (let r = Math.max(0, row - radius); r <= Math.min(rows - 1, row + radius); r++) {
        for (let c = Math.max(0, column - radius); c <= Math.min(columns - 1, column + radius); c++) {
          const cell = r * columns + c;
          if (!blocked[cell]) return cell;
        }
      }
    }
    return -1;
  }
  function visible(x, y, z, target) {
    ray.origin.set(x, y, z);
    ray.direction.subVectors(target, ray.origin);
    const length = ray.direction.length();
    if (length < .05) return true;
    ray.direction.divideScalar(length);
    const cover = staticHit(ray);
    return !cover || cover.distance >= length - .11;
  }

  function flood(start, limit, goal = -1) {
    distance.fill(-1);
    fromCell.fill(-1);
    distance[start] = 0;
    queue[0] = start;
    let cursor = 0, count = 1;
    while (cursor < count) {
      const cell = queue[cursor++];
      if (cell === goal) break;
      if (distance[cell] >= limit) continue;
      const column = cell % columns;
      for (let side = 0; side < 4; side++) {
        const next = side === 0 ? cell - columns : side === 1 ? cell + columns
          : side === 2 ? (column ? cell - 1 : -1) : (column < columns - 1 ? cell + 1 : -1);
        if (next < 0 || next >= gridSize || blocked[next] || distance[next] >= 0) continue;
        const edge=cell*4+side;
        if(edgeClear[edge]<0)edgeClear[edge]=Number(navLinkClear(obstacles,xAt(cell),zAt(cell),0,xAt(next),zAt(next),0,bodyRadius));
        if(!edgeClear[edge])continue;
        distance[next] = distance[cell] + 1;
        fromCell[next] = cell;
        queue[count++] = next;
      }
    }
    return count;
  }

  function walkingRoute(player, target) {
    if (gridDirty) { rebuildGrid(); gridDirty = false; }
    const start = cellOf(player.x,player.z), goal = cellOf(target.x,target.z);
    if (start < 0 || goal < 0) return [];
    flood(start,gridSize,goal);
    if (distance[goal] < 0) return [];
    const points = [];
    for (let cell=goal; cell!==-1; cell=fromCell[cell]) points.push([xAt(cell),zAt(cell)]);
    return points.reverse();
  }

  function plan(unit, player, takeCover) {
    const pos = unit.model.root.position;
    const start = cellOf(pos.x, pos.z);
    if (start < 0) return [];
    const count = flood(start,58);
    let best = -1, bestWeight = Infinity;
    const range = Math.hypot(pos.x - player.x, pos.z - player.z);
    const preferred = takeCover ? Math.max(4.5, Math.min(11, range)) : 8.2;
    for (let i = 0; i < count; i++) {
      const cell = queue[i];
      const steps = distance[cell];
      if (takeCover && (steps < 2 || steps > 9)) continue;
      const x = xAt(cell), z = zAt(cell);
      const gap = Math.hypot(x - player.x, z - player.z);
      if (gap < (takeCover ? 2.8 : 4) || gap > 20) continue;
      const weight = steps * (takeCover ? .37 : .18) + Math.abs(gap - preferred) * (takeCover ? .38 : .67);
      if (weight >= bestWeight) continue;
      const hasClearShot = visible(x, takeCover ? .94 : 1.45, z, player);
      if (takeCover === hasClearShot) continue;
      bestWeight = weight;
      best = cell;
    }
    if (best < 0) return [];
    const path = [];
    for (let cell = best; cell !== start; cell = fromCell[cell]) path.push(cell);
    return path;
  }

  function updateTargets(unit) {
    const pos = unit.model.root.position;
    unit.body.set(pos.x, 1.03 - unit.crouch * .29, pos.z);
    unit.weak.set(pos.x, pos.y + world.head - unit.crouch * world.rigCrouch, pos.z);
  }

  function reset() {
    shotCount = 0;
    entryCursor = 0;
    gridDirty = true;
    for (const unit of units) {
      unit.phase = 'dead';
      unit.path.length = 0;
      unit.model.root.visible = false;
      unit.tracer.visible = false;
    }
  }

  function entryCell(player) {
    let best = -1, bestScore = Infinity, bestIndex = 0;
    for (let i = 0; i < startPositions.length; i++) {
      const index = (entryCursor + i) % startPositions.length;
      const cell = cellOf(...startPositions[index]);
      if (cell < 0) continue;
      const x = xAt(cell), z = zAt(cell);
      const range = Math.hypot(x - player.x, z - player.z);
      if (range < 9 || range > 30 || blocksPlayer(x, z)) continue;
      // Prefer an approach behind scenery, then a different lane each arrival.
      const score = (visible(x, 1.45, z, player) ? 10 : 0) + Math.abs(range - 16) * .22 + i * .8;
      if (score < bestScore) { best = cell; bestScore = score; bestIndex = index; }
    }
    if (best >= 0) entryCursor = (bestIndex + 1) % startPositions.length;
    return best;
  }

  function spawn(serial, time, difficulty, x, y, z) {
    return deploy(serial, time, difficulty, null, x, y, z);
  }
  function reinforce(serial, time, difficulty, player) {
    return deploy(serial, time, difficulty, player);
  }
  function deploy(serial, time, difficulty, player, x, y, z) {
    const unit = units.find(item => item.phase === 'dead' && !item.model.root.visible);
    if (!unit) return null;
    if (gridDirty) { rebuildGrid(); gridDirty = false; }
    const spawnAt = startPositions[unit.index % startPositions.length];
    const cell = player ? entryCell(player)
      : cellOf(Number.isFinite(x) ? x : spawnAt[0], Number.isFinite(z) ? z : spawnAt[1]);
    if (cell < 0) return null;
    Object.assign(unit, {
      serial, phase: 'seek', hp: Math.round(108 * difficulty ** .34), shots: 0, burst: 0, drop: 0,
      nextPlan: time, nextFire: time + .74, flashUntil: 0, movement: 0, crouch: 0, gait: 0, recoil: 0,
      readyWeight:.55, posePitch:.17, evadeUntil: 0, sight: false, rounds:weapons.carbine.capacity,reloadEnds:0,nextSight:0, downUntil:0, flinchPower:0, flinch: 0, impactSide: 1,
    });
    unit.path.length = 0;
    unit.model.reset();
    unit.model.root.position.set(xAt(cell), Number.isFinite(y) ? y : 0, zAt(cell));
    unit.model.root.rotation.y = 0;
    unit.model.root.visible = true;
    unit.model.pose(0, 0, 0, 0, 0);
    updateTargets(unit);
    return serial;
  }

  function fire(unit, time, player, difficulty) {
    unit.model.muzzle.getWorldPosition(from);
    if (!visible(from.x, from.y, from.z, player)) return false;
    unit.shots++;
    shotCount++;
    unit.rounds--;
    unit.recoil = .92;
    unit.flashUntil = time + .071;
    unit.model.showFlash(true);
    unit.tracer.visible = true;
    to.copy(player);
    const range = from.distanceTo(player);
    const hit = random() < THREE.MathUtils.clamp((.78 - range * .026) * difficulty, .12, .83);
    if (!hit) {
      to.x += (random() < .5 ? -1 : 1) * (.42 + random() * .75);
      to.y += (random() - .3) * .63;
    }
    delta.subVectors(to, from);
    unit.tracer.position.copy(from).addScaledVector(delta, .33);
    unit.tracer.scale.z = Math.min(1.45, delta.length() * .36);
    unit.tracer.quaternion.setFromUnitVectors(up, delta.normalize());
    onFire(from,unit,delta,range);
    // Extraction uses its own encounter damage budget and the shared falloff curve.
    if (hit) damage(Math.max(1,Math.round(battleDamage(weapons.carbine,range)*7/weapons.carbine.damage*difficulty)),unit);
    return true;
  }

  function tick(dt, time, player, difficulty) {
    for (const unit of units) {
      if (unit.phase === 'dead') {
        if (!unit.model.root.visible) continue;
        unit.drop += dt;
        unit.model.fall(THREE.MathUtils.smoothstep(unit.drop, 0, .51), unit.impactSide);
        if (unit.drop > 6) unit.model.root.visible = false;
        continue;
      }
      const pos = unit.model.root.position;
      if (time >= unit.flashUntil && unit.tracer.visible) {
        unit.tracer.visible = false;
        unit.model.showFlash(false);
      }
      const gap = Math.hypot(player.x - pos.x, player.z - pos.z);
      eye.copy(player).y -= .18;
      if (time >= unit.nextSight) {
        unit.sight = gap < 25 && visible(pos.x, pos.y + 1.44 - unit.crouch * .27, pos.z, eye);
        unit.nextSight = time + .10 + unit.index*.013;
      }
      if (time >= unit.nextPlan) {
        unit.nextPlan = time + .77 + .125 * unit.index;
        const evading = time < unit.evadeUntil;
        if (unit.phase === 'dodge' && evading && unit.path.length) {
          // Finish moving to the selected cover before choosing another route.
        } else if (evading && !unit.sight) {
          unit.phase = 'cover';
          unit.path.length = 0;
        } else if (evading) {
          unit.path = plan(unit, eye, true);
          if (unit.path.length) unit.phase = 'dodge';
        } else if (unit.sight && gap <= 15) {
          unit.phase = 'attack';
          unit.path.length = 0;
        } else {
          unit.phase = 'seek';
          unit.path = plan(unit, eye, false);
        }
      }
      const next = unit.path.at(-1);
      let moving = 0;
      if (next !== undefined && time >= unit.downUntil) {
        delta.set(xAt(next) - pos.x, 0, zAt(next) - pos.z);
        if (delta.lengthSq() < .075 ** 2) {
          unit.path.pop();
          if (!unit.path.length && unit.phase === 'dodge' && !unit.sight) {
            unit.phase = 'cover';
            unit.evadeUntil = Math.max(unit.evadeUntil, time + .65);
            unit.nextPlan = time + .32;
          }
        }
        else {
          const strideFactor = unit.hitZone === 'leg' ? 1 - .45*Math.min(1,reactionWeight(unit,time)) : 1;
          delta.clampLength(0, dt * strideFactor * (unit.phase === 'dodge' ? 4.4 : 3.1));
          const x = pos.x + delta.x, z = pos.z + delta.z;
          if (open(x, z)) {
            pos.set(x, 0, z);
            unit.gait += delta.length() * 2*Math.PI/1.28;
            moving = 1;
          } else {
            unit.path.length = 0;
            unit.nextPlan = time;
          }
        }
      }
      const aiming = unit.sight && unit.phase === 'attack';
      const heading = moving && !aiming ? Math.atan2(delta.x, delta.z) : Math.atan2(player.x - pos.x, player.z - pos.z);
      const difference = heading - unit.model.root.rotation.y;
      const angle = Math.atan2(Math.sin(difference), Math.cos(difference));
      unit.model.root.rotation.y += angle * (1 - Math.exp(-13 * dt));
      if(moving){
        const yaw=unit.model.root.rotation.y;
        const length=delta.length();
        unit.travelX=(delta.x*Math.cos(yaw)-delta.z*Math.sin(yaw))/length;
        unit.travelZ=(delta.x*Math.sin(yaw)+delta.z*Math.cos(yaw))/length;
      }
      unit.crouch = THREE.MathUtils.damp(unit.crouch, Math.max(Number(unit.phase === 'cover'),1.8*Math.min(1,Math.max(0,unit.downUntil-time)*5)), 11, dt);
      unit.movement = THREE.MathUtils.damp(unit.movement, moving, 13, dt);
      unit.recoil *= Math.exp(-20 * dt);
      unit.flinch = reactionWeight(unit,time);
      const pitch = Math.atan2(1.39 - unit.crouch * .34 - eye.y, Math.max(.35, gap));
      unit.readyWeight=THREE.MathUtils.damp(unit.readyWeight,aiming ? 1 : .55,9,dt);
      unit.posePitch=THREE.MathUtils.damp(unit.posePitch,aiming ? THREE.MathUtils.clamp(pitch,-.31,.42) : .17,13,dt);
      unit.aimPitch = -unit.posePitch;
      unit.reloadProgress = Math.max(0,Math.min(1,1-(unit.reloadEnds-time)*1000/weapons.carbine.reload));
      if(time>=unit.reloadEnds) unit.reloadProgress=0;
      unit.model.pose(unit.gait, unit.movement, unit.crouch,
        unit.posePitch, unit.recoil, unit.flinch, unit.impactSide,
        unit.travelX ?? 0, unit.travelZ ?? 1, 1.28, unit.readyWeight, unit.reloadProgress, unit.hitZone,time);
      updateTargets(unit);
      if (aiming && time >= unit.nextFire && Math.abs(angle) < .43 && fire(unit, time, eye, difficulty)) {
        unit.burst = (unit.burst + 1) % 3;
        unit.nextFire = time + (unit.burst ? .16 : 1.75 / difficulty + random() * .45);
        if (!unit.rounds) {
          unit.reloadEnds=time+weapons.carbine.reload/1000;
          unit.nextFire=Math.max(unit.nextFire,unit.reloadEnds);
          unit.rounds=weapons.carbine.capacity;
        }
        if (!unit.burst && time > unit.evadeUntil) {
          unit.evadeUntil = time + 2.2;
          unit.nextPlan = time;
        }
      }
    }
  }

  function hit(unit, power, zone, time, point) {
    const pos = unit.model.root.position;
    const yaw = unit.model.root.rotation.y;
    unit.impactSide = (point.x - pos.x) * Math.cos(yaw) - (point.z - pos.z) * Math.sin(yaw) >= 0 ? 1 : -1;
    react(unit,zone,power,time,unit.impactSide);
    unit.hp -= power;
    if (unit.hp > 0) {
      unit.evadeUntil = time + 2.75;
      unit.phase = 'dodge';
      unit.nextPlan = time;
      unit.nextFire = Math.max(unit.nextFire, time + .31);
      return false;
    }
    unit.phase = 'dead';
    unit.drop = 0;
    unit.tracer.visible = false;
    unit.model.showFlash(false);
    return true;
  }
  function suppress(shot, hitDistance, time) {
    for (const unit of units) {
      if (unit.phase === 'dead' || time < unit.evadeUntil) continue;
      const along = delta.subVectors(unit.body, shot.origin).dot(shot.direction);
      if (along <= 0 || along > hitDistance + .6 || shot.distanceSqToPoint(unit.body) > 1.15 ** 2) continue;
      unit.evadeUntil = time + 1.8;
      unit.nextPlan = time;
    }
  }

  return { units, reset, spawn, reinforce, tick, hit, suppress, blocksPlayer, walkingRoute, get shotCount() { return shotCount; } };
}
