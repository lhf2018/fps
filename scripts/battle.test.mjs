import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createMatch,
  createActor,
  damageActor,
  decideResult,
  battleDamage,
  respawnActor,
} from '../src/battle-combat.js';
import { weapons } from '../src/weapons.js';
import { advance, assignDuties, resetMovement, patrolGoal } from '../src/battle-movement.js';
import { resetBot, tickBot } from '../src/battle-ai.js';
import { Vector3 } from 'three';
import { chooseSpawnPoint } from '../src/battle-spawn.js';
import { createReplay, validReplay } from '../src/battle-replay.js';
import { saveLastReplay, readLastReplay } from '../src/battle-archive.js';
import { battleRecords, saveBattleRecord, missionRecord } from '../src/local-records.js';

test('range falloff and hit zones apply per pellet', () => {
  for (const pellets of [1, 8]) {
    const w = { damage: 24, pellets };
    assert.equal(battleDamage(w, 2, 'head'), 36);
    assert.equal(battleDamage(w, 2, 'limbs'), 18);
    assert.ok(battleDamage(w, 1) > battleDamage(w, 16) && battleDamage(w, 16) > battleDamage(w, 60));
  }
});

test('buckshot keeps full power through close range and then loses it faster than a rifle', () => {
  const w = weapons.shotgun;
  assert.ok(w.pellets >= 10, 'ten-pellet pattern');
  assert.ok(w.damage >= 30, 'close-range pellet power');
  assert.ok(w.spread <= .052, 'tighter cone than the old 0.066');
  assert.equal(battleDamage(w, 4, 'body'), w.damage);
  assert.equal(battleDamage(w, w.falloffStart, 'body'), w.damage);
  assert.ok(battleDamage(w, 14, 'body') > w.damage * .78, 'still lethal pattern inside 15 m');
  assert.ok(battleDamage(w, 40, 'body') <= w.damage * .3, 'steep long-range drop');
  const close = battleDamage(w, 8, 'body') * w.pellets;
  const far = battleDamage(w, 40, 'body') * w.pellets;
  assert.ok(close >= 300 && far < close * .3);
});

test('AWM cycles the bolt between five magazine rounds and a direct hit defeats full health and armor', () => {
  assert.equal(weapons.l96.capacity, 5);
  assert.ok(weapons.l96.boltCycle > 0 && weapons.l96.boltCycle <= weapons.l96.interval);
  for (const zone of ['body','arm','leg','head']) assert.ok(battleDamage(weapons.l96, 80, zone) >= 150);
});

