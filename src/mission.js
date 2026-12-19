import {createMissionReplay} from './mission-replay.js';
import {battleDamage} from './battle-combat.js';
import {intersectSoldier} from './character-calibration.js';
import {world} from './world-scale.js';
import * as THREE from 'three';
import { directViewLayer } from './dock-reflection.js';
import { dockBounds } from './dock-scene.js';
import {createDockTechnician} from './dock-technician.js';
import { missionRecord, missionStorageKey,period,saveSession } from './local-records.js';
import { createHostiles } from './hostile-soldiers.js';
import { createDroneDesigns, createMissionProps } from './mission-visuals.js';

import {weapons} from './weapons.js';
export {weapons};

const types = {
  drone: { color: 0xfac17e, hp: 110, speed: 2.1, radius: .43, damage: 8, cadence: 2.8 },
  armor: { color: 0xfc8053, hp: 220, speed: 1.35, radius: .54, damage: 13, cadence: 3.8 },
  scout: { color: 0x55eadd, hp: 65, speed: 4, radius: .32, damage: 5, cadence: 2.1 },
};
const difficulties = { easy: .7, normal: 1, hard: 1.4 };
const reinforcementInterval = { easy: 17, normal: 12, hard: 9 };
const deployments = [
  [['drone'], ['drone', 'scout'], ['drone', 'drone'], ['scout', 'drone'], ['armor', 'drone']],
  [['scout', 'scout'], ['armor', 'scout'], ['drone', 'drone', 'scout'], ['armor', 'drone'], ['armor', 'scout']],
  [['scout', 'scout'], ['armor', 'armor'], ['drone', 'scout', 'armor'], ['drone', 'armor'], ['armor', 'scout', 'drone']],
];
const starts = [[-5.8, -15.8], [5.4, -14.9], [1.3, -15.7], [13.2, -12.9], [-13.4, -17.2], [-6.2, -.8]];
const objectiveData = [
  ['读取终端', '西侧控制台', -5.3, -3.0, 'terminal', '数据终端', '#9dd8ec'],
  ['关闭警报', '东侧装卸道', 14, -16, 'alarm', '警报站', '#ed9669'],
  ['收集电池', '西侧后场', -13.2, -28.4, 'battery', '电池箱', '#c5e38c'],
  ['返回撤离区', '出发点', 0, 3.4, 'exit', '撤离区', '#a0d8ad'],
];
const fullHold = 32;
export const missionSeconds = 480;

const interactionRadius = 1.8, exitRadius = 1.5;

