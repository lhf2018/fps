import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Box3, Vector3 } from 'three';
import { createDebrisPhysics } from '../src/debris-physics.js';

const wall = new Box3(new Vector3(1,0,-1),new Vector3(1.04,1,1));
const dt = 1/60;

test('a fast fragment rebounds before crossing a thin wall in one tick', () => {
  const advance = createDebrisPhysics([wall],0);
  const p = new Vector3(0,.5,0), v = new Vector3(140,0,0);
  advance(p,v,.015,dt,.4);
  assert.ok(p.x < .986 && v.x < 0);
});

test('pooled fragments in local space settle on raised cover with friction', () => {
  const obstacles = [];
  const advance = createDebrisPhysics(obstacles,0);
  obstacles.push(new Box3(new Vector3(-2,0,-2),new Vector3(2,1,2)));
  const origin = new Vector3(-.5,2,0), p = new Vector3(), v = new Vector3(.8,0,0);
  let sleeping = false;
  for (let i=0; i<240 && !sleeping; i++) {
    sleeping = advance(p,v,.025,dt,.3,origin);
    assert.ok(p.y + origin.y >= 1.025-1e-6);
  }
  assert.ok(sleeping);
  assert.ok(Math.abs(p.y+origin.y-1.025)<.001);
  assert.equal(v.lengthSq(),0);
});

test('an effect born inside a collider depenetrates and stays finite', () => {
  const advance = createDebrisPhysics([wall],0);
  const p = new Vector3(1.005,.5,0), v = new Vector3(2,.5,0);
  advance(p,v,.01,dt,.3);
  assert.ok(p.x < .99 && p.toArray().every(Number.isFinite));
});