test('each win condition ends only on its selected goal or time',()=>{
  for(const spec of [
    { type:'tdm', goal:50, limit:480 },
    { type:'tdm', goal:null, limit:300 },
    { type:'tdm', goal:250, limit:null },
    { type:'hardpoint', goal:90, limit:360 },
    { type:'hardpoint', goal:150, limit:null },
  ]){
    const match=createMatch('normal',spec);
    if(match.goal!==null){
      match.scores.blue=match.goal-1;
      match.time=match.limit === null ? 4000 : match.limit-.1;
      assert.equal(decideResult(match),null);
      match.scores.blue++;
      assert.equal(decideResult(match),'blue');
    }else{
      match.scores.red=251;
      match.time=match.limit-.1;
      assert.equal(decideResult(match),null);
      match.time=match.limit;
      assert.equal(decideResult(match),'red');
      match.scores.blue=251;
      assert.equal(decideResult(match),'draw');
    }
  }
});
test('only effective recent damage earns assists, kills score once and respawn restores protection', () => {
  const m = createMatch();
  const [a, b, c, v] = (m.actors = ['blue', 'blue', 'blue', 'red'].map((team, i) =>
    createActor(i, team, String(i)),
  ));
  for (const p of m.actors) respawnActor(p, { x: p.id, z: 0 }, 0, true);
  const events = [],
    emit = (type) => events.push(type);
  assert.equal(damageActor(m, v, a, 10, 'body', emit), false);
  assert.equal(a.protectedUntil, 0);
  m.time = 2;
  assert.equal(damageActor(m, a, b, 10, 'body', emit), false);
  damageActor(m, v, c, 12, 'body', emit);
  m.time = 8;
  damageActor(m, v, b, 25, 'head', emit);
  damageActor(m, v, a, 150, 'body', emit);
  assert.deepEqual(m.scores, { blue: 1, red: 0 });
  assert.equal(a.stats.kills, 1);
  assert.equal(b.stats.assists, 1);
  assert.equal(c.stats.assists, 0);
  assert.equal(v.stats.deaths, 1);
  assert.equal(v.reviveAt, 8.22);
  assert.equal(damageActor(m, v, a, 3, 'body', emit), false);
  respawnActor(v, { x: 12, z: 1 }, v.reviveAt);
  assert.equal(v.stats.respawns, 1);
  assert.equal(v.protectedUntil, 9.72);
  assert.equal(v.hp + v.armor, 150);
  assert.ok(events.includes('death'));
});
test('head and chain bonuses affect personal score, while three kills reveal enemies for six seconds', () => {
  const match = createMatch(), killer = createActor(0, 'blue', 'player');
  const target = createActor(1, 'red', 'opponent');
  const rewards = [];
  const emit = (type, a, b, value) => { if (type === 'kill') rewards.push(value.points); };
  respawnActor(killer, {x: 0, z: 0}, 0, true);
  for (const time of [2, 4, 6, 8, 10, 12, 16]) {
    match.time = time;
    respawnActor(target, {x: 2, z: 0}, time - 2);
    damageActor(match, target, killer, 150, time === 2 ? 'head' : 'body', emit);
  }
  assert.deepEqual(rewards, [150, 125, 150, 175, 200, 200, 100]);
  assert.deepEqual(match.scores, {blue: 7, red: 0});
  assert.equal(killer.stats.score, 1100);
  assert.equal(match.reconUntil.blue, 18);
  respawnActor(killer, {x: 0, z: 0}, 16);
  assert.equal(killer.chain, 0);
});
test('spawn rejects isolated and occupied cells, prefers covered positions outside enemy sight', () => {
  const m = createMatch(),
    enemy = createActor(1, 'red', '红'),
    a = createActor(0, 'blue', '蓝');
  respawnActor(enemy, { x: 0, z: 0 }, 0, true);
  m.actors = [enemy, a];
  const cells = [
    { x: 0, z: 0, reachable: true, cover: 1 },
    { x: 1, z: 5, reachable: true, cover: 0 },
    { x: 8, z: 12, reachable: true, cover: 1 },
    { x: 30, z: 10, reachable: false, cover: 1 },
  ];
  assert.equal(
    chooseSpawnPoint(cells, a, m, (p) => p.x < 7, []),
    cells[2],
  );
});
test('replay ring wraps, preserves clip, rejects incompatible data', () => {
  const m = createMatch(),
    r = createReplay(3);
  m.actors = [createActor(0, 'blue', '玩家')];
  for (let i = 0; i < 6; i++) {
    m.time = i;
    r.capture(m);
  }
  const clip = r.clip(4.5);
  assert.deepEqual(
    clip.frames.map((f) => f.time),
    [3, 4, 5],
  );
  assert.ok(validReplay(clip));
  m.time = 6;
  r.capture(m);
  assert.equal(clip.frames[0].time, 3);
  assert.equal(validReplay({ ...clip, version: 12 }), false);
});
test('killcam clips own the recorded pose and minute archives keep compact position frames', () => {
  const replay = createReplay(180);
  const m = createMatch();
  const a = createActor(0, 'blue', '玩家');
  m.actors = [a];
  for (let n=0; n<180; n++) {
    m.time = n / 30;
    a.gait = n;
    a.aim = .8;
    replay.capture(m);
  }
  const clip = replay.clip(5.2);
  const pose = clip.frames[0].poses;
  assert.equal(pose[0], Math.round(clip.frames[0].time * 30));
  assert.equal(pose[9], .8);
  for (let n=0; n<180; n++) { a.gait=999; replay.capture(m); }
  assert.notEqual(pose[0],999);
  assert.ok(replay.clip(60).frames.every(f => !f.poses));
});

