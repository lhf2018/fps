import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, createActor, respawnActor, decideResult, killActor } from '../src/battle-combat.js';
import { resolveBattle } from '../src/battle-rules.js';
import { startOperation, tickOperation, chapterTarget } from '../src/operations.js';
import {
  trainingBest,
  dailyTarget,
  saveSession,
  sessions,
  period,
  battleRecords,
  career,
  saveBattleRecord,
  battleStorageKey,
} from '../src/local-records.js';
import { profileSummary, claimContract, contractState } from '../src/progression.js';
import { buy, beginRound } from '../src/demolition.js';
import { updateHardpoint, sectors } from '../src/hardpoint.js';
import {rankName,ratingChange,summarizeLosses,weekly} from '../src/career-review.js';
import {equipped,validMods} from '../src/attachments.js';
import {weapons} from '../src/weapons.js';

const memory = () => {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
};
function match(type) {
  const m = createMatch('easy', resolveBattle(type, '50', '5'));
  startOperation(m);
  for (let id = 0; id < 4; id++) {
    const a = createActor(id, id < 2 ? 'blue' : 'red', 'p' + id);
    m.actors.push(a);
    respawnActor(a, { x: 10, z: 10 }, 0, true);
  }
  return m;
}
test('rating and weekly result apply once with old records present',()=>{
  const store=memory(),event=weekly(new Date(2026,11,19));
  const base={mode:'battle',version:1,duration:90,scores:{blue:50,red:42},outcome:'blue',at:Date.now()};
  assert.ok(saveBattleRecord(base,store));
  const row={...base,matchId:'new',ratingDelta:ratingChange('blue','hard'),weekly:event.stamp};
  assert.ok(saveBattleRecord(row,store));
  assert.equal(saveBattleRecord(row,store),false);
  assert.equal(career(store).rating,23);
  assert.equal(career(store).weekly,event.stamp);
  assert.equal(rankName(500),'大师');
  assert.equal(rankName(0),'青铜');
  assert.equal(ratingChange('draw','normal'),0);
  assert.notEqual(weekly(new Date(2026,11,26)).id,event.id);
});

test('review bounds and distance buckets include map edges and ignore bad data',()=>{
  const data=summarizeLosses([[-27,-49,8],[42,13,10],[42,13,25],null,[50,20,4]]);
  assert.equal(data.count,3);
  assert.equal(data.location,'F6');
  assert.deepEqual(data.distances,[1,1,1]);
  assert.equal(summarizeLosses([]).count,0);
});

test('mods never change bot specs, stack muzzle devices or affect incompatible weapons',()=>{
  const gun=equipped('carbine',weapons.carbine,['magazine','suppressor','brake','grip','optic','optic']);
  assert.equal(gun.capacity,39);
  assert.equal(weapons.carbine.capacity,30);
  assert.equal(gun.report,.55);
  assert.deepEqual(gun.mods,['suppressor','grip','magazine','optic']);
  assert.deepEqual(validMods('rpg',['magazine']),[]);
  assert.equal(equipped('l96',weapons.l96,['optic']),weapons.l96);
});

