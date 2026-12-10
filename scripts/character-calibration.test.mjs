import test from 'node:test';
import assert from 'node:assert/strict';
import {Ray, Vector3} from 'three';
import {world} from '../src/world-scale.js';
import {intersectSoldier} from '../src/character-calibration.js';
import {react,reactionWeight} from '../src/hit-reactions.js';
import {createActor, respawnActor} from '../src/battle-combat.js';

test('standing, raised and crouched actors use the same deck-relative zones',()=>{
  const result = {point:new Vector3(),normal:new Vector3()};
  for(const [x,y,zone] of [[0,world.head,'head'],[0,world.chest,'body'],[.27,world.shoulder,'shoulder'],[.335,1.38,'arm'],[.18,.52,'leg']]) {
    for(const feet of [0,.42]) for(const lower of [0,world.rigCrouch]) {
      const ray = new Ray(new Vector3(x,feet+y-lower*Math.min(1,y/world.chest),3),new Vector3(0,0,-1));
      assert.ok(intersectSoldier(ray,4,0,feet,0,0,lower,result));
      assert.equal(result.zone,zone);
      assert.ok(!intersectSoldier(ray,2,0,feet,0,0,lower,result));
      assert.ok(Math.abs(result.point.distanceTo(ray.origin)-result.distance)<1e-9);
    }
  }
});
test('successive reactions suppress fire, lose strength, and clear on respawn',()=>{
  const actor = createActor(1,'red','bot');
  react(actor,'arm',27,4,-1);
  const first = reactionWeight(actor,4);
  assert.equal(actor.hitSide,-1);
  react(actor,'leg',70,4.05,1);
  assert.ok(reactionWeight(actor,4.05)>first);
  assert.ok(actor.nextFire >= actor.downUntil && actor.downUntil > 4.7);
  assert.equal(reactionWeight(actor,6),0);
  respawnActor(actor,{x:0,z:0},6);
  assert.equal(actor.downUntil,0);
  assert.equal(reactionWeight(actor,6),0);
});