test('time limit handles either winner and draws; point limit ends immediately', () => {
  const m = createMatch();
  assert.equal(decideResult(m), null);
  m.time = 480;
  assert.equal(decideResult(m), 'draw');
  m.scores.red = 1;
  assert.equal(decideResult(m), 'red');
  m.time = 4;
  m.scores.blue = 50;
  assert.equal(decideResult(m), 'blue');
});
test('battle records are capped, tolerate corruption and preserve mission v1', () => {
  const values = new Map([['range60.mission.v1', '{"easy":{"best":4}}']]);
  globalThis.localStorage = { getItem: (k) => values.get(k), setItem: (k, v) => values.set(k, v) };
  for (let i = 0; i < 35; i++)
    saveBattleRecord({ version: 1, mode: 'battle', duration: i, scores: { blue: 50, red: 32 } });
  assert.equal(battleRecords().length, 32);
  assert.equal(battleRecords()[0].duration, 3);
  values.set('range60.battle.v1', 'broken');
  assert.deepEqual(battleRecords(), []);
  assert.deepEqual(missionRecord(), { easy: { best: 4 } });
  assert.equal(
    saveBattleRecord(
      {},
      {
        setItem() {
          throw Error();
        },
      },
    ),
    false,
  );
});

test('recording survives storage round trip and falls back on quota or version errors', () => {
  let saved;
  const storage = {
    setItem: (_, s) => {
      saved = s;
    },
    getItem: () => saved,
  };
  const match = createMatch(),
    r = createReplay();
  const a = createActor(0, 'blue', '玩家');
  match.actors = [a];
  respawnActor(a, { x: 2.345, z: -4.3 }, 0, true);
  r.capture(match);
  assert.ok(saveLastReplay(r.clip(60), storage));
  const copy = readLastReplay(storage);
  assert.ok(validReplay(copy));
  assert.ok(Math.abs(copy.frames[0].actors[0] - a.x) < 0.01);
  saved = JSON.stringify({ ...JSON.parse(saved), version: 2 });
  assert.equal(readLastReplay(storage), null);
  assert.equal(
    saveLastReplay(r.clip(60), {
      setItem() {
        throw Error('quota');
      },
    }),
    false,
  );
});

import {footstepRadius, movementPenalty, newBurst, reloadTime, voicePriority} from '../src/handling.js';

test('burst uses milliseconds, inertia and tactical reload respect weapon type',()=>{
  assert.equal(newBurst(1100,1000),false);
  assert.equal(newBurst(1320,1000),true);
  assert.ok(movementPenalty('lmg',1,0,.1)>movementPenalty('smg',1,0,.1));
  assert.equal(movementPenalty('smg',1,0,.1),0);
  const mag={reload:1600};
  assert.equal(reloadTime('m4a1',mag,0),1600);
  assert.equal(reloadTime('m4a1',mag,1),1344);
  assert.equal(reloadTime('shotgun',mag,1),1600);
  assert.ok(voicePriority('battle-hit',false)>voicePriority('shot-m4a1',false));
  assert.ok(footstepRadius('metal',false,true,0)<footstepRadius('concrete',false,false,0));
});

