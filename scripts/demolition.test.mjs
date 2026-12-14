import test from 'node:test';
import assert from 'node:assert/strict';
import {beginRound,tickRound,sites,spectator,issueOrder,roundGoal} from '../src/demolition.js';
import {createActor,createMatch,killActor} from '../src/battle-combat.js';
import {resolveBattle} from '../src/battle-rules.js';

function setup(round=1) {
  const m=createMatch('normal',resolveBattle('demolition'));
  m.scores.blue=round-1;
  m.actors=Array.from({length:4},(_,id)=>({...createActor(id,id<2?'blue':'red','P'+id),alive:true}));
  beginRound(m,2,()=>0);
  return m;
}
test('plant requires uninterrupted interaction and survives elimination',()=>{
  const m=setup(), d=m.demolition;
  Object.assign(m.actors[0],sites[0]);
  tickRound(m,2,true);
  tickRound(m,.1,false);
  tickRound(m,1,true);
  assert.equal(d.planted,null);
  tickRound(m,2,true);
  assert.equal(d.remaining,40);
  for(const a of m.actors.slice(0,2)) killActor(m,a,m.actors[2],()=>{});
  tickRound(m,39,false);
  assert.equal(d.winner,null);
  tickRound(m,1,false);
  tickRound(m,1,false);
  assert.deepEqual(m.scores,{blue:1,red:0});
});
test('automatic pickup, teammate view and AI defuse',()=>{
  const m=setup(), d=m.demolition;
  m.actors[0].alive=false;
  tickRound(m,.1,false);
  assert.equal(d.carrier,1);
  assert.equal(spectator(m).id,1);
  Object.assign(m.actors[1],sites[1]);
  tickRound(m,3,false);
  assert.equal(d.planted.code,'B');
  Object.assign(m.actors[3],sites[1]);
  tickRound(m,5,false);
  assert.equal(d.winner,'red');
});
test('round four swaps sides and human defender can finish',()=>{
  const m=setup(4), d=m.demolition;
  assert.equal(d.attack,'red');
  Object.assign(m.actors[2],sites[0]);
  tickRound(m,3,false);
  Object.assign(m.actors[0],sites[0]);
  tickRound(m,5,true);
  assert.equal(m.scores.blue,4);
  assert.equal(m.actors[0].stats.defuses,1);
});
test('command targets, attack timeout and team wipe',()=>{
  const m=setup();
  issueOrder(m,3);
  assert.equal(roundGoal(m,m.actors[1]),m.actors[0]);
  tickRound(m,120,false);
  assert.equal(m.demolition.winner,'red');
  beginRound(m,2,()=>0);
  m.actors[2].alive=m.actors[3].alive=false;
  tickRound(m,.1,false);
  assert.equal(m.demolition.winner,'blue');
});