test('v1 migration preserves permanent stats after 32 and pays only once', () => {
  const store = memory(),
    row = {
      mode: 'battle',
      version: 1,
      duration: 40,
      rule: 'tdm',
      scores: { blue: 33, red: 20 },
      score: 120,
      kills: 3,
      at: Date.now(),
      outcome: 'blue',
    };
  store.setItem(battleStorageKey, JSON.stringify({ version: 1, records: [row] }));
  for (let i = 1; i < 61; i++) assert.ok(saveBattleRecord({ ...row, matchId: String(i) }, store));
  assert.equal(saveBattleRecord({ ...row, matchId: '60' }, store), false);
  assert.equal(battleRecords(store).length, 32);
  assert.equal(career(store).kills, 183);
  assert.equal(profileSummary(store).xp, 610);
  assert.ok(claimContract('kills', store));
  assert.ok(!claimContract('kills', store));
  assert.ok(claimContract('weekly', store));
  assert.equal(profileSummary(store).xp, 1130);
  assert.equal(period(new Date(2026, 11, 20), true), '2026-12-14');
});
test('daily counter ignores old sessions even if launcher was skipped', () => {
  const s = memory();
  saveBattleRecord(
    { version: 1, mode: 'battle', at: 1, duration: 1, scores: { blue: 1, red: 0 }, kills: 20 },
    s,
  );
  assert.equal(contractState(profileSummary(s), s)[0].progress, 0);
});
test('direct gift stays in team, has one cost, respects countdown', () => {
  const m = match('demolition');
  beginRound(m, 2, () => 0);
  m.countdown = 2;
  const p = m.actors[0];
  p.cash = 2000;
  assert.equal(buy(m, p, 0, 3), false);
  assert.equal(buy(m, p, 0, 1), true);
  assert.equal(m.actors[1].owned, 'smg');
  assert.equal(buy(m, p, 0, 1), false);
  assert.equal(p.cash, 1200);
  m.countdown = 0;
  assert.equal(buy(m, p, 1), false);
});
test('three simultaneous zones capture and contest, score wins', () => {
  const m = match('control');
  assert.equal(m.zones.length, sectors.length);
  Object.assign(m.actors[0], sectors[0]);
  Object.assign(m.actors[1], sectors[1]);
  for (let i = 0; i < 12; i++) {
    m.time += 0.5;
    tickOperation(m, 0.5);
  }
  assert.equal(m.scores.blue, 4);
  Object.assign(m.actors[2], sectors[0]);
  m.time += 2;
  tickOperation(m, 2);
  assert.equal(m.scores.blue, 5);
  m.scores.blue = 100;
  assert.equal(decideResult(m), 'blue');
});
test('survival advances on wipes, fifth wave wins, player death loses', () => {
  const m = match('survival');
  const spawn = (a) => {
    a.alive = true;
  };
  for (let i = 1; i <= 5; i++) {
    m.actors[2].alive = m.actors[3].alive = false;
    assert.equal(tickOperation(m, 5, spawn), i === 5 ? 'blue' : null);
    assert.equal(m.scores.blue, i);
  }
  const lost = match('survival');
  lost.actors[0].alive = false;
  assert.equal(tickOperation(lost, 0.1, spawn), 'red');
});
test('chapters require presence in order and can fail on timeout', () => {
  const m = match('chapter');
  for (let i = 0; i < 3; i++) {
    const s = chapterTarget(m);
    Object.assign(m.actors[0], s, { interacting: i === 1 });
    assert.equal(tickOperation(m, 8), i === 2 ? 'blue' : null);
  }
  const late = match('chapter');
  late.time = 361;
  assert.equal(tickOperation(late, 1), 'red');
});
test('contested time limit continues, retake recorded and no null score cap', () => {
  const m = match('hardpoint');
  m.limit = 3;
  m.goal = null;
  Object.assign(m.actors[0], sectors[0]);
  m.time = 2;
  updateHardpoint(m, 2);
  Object.assign(m.actors[2], sectors[0]);
  m.time = 3;
  updateHardpoint(m, 1);
  assert.equal(decideResult(m), null);
  assert.equal(m.actors[2].stats.denied, 1);
  m.actors[0].alive = false;
  m.time = 4;
  updateHardpoint(m, 1);
  assert.equal(m.actors[2].stats.retakes, 1);
  assert.equal(m.scores.blue, 2);
  assert.equal(decideResult(m), 'blue');
});
test('single life streak and four second chain diverge', () => {
  const m = match('tdm'),
    e = [];
  killActor(m, m.actors[2], m.actors[0], (k, a, b, v) => {
    if (k === 'kill') e.push(v);
  });
  m.time = 6;
  killActor(m, m.actors[3], m.actors[0], (k, a, b, v) => {
    if (k === 'kill') e.push(v);
  });
  assert.equal(e[0].first, true);
  assert.equal(e[1].first, false);
  assert.equal(e[1].chain, 1);
  assert.equal(e[1].streak, 2);
});

test('chapter download requires sustained interaction and lost cargo gives no repeat credit', () => {
  const m = match('chapter'),
    p = m.actors[0];
  Object.assign(p, chapterTarget(m));
  tickOperation(m, 5);
  Object.assign(p, chapterTarget(m));
  tickOperation(m, 5);
  assert.equal(m.chapter.index, 1);
  p.interacting = true;
  tickOperation(m, 2);
  p.interacting = false;
  tickOperation(m, 1);
  assert.equal(m.chapter.seconds, 0);
  p.interacting = true;
  tickOperation(m, 3);
  assert.equal(m.chapter.index, 2);
  p.alive = false;
  tickOperation(m, 0.1);
  assert.equal(m.scores.blue, 1);
  p.alive = true;
  tickOperation(m, 3);
  assert.equal(p.stats.score, 600);
  m.time = m.limit - 1e-10;
  assert.equal(tickOperation(m, 0.1), 'red');
});
test('nameplate rewards follow stored results', async () => {
  const { earnedCards } = await import('../src/progression.js');
  const s = memory();
  assert.deepEqual(
    earnedCards(profileSummary(s))
      .filter((c) => c.unlocked)
      .map((c) => c.id),
    ['base'],
  );
  for (let i = 0; i < 3; i++)
    saveBattleRecord(
      {
        version: 1,
        mode: 'battle',
        rule: 'control',
        outcome: 'blue',
        score: 12000,
        duration: 80,
        scores: { blue: 100, red: 0 },
      },
      s,
    );
  assert.deepEqual(
    earnedCards(profileSummary(s))
      .filter((c) => c.unlocked)
      .map((c) => c.id),
    ['base', 'ace', 'veteran'],
  );
});

test('daily training best survives 64 newer sessions and pays once per day', () => {
  const s = memory();
  const goal = dailyTarget();
  assert.ok(saveSession({ rule: 'livefire', score: goal }, s));
  for (let i = 0; i < 65; i++) saveSession({ rule: 'extraction', score: 2000 }, s);
  assert.equal(sessions(s).length, 64);
  assert.equal(trainingBest(s), goal);
  assert.equal(trainingBest(s, new Date(Date.now() + 86400000)), 0);
  assert.ok(claimContract('drill', s));
  assert.equal(claimContract('drill', s), false);
  assert.equal(profileSummary(s).xp, 60);
});