test('smoke stops a burst before the next planning tick and shared positions stay stale',()=>{
  const match=createMatch(),bot=createActor(1,'blue','B'),enemy=createActor(2,'red','R');
  respawnActor(bot,{x:0,z:5},0,true);respawnActor(enemy,{x:0,z:-6},0,true);
  bot.model={root:{position:new Vector3(),rotation:{}},pose(){},showFlash(){}};
  match.actors=[bot,enemy];match.time=3;
  const world={match,random:()=>.5,visible:()=>true,open:()=>true,coverPoints:[],reaction:1,
    shoot(){assert.fail('shot without vision')},route:()=>[]};
  resetBot(bot,0,world.random);tickBot(bot,world,1/60);
  assert.equal(bot.personallyVisible,true);
  match.smokes=[{x:0,z:0,radius:4,until:Infinity}];
  bot.nextFire=0;match.time+=.01;tickBot(bot,world,1/60);
  const memory={x:1,z:-3};
  match.actors.push({...bot,id:3,memory,personallyVisible:true});
  enemy.x=2;match.time+=.6;tickBot(bot,world,1/60);
  assert.equal(bot.personallyVisible,false);
  assert.deepEqual(bot.memory,memory);
});

test('battle bot searches the last sighting when an opponent disappears behind cover',()=>{
  const match=createMatch(),bot=createActor(1,'blue','蓝'),enemy=createActor(2,'red','红');
  respawnActor(bot,{x:0,z:5},0,true);respawnActor(enemy,{x:0,z:-6},0,true);
  bot.model={root:{position:new Vector3(),rotation:{}},pose(){},showFlash(){}};
  match.actors=[bot,enemy];match.time=3;
  let sight=true,goal;
  const world={match,random:()=>.5,visible:()=>sight,open:()=>true,coverPoints:[],reaction:1,
    shoot(){},route:(from,to)=>{goal={x:to.x,z:to.z};return [];}};
  resetBot(bot,0,world.random);tickBot(bot,world,1/60);
  assert.equal(bot.target,enemy);
  sight=false;enemy.x=12;match.time+=1.3;
  tickBot(bot,world,1/60);
  assert.equal(bot.target,null);assert.equal(bot.phase,'seek');assert.deepEqual(goal,{x:0,z:-6});
  match.time+=4;tickBot(bot,world,1/60);assert.equal(bot.phase,'patrol');
});

test('hardpoint scores exclusive time, pauses in a contest and changes sector on schedule', async () => {
  const {updateHardpoint,sectors} = await import('../src/hardpoint.js');
  const match = createMatch('normal',{type:'hardpoint',goal:90,limit:360});
  const [blue,red] = match.actors = [createActor(0,'blue','B'),createActor(1,'red','R')];
  respawnActor(blue,sectors[0],0,true);
  respawnActor(red,sectors[1],0,true);
  function advance(dt) {
    match.time += dt;
    updateHardpoint(match,dt);
  }
  advance(.6);
  Object.assign(red,sectors[0]);
  advance(2);
  assert.equal(match.hardpoint.control,'contested');
  assert.equal(match.scores.blue,0);
  damageActor(match,red,blue,160,'body',()=>{});
  assert.equal(match.scores.blue,0);
  advance(.4);
  assert.equal(match.scores.blue,1);
  assert.ok(Math.abs(blue.stats.holdSeconds-1)<1e-8);
  respawnActor(red,sectors[1],match.time);
  advance(38);
  assert.equal(match.hardpoint.index,1);
  assert.deepEqual(match.scores,{blue:38,red:1});
  assert.equal(match.hardpoint.control,'red');
});

test('hardpoint captures on an untimed match', async () => {
  const { updateHardpoint, sectors } = await import('../src/hardpoint.js');
  const match = createMatch('normal', { type: 'hardpoint', goal: 90, limit: null });
  const [blue, red] = match.actors = [createActor(0, 'blue', 'B'), createActor(1, 'red', 'R')];
  respawnActor(blue, sectors[0], 0, true);
  respawnActor(red, sectors[1], 0, true);
  const advance = (dt) => { match.time += dt; updateHardpoint(match, dt); };
  advance(.6);
  assert.equal(match.hardpoint.control, 'blue');
  advance(2);
  assert.equal(match.hardpoint.control, 'blue');
  assert.equal(match.scores.blue, 2);
});