export function createMission(scene, obstacles, staticHit, onDamage, onDestroyed, onSoldierFire, refill, random, soldiers, concrete, cheat = null) {
  const root = new THREE.Group();
  root.visible = false;
  scene.add(root);
  const actors = new THREE.Group();
  root.add(actors);
  const hostiles = createHostiles(soldiers, actors, obstacles, staticHit, damage, (point,unit,direction,length)=>{ history.shot(unit,point,direction,length); onSoldierFire(point); }, random);
  const props = createMissionProps(concrete);
  const covers = [[-2.65, -6.2], [2.65, -10.6]].map(([x, z]) => {
    const model = props.cover();
    model.position.set(x, 0, z);
    root.add(model);
    model.updateWorldMatrix(true,true);
    const bounds = new THREE.Box3().setFromObject(model.getObjectByName('concrete-barrier'));
    return { bounds, surface: 'concrete' };
  });
  function point(name, location, x, z, kind, label, color) {
    const group = props.prop(kind, label, color);
    group.position.set(x, kind === 'exit' ? .008 : 0, z);
    root.add(group);
    // Hiding a parent light changes NUM_POINT_LIGHTS and recompiles the entire
    // dock. Keep the same light list and switch only its power on reset.
    const beacon=group.getObjectByProperty('isPointLight',true);
    if(beacon)scene.attach(beacon);
    return { name, location, group, label, color };
  }
  const objectives = objectiveData.map(row => point(...row));
  const technician=createDockTechnician();
  root.add(technician.root);
  const cargo=point('回收物资','西侧医疗站',-6,-9.6,'battery','物资','#ffc96e');
  const generator=point('恢复供电','东侧护甲站',6,-7.8,'terminal','供电','#8ad4ff');
  const side=[cargo,generator,{name:'救援技师',location:'出发点西侧',group:technician.root}];
  let holdSeconds=fullHold,early=false,bonus=0;
  const supplies = [
    { ...point('弹药', '', .25, .8, 'ammo', 'AMMO', '#e5c087'), type: 'ammo' },
    { ...point('医疗', '', -5.1, -8.8, 'health', 'MED +', '#a3e8c2'), type: 'health' },
    { ...point('护甲', '', 5.3, -6.6, 'armor', 'ARMOR', '#91bdf6'), type: 'armor' },
  ];
  const beam = new THREE.BoxGeometry(.021, .021, 1);
  const tracerMaterial = new THREE.MeshBasicMaterial({ color: 0xff8b56 });
  const makeDrone = createDroneDesigns(types);
  const drones = Array.from({ length: 24 }, () => {
    const model = new THREE.Group();
    const designs = Object.fromEntries(Object.keys(types).map(id => [id, makeDrone(id)]));
    for (const design of Object.values(designs)) model.add(design.model);
    const tracer = new THREE.Mesh(beam, tracerMaterial);
    actors.add(model, tracer);
    return { model, designs, design: designs.drone, tracer, phase: 'dead',
      base: new THREE.Vector3(), weak: new THREE.Vector3(), id: 'drone', serial: 0, hp: 0,
      next: 0, tracerUntil: 0, seed: 0, nextSense: 0, sight: false, cruiseHeight: 1.65 };
  });
  const history = createMissionReplay(hostiles.units,drones);
  actors.traverse(object => object.layers.set(directViewLayer));
  const up = new THREE.Vector3(0, 0, 1);
  const direction = new THREE.Vector3(), flat = new THREE.Vector3(), desired = new THREE.Vector3();
  const sight = new THREE.Ray();
  const hitSphere = new THREE.Sphere();
  const testPoint = new THREE.Vector3();
  const contact = { enemy: null, distance: Infinity, weak: false, point: new THREE.Vector3(),
    normal: new THREE.Vector3(), object: { userData: { surface: 'metal' } } };
  let active = false, difficulty = 'normal', deployment = 0, serial = 0, time = 0;
  let wave = 0, objective = 0, extraction = 0, status = 'playing';
  let health = 100, armor = 50, kills = 0, weakHits = 0, streak = 0, bestStreak = 0;
  let nextReinforcement = 0, reinforcements = 0;
  let lastKill = -Infinity, message = '', messageUntil = 0;
  // Kills are queued for the caller so a shotgun blast that drops several
  // targets can be presented as one multi-kill instead of several banners.
  const killQueue = [];

  function setMessage(text, duration = 2.5) {
    message = text;
    messageUntil = time + duration;
  }

  function reset(enabled, level) {
    history.reset();
    technician.reset();side.forEach(s=>s.group.visible=true);
    holdSeconds=fullHold;early=false;bonus=0;
    const west=enabled&&random()<.5;
    objectives[3].group.position.set(west?-4:0,.008,3.4);
    objectives[3].location=west?'西侧入口':'出发点';
    active = enabled;
    difficulty = Object.hasOwn(difficulties, level) ? level : 'normal';
    root.visible = enabled;
    serial = deployment = wave = objective = time = extraction = kills = weakHits = streak = bestStreak = 0;
    health = 100;
    armor = 50;
    lastKill = -Infinity;
    messageUntil = 0;
    killQueue.length = 0;
    status = 'playing';
    nextReinforcement = 4;
    reinforcements = 0;
    hostiles.reset();
    for (const enemy of drones) {
      enemy.phase = 'dead';
      enemy.model.visible = enemy.tracer.visible = false;
    }
    // The terminal briefing always comes first; the two follow-up tasks swap
    // order so the route through the yard changes between deployments.
    const tasks = objectives.slice(1, 3);
    for (let i = tasks.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [tasks[i], tasks[j]] = [tasks[j], tasks[i]];
    }
    objectives.splice(1, 2, ...tasks);
    objectives.forEach(({ group }, i) => { group.visible = i < 3; });
    objectives.find(objective => objective.name === '关闭警报')?.group.userData.setAlarm(enabled);
    objectives.find(objective => objective.name === '读取终端')?.group.userData.setRead?.(false);
    for (const supply of supplies) {
      supply.readyAt = 0;
      supply.group.visible = true;
    }
  }

  function spawn(id, x, y, z) {
    if (id === 'soldier') {
      const result = hostiles.spawn(serial + 1, time, difficulties[difficulty], x, y, z);
      if (result !== null) serial++;
      return result;
    }
    const enemy = drones.find(item => item.phase === 'dead');
    if (!enemy || !Object.hasOwn(types, id)) return null;
    const type = types[id];
    enemy.id = id;
    enemy.serial = ++serial;
    enemy.seed = enemy.serial * 2.39996;
    enemy.phase = 'patrol';
    enemy.hp = Math.round(type.hp * difficulties[difficulty] ** .55);
    const start = starts[(enemy.serial - 1) % starts.length];
    enemy.base.set(Number.isFinite(x) ? x : start[0],
      Number.isFinite(y) ? y : 1.62 + .44 * Math.sin(enemy.seed),
      Number.isFinite(z) ? z : start[1]);
    enemy.model.position.copy(enemy.base);
    enemy.model.scale.setScalar(type.radius / .43);
    enemy.design = enemy.designs[id];
    for (const design of Object.values(enemy.designs)) design.model.visible = design === enemy.design;
    enemy.design.model.rotation.set(0, 0, 0);
    enemy.model.visible = true;
    enemy.model.updateMatrixWorld(true);
    enemy.design.core.getWorldPosition(enemy.weak);
    enemy.sight = false;
    enemy.cruiseHeight = enemy.base.y;
    enemy.next = time + .9;
    enemy.nextSense = time;
    return enemy.serial;
  }

  function damage(amount,source) {
    if(status !== 'playing') return;
    const absorbed = Math.min(armor, Math.ceil(amount * .65));
    armor -= absorbed;
    health = Math.max(0, health - (amount - absorbed));
    // Cheat no-death keeps the local operator alive at one health while still
    // feeding the damage flash and replay. Mission enemies are unaffected.
    if (!health && cheat?.noDeath) health = 1;
    history.damage(source,amount,health);
    onDamage();
    if (!health) status = 'dead';
  }

  function tickEnemy(enemy, dt, player) {
    if (enemy.tracer.visible && time >= enemy.tracerUntil) enemy.tracer.visible = false;
    if (enemy.phase === 'dead') return;
    const type = types[enemy.id];
    const pos = enemy.model.position;
    flat.subVectors(player, pos);
    const distance = flat.length();
    if (time >= enemy.nextSense) {
      sight.origin.copy(pos);
      sight.direction.copy(flat).normalize();
      const wall = staticHit(sight);
      enemy.sight = distance < 20 && (!wall || wall.distance >= distance - .15);
      enemy.nextSense = time + .15;
    }
    if (enemy.phase === 'patrol') {
      desired.copy(enemy.base);
      desired.x += Math.sin(time * .8 + enemy.seed) * 1.35;
      desired.z += Math.cos(time * .65 + enemy.seed) * 1.2;
      if (enemy.sight || time > enemy.next + 3) {
        enemy.phase = 'alert';
        enemy.next = time + .45;
      }
    } else if (enemy.phase === 'alert' || enemy.phase === 'stagger') {
      desired.copy(pos);
      if (time >= enemy.next) enemy.phase = 'seek';
    } else if (enemy.phase === 'seek') {
      desired.copy(player);
      desired.x += Math.sin(time * .9 + enemy.seed) * 2;
      const hoverHeight = 1.62 + .42 * Math.sin(time * 1.5 + enemy.seed);
      if (enemy.sight) enemy.cruiseHeight = Math.max(hoverHeight, enemy.cruiseHeight - .85 * dt);
      desired.y = enemy.cruiseHeight;
      if (enemy.sight && distance < (enemy.id === 'scout' ? 6.5 : 9)) {
        enemy.phase = 'attack';
        enemy.next = time + .65;
      }
    } else {
      desired.copy(pos);
      const strafe = Math.sin(time * 1.8 + enemy.seed);
      desired.x += flat.z * strafe * .6;
      desired.z -= flat.x * strafe * .6;
      desired.y = 1.55 + Math.sin(time * 1.3 + enemy.seed) * .26;
      if (!enemy.sight || distance > 11) enemy.phase = 'seek';
      else if (time >= enemy.next) {
        const prior = flat.multiplyScalar(1 / Math.max(.01, distance));
        enemy.tracer.position.copy(pos).addScaledVector(prior, distance * .5);
        enemy.tracer.quaternion.setFromUnitVectors(up, prior);
        enemy.tracer.scale.z = distance;
        enemy.tracer.visible = true;
        enemy.tracerUntil = time + .09;
        enemy.next = time + type.cadence / difficulties[difficulty];
        history.shot(enemy,pos,prior,distance);
        if (random() < (distance < 5 ? .80 : .48)) damage(Math.round(type.damage * difficulties[difficulty]),enemy);
      }
    }
    direction.subVectors(desired, pos).clampLength(0, type.speed * dt);
    const x = THREE.MathUtils.clamp(pos.x + direction.x, dockBounds.left + .8, dockBounds.right - .8);
    const z = THREE.MathUtils.clamp(pos.z + direction.z, dockBounds.back + .3, dockBounds.front - .3);
    const overlaps = (box, px, pz) => px > box.min.x - .32 && px < box.max.x + .32
      && pz > box.min.z - .32 && pz < box.max.z + .32;
    let clearance = 0;
    for (const box of obstacles) {
      if (overlaps(box, x, z)) clearance = Math.max(clearance, box.max.y + .42);
    }
    if (pos.y >= clearance) {
      pos.x = x;
      pos.z = z;
      pos.y = Math.max(clearance, pos.y + direction.y);
    } else {
      enemy.cruiseHeight = Math.max(enemy.cruiseHeight, clearance + .32);
      pos.y = Math.min(enemy.cruiseHeight, pos.y + 2.4 * dt);
    }
    enemy.model.lookAt(player);
    const frame = enemy.design.model;
    frame.getWorldDirection(testPoint);
    const lateral = testPoint.z * direction.x - testPoint.x * direction.z;
    frame.rotation.z = THREE.MathUtils.damp(frame.rotation.z, -lateral / dt * .12, 7, dt);
    frame.rotation.x = THREE.MathUtils.damp(frame.rotation.x, (direction.dot(testPoint) / dt) * .08, 7, dt);
    for (let i = 0; i < enemy.design.rotors.length; i++) {
      enemy.design.rotors[i].rotation.y = time * (enemy.id === 'scout' ? 68 : 54) * (i % 2 ? 1 : -1);
    }
    enemy.model.updateWorldMatrix(true, false);
    enemy.design.core.getWorldPosition(enemy.weak);
  }

  function tick(dt, player) {
    time += dt;
    history.setTime(time);
    if(technician.root.visible)technician.tick(dt,time,player);
    if (time >= missionSeconds - 1e-8) time = missionSeconds;
    hostiles.tick(dt, time, player, difficulties[difficulty]);
    const waveIndex = Math.min(2, Math.max(objective,Math.floor((time + .001) / 95)));
    if (wave !== waveIndex) {
      wave = waveIndex;
      setMessage('第 ' + (wave + 1) + ' 波');
    }
    if (deployment < 15 && time >= 4 + Math.floor(deployment / 5) * 95 + (deployment % 5) * 18) {
      for (const kind of deployments[Math.floor(deployment / 5)][deployment % 5]) spawn(kind);
      deployment++;
    }
    if (time >= nextReinforcement && status === 'playing') {
      let limit = 2;
      if (difficulty === 'easy' && wave === 0) limit = 1;
      if (difficulty === 'hard' || objective === 3) limit = 3;
      let living = 0;
      for (const unit of hostiles.units) if (unit.phase !== 'dead') living++;
      const added = living < limit && hostiles.reinforce(serial + 1, time, difficulties[difficulty], player) !== null;
      if (added) { serial++; reinforcements++; }
      nextReinforcement = time + (added ? Math.max(6, reinforcementInterval[difficulty] - wave * 2 - Number(objective === 3) * 2) : 1);
    }
    for (const enemy of drones) tickEnemy(enemy, dt, player);
    for (const supply of supplies) supply.group.visible = time >= supply.readyAt;
    if(objective===2&&near(player,objectives[3].group.position,exitRadius)){
      early=true;objective=3;holdSeconds=Math.min(holdSeconds,16);setMessage('提前撤离 · 放弃主线完成奖励');
    }
    if (objective === 3) {
      if (near(player, objectives[3].group.position, exitRadius)) extraction += dt;
      else extraction = Math.max(0, extraction - dt * .5);
      if (extraction >= holdSeconds && status === 'playing') status = 'won';
    }
    if (time === missionSeconds && status === 'playing') status = 'timeout';
    return status;
  }

  function near(player, point, radius = interactionRadius) {
    return (player.x - point.x) ** 2 + (player.z - point.z) ** 2 < radius ** 2;
  }
  function interact(player) {
    if (objective < 3 && near(player, objectives[objective].group.position)) {

      const completed = objectives[objective];
      if (completed.name === '关闭警报') completed.group.userData.setAlarm(false);
      if (completed.name === '读取终端') completed.group.userData.setRead?.(true);
      if (completed.name === '收集电池') completed.group.visible = false;
      objective++;
      objectives[objective].group.visible = true;
      if(objective===1){
        const scout=random()<.5;
        spawn(scout?'scout':'armor');
        setMessage(scout?'临时事件 · 侦察机来袭':'临时事件 · 装甲机接近');
      }else setMessage('下一目标 · '+objectives[objective].name);
      if(objective===2)objectives[3].group.visible=true;
      return;
    }
    for(const item of side){
      if(!item.group.visible||!near(player,item.group.position))continue;
      item.group.visible=false;bonus+=250;
      if(item===generator){holdSeconds=Math.max(8,holdSeconds-8);nextReinforcement+=12}
      if(item===cargo)refill();
      if(item.group===technician.root)health=Math.min(100,health+30);
      setMessage(item.name+' · +250');return;
    }
    for (const supply of supplies) {
      if (!supply.group.visible || !near(player, supply.group.position)) continue;
      if (supply.type === 'ammo') {
        if (!refill()) return setMessage('备弹已满');
      } else if (supply.type === 'health') {
        if (health >= 100) return setMessage('生命已满');
        health = Math.min(100, health + 60);
      } else {
        if (armor >= 75) return setMessage('护甲已满');
        armor = Math.min(75, armor + 55);
      }
      supply.readyAt = time + 35;
      setMessage(supply.name + '补给');
      return;
    }
  }

  function trace(shotRay, limit) {
    contact.enemy = null;
    contact.distance = limit;
    for (const enemy of drones) {
      if (enemy.phase === 'dead') continue;
      for (let part = 0; part < 2; part++) {
        const weak = part === 0;
        const center = weak ? enemy.weak : enemy.model.position;
        hitSphere.center.copy(center);
        hitSphere.radius = types[enemy.id].radius * (weak ? .39 : 1);
        if (!shotRay.intersectSphere(hitSphere, testPoint)) continue;
        const distance = shotRay.origin.distanceTo(testPoint);
        if (distance >= contact.distance) continue;
        contact.distance = distance;
        contact.enemy = enemy;
        contact.weak = weak;
        contact.point.copy(testPoint);
        contact.normal.subVectors(testPoint, center).normalize();
      }
    }
    for (const unit of hostiles.units) {
      if (unit.phase === 'dead') continue;
      const root = unit.model.root, pos = root.position;
      if (intersectSoldier(shotRay,contact.distance,pos.x,pos.y,pos.z,root.rotation.y,unit.crouch*world.rigCrouch,contact)) {
        contact.enemy = unit;
        contact.weak = contact.zone === 'head';
      }
    }
    return contact.distance;
  }

  function shoot(shotRay,limit,weapon) {
    trace(shotRay,limit);
    hostiles.suppress(shotRay, contact.distance, time);
    const enemy = contact.enemy;
    if (!enemy) return null;
    const isSoldier = enemy.id === 'soldier';
    contact.object.userData.surface = isSoldier ? 'soft' : 'metal';
    if (contact.weak) weakHits++;
    const power = (isSoldier ? battleDamage(weapon,contact.distance,contact.zone) : weapon.damage)
      * (cheat?.damageMultiplier ?? 1);
    const killed = isSoldier ? hostiles.hit(enemy, power, contact.zone, time, shotRay.origin) : damageDrone(enemy, power);
    contact.killed = killed;
    history.event('hit',0,enemy.replayId,isSoldier ? contact.zone : contact.weak ? 'weak' : 'body');
    history.event('damage',0,enemy.replayId,power);
    if (killed) {
      history.event('death',enemy.replayId,0);
      if(!isSoldier) history.event('explosion',enemy.replayId,null,enemy.model.position.toArray());
      kills++;
      streak = time - lastKill < 9 ? streak + 1 : 1;
      bestStreak = Math.max(streak, bestStreak);
      lastKill = time;
      killQueue.push({
        head: contact.weak,
        weak: contact.weak,
        grenade: false,
        streak,
        target: isSoldier ? '敌兵' : ({ drone: '无人机', armor: '重装无人机', scout: '侦察无人机' }[enemy.id] ?? '无人机'),
      });
      setMessage((isSoldier ? '击倒敌兵' : contact.weak ? '弱点击破' : '击破') + (streak > 1 ? ' · ' + streak + ' 连杀' : ''));
    } else if (isSoldier) {
      if (contact.weak) setMessage('命中敌兵弱点', .65);
    } else if (enemy.phase !== 'stagger') {
      enemy.phase = 'stagger';
      enemy.next = time + .18;
      if (contact.weak) setMessage('命中弱点', .65);
    }
    return contact;
  }

  function explode(x, y, z, radius = 9.5, damage = 320) {
    const origin = new THREE.Vector3(x, y, z);
    let hits = 0;
    for (const enemy of [...drones, ...hostiles.units]) {
      if (enemy.phase === 'dead') continue;
      const pos = enemy.id === 'soldier' ? enemy.model.root.position : enemy.model.position;
      const distance = origin.distanceTo(new THREE.Vector3(pos.x, pos.y + .8, pos.z));
      if (distance > radius) continue;
      const power = damage * (1 - distance / radius) * .95;
      contact.weak = false;
      const isSoldier = enemy.id === 'soldier';
      const killed = isSoldier
        ? hostiles.hit(enemy, power, 'body', time, origin)
        : damageDrone(enemy, power);
      history.event('hit', 0, enemy.replayId, 'body');
      history.event('damage', 0, enemy.replayId, power);
      if (killed) {
        history.event('death', enemy.replayId, 0);
        if (!isSoldier) history.event('explosion', enemy.replayId, null, enemy.model.position.toArray());
        kills++;
        streak = time - lastKill < 9 ? streak + 1 : 1;
        bestStreak = Math.max(streak, bestStreak);
        lastKill = time;
        killQueue.push({
          head: false,
          weak: false,
          grenade: true,
          streak,
          target: isSoldier ? '敌兵' : ({ drone: '无人机', armor: '重装无人机', scout: '侦察无人机' }[enemy.id] ?? '无人机'),
        });
        setMessage((isSoldier ? '击倒敌兵' : '击破') + (streak > 1 ? ' · ' + streak + ' 连杀' : ''));
      }
      hits++;
    }
    return hits;
  }

  function damageDrone(enemy, power) {
    enemy.hp -= power * (contact.weak ? 2.2 : enemy.id === 'armor' ? .68 : 1);
    if (enemy.hp > 0) return false;
    enemy.phase = 'dead';
    enemy.model.visible = false;
    onDestroyed(enemy.model.position, types[enemy.id].radius / .43);
    return true;
  }

  function snapshot(player) {
    let remaining = 0;
    for (const enemy of drones) if (enemy.phase !== 'dead') remaining++;
    for (const unit of hostiles.units) if (unit.phase !== 'dead') remaining++;
    const current = objectives[objective];
    const distance = Math.round(Math.hypot(current.group.position.x - player.x, current.group.position.z - player.z));
    const nextPoint = current.group.position;
    const isExit = objective === 3;
    const atObjective = near(player,nextPoint,isExit ? exitRadius : interactionRadius);
    const nearSupply = supplies.find(supply => supply.group.visible && near(player, supply.group.position)
      && (supply.type === 'health' ? health < 100 : supply.type === 'armor' ? armor < 75 : true));
    const cooldown=0;
    let hint;
    if (isExit) {
      hint = atObjective ? '守住绿圈，撤离还需 ' + Math.max(0, Math.ceil(holdSeconds-extraction)) + ' 秒'
        : extraction > 0 ? '已离开绿圈，返回圈内继续撤离' : '进入绿圈，守住 '+holdSeconds+' 秒';
    } else if (atObjective) {
      hint = '按 E ' + current.name;
    } else {
      hint = '前往' + current.label + '，靠近后按 E';
    }
    const available=side.filter(s=>s.group.visible);
    const optional=available.find(s=>near(player,s.group.position));
    const supplyHint = optional?'按 E '+optional.name+' +250':nearSupply && (isExit || !atObjective) ? '按 E 补充' + nearSupply.name : '';
    if(!atObjective&&!isExit){
      if(objective===2)hint+=' · 可前往'+objectives[3].location+'绿圈提前撤离';
      else if(available.length)hint+=' · 支线 '+available[0].location+' '+available[0].name;
    }
    return { bonus,early,exit:objectives[3].group.position,side:available.map(s=>({name:s.name,x:s.group.position.x,z:s.group.position.z})),wave: wave + 1, objective, extraction, holdSeconds, atObjective, label: current.label, color: current.color,
      cooldown, supplyHint, task: current.name, location: current.location, distance, nextPoint, hint,
      message: time < messageUntil ? message : '', health, armor, kills, weakHits, bestStreak, reinforcements,
      streak: time - lastKill < 9 ? streak : 0, time, remaining, difficulty, status };
  }

  function record(accuracy) {
    const score = bonus-(early?250:0)+kills * 100 + weakHits * 12 + objective * 250 + bestStreak * 40
      + (status === 'won' ? (early?350:1000) + health * 4 + Math.round(accuracy * 400) : 0);
    const rank = status !== 'won' ? 'C' : early?'B':accuracy >= .55 && health >= 50 ? 'S' : accuracy >= .35 ? 'A' : 'B';
    const saved = missionRecord();
    const prior = saved[difficulty] ?? {};
    const storedNumber = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;
    const best = Math.max(storedNumber(prior.best), score);
    const xp = storedNumber(prior.xp) + Math.floor(score / 25);
    const wins = storedNumber(prior.wins) + Number(status === 'won');
    const day=period(),dayWins=(prior.day===day?prior.dayWins||0:0)+Number(status==='won');
    saveSession({rule:'extraction',score,grade:rank,bonus,early,outcome:status});
    try { localStorage.setItem(missionStorageKey, JSON.stringify({ ...saved, [difficulty]: { best, xp, wins,day,dayWins } })); }
    catch { /* Storage may be unavailable. */ }
    const combat=kills*100+weakHits*12+bestStreak*40;
    const task=objective*250-(early?250:0);
    const points={'战斗':combat,'任务':task,'支线':bonus,'撤离':score-combat-task-bonus};
    return { score, best, xp, rank, wins,points };
  }

  return { covers, history, makeDrone,
    debugDamage(amount,serial){
      damage(amount,[...hostiles.units,...drones].find(u=>u.phase !== 'dead' && u.serial===serial));
    },
    // Deterministic player death for the browser perf probe.
    debugDeath(amount = 999){
      if (status !== 'playing') return false;
      const source = hostiles.units.find(u=>u.phase !== 'dead') ?? drones.find(d=>d.phase !== 'dead');
      damage(amount, source);
      return true;
    },
    sampleReplay(player,pose){history.sample(time,player,health,pose);},
    walkingRoute: hostiles.walkingRoute,
    replayRoster: [
      {id:0,weapon:'carbine',kind:'soldier'},
      ...hostiles.units.map(u=>({id:u.replayId,weapon:'carbine',kind:'soldier'})),
      ...drones.flatMap(d=>Object.keys(types).map(kind=>({id:d.replayId,weapon:'carbine',kind}))),
    ],
    soldierCount: soldiers.length, get hostileShots() { return hostiles.shotCount; },
    reset, spawn, tick, interact, shoot, explode, aimDistance:trace, snapshot, record, damage, blocksPlayer: hostiles.blocksPlayer,
    drainKills: () => killQueue.splice(0),
    get active() { return active; },
    enemies: () => [
      ...drones.filter(enemy => enemy.phase !== 'dead').map(enemy => ({
        id: enemy.id, phase: enemy.phase, hp: enemy.hp, position: enemy.model.position.toArray(), weak: enemy.weak.toArray(),
      })),
      ...hostiles.units.filter(unit => unit.phase !== 'dead').map(unit => ({
        id: unit.id, phase: unit.phase, hp: unit.hp, position: unit.model.root.position.toArray(),
        weak: unit.weak.toArray(), shots: unit.shots, sight: unit.sight,
      })),
    ],
    warmup(enable) {
      root.visible = enable;
      if (enable) {
        let i = 0;
        for (const id of Object.keys(types)) spawn(id, -.9 + i++ * .9, 1.5, -4);
        spawn('soldier', 2.75, 0, -3.8);
        drones[0].tracer.position.set(0, 1.6, -4);
        drones[0].tracer.visible = true;
        for (const { group } of [...objectives, ...supplies]) group.visible = true;
      } else reset(false, 'normal');
    },
  };
}