test('visible actors beyond 40m still receive attenuated hits and nearer cover wins',async()=>{
 const {Ray,Vector3}=await import('three');
 const {intersectSoldier}=await import('../src/character-calibration.js');
 const {shotRange}=await import('../src/world-scale.js');
 const ray=new Ray(new Vector3(0,1.4,0),new Vector3(0,0,-1));
 const impact={point:new Vector3(),normal:new Vector3()};
 assert.ok(intersectSoldier(ray,shotRange,0,0,-65,0,0,impact));
 assert.ok(impact.distance>40);
 const blue=createActor(0,'blue','rifle'),red=createActor(1,'red','rifle');
 const match=createMatch();match.actors=[blue,red];match.time=10;respawnActor(blue,{x:0,z:0},0);respawnActor(red,{x:0,z:-65},0);red.protectedUntil=0;
 const hp=red.hp,armor=red.armor;
 assert.ok(damageActor(match,red,blue,battleDamage(weapons.carbine,impact.distance,impact.zone),impact.zone,()=>{}));
 assert.ok(red.hp+red.armor<hp+armor);
 assert.equal(intersectSoldier(ray,50,0,0,-65,0,0,impact),false,'wall closer than enemy blocks the shot');
});


function walker(id,x,z) {
  const a={id,x,z,team:'red',alive:true,path:[],blockedFor:0};
  resetMovement(a,()=>.5);
  return a;
}

test('hardpoint allocates two slots, replaces casualties and counts the human player',()=>{
  const actors=Array.from({length:6},(_,i)=>walker(i+1,i+1,-6));
  const match={actors,time:0,hardpoint:{index:0}};
  assignDuties(match);
  assert.deepEqual(actors.map(a=>a.duty),['capture','capture','perimeter','perimeter','patrol','roam']);
  actors[0].alive=false;
  match.time++;
  assignDuties(match);
  assert.equal(actors[2].duty,'capture');
  actors.push(walker(0,0,-6));
  match.time++;
  assignDuties(match);
  assert.equal(actors.filter(a=>a.alive && a.duty==='capture').length,1);
});

test('two bots approaching head-on separate before reaching collision distance and pass',()=>{
  const actors=[walker(1,-3,0),walker(2,3,0)];
  const world={match:{actors,time:0},open:()=>true};
  const goals=[[4,0],[-4,0]];
  let closest=Infinity;
  for(let i=0;i<180;i++){
    world.match.time+=1/60;
    actors.forEach((a,j)=>{
      const {x,z}=a;
      advance(a,world,1/60,goals[j],2);
      a.vx=(a.x-x)*60;
      a.vz=(a.z-z)*60;
    });
    closest=Math.min(closest,Math.hypot(actors[0].x-actors[1].x,actors[0].z-actors[1].z));
  }
  assert.ok(closest>.9);
  assert.ok(actors[0].x>1 && actors[1].x< -1);
});

test('a blocked route re-plans and then chooses a different destination',()=>{
  const a=walker(1,0,0),next=[1,0];
  const world={match:{time:0,actors:[a]},random:()=>.5,open:(_,x,z)=>Math.hypot(x,z)>3};
  for(let i=0;i<121;i++){
    world.match.time+=1/60;
    advance(a,world,1/60,next,2);
    if(i===65) assert.equal(a.rerouted,true);
  }
  assert.ok(a.detour && a.avoid.until>world.match.time);
  assert.ok(Math.hypot(a.detour.goal.x,a.detour.goal.z)>3);
});

test('patrol selection respects other bots reserved destinations',()=>{
  const a=walker(1,0,0),b=walker(6,0,0);
  const world={match:{time:0,actors:[a,b]},open:()=>true,random:()=>.5};
  a.goal=patrolGoal(a,world);
  assert.notDeepEqual(patrolGoal(b,world),a.goal);
});
