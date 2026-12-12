import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SNIPER_MAGNIFICATIONS,
  nextSniperScope,
  sniperFov,
  sniperLookScale,
  sniperScopeLabel,
} from '../src/sniper-scope.js';

test('AWM optic only steps 2x -> 4x once, then collapses', () => {
  assert.deepEqual(SNIPER_MAGNIFICATIONS, [2, 4]);
  assert.equal(nextSniperScope(0), 2);
  assert.equal(nextSniperScope(2), 4);
  assert.equal(nextSniperScope(4), 0);
  // Unknown or stale levels never unlock a third magnification.
  assert.equal(nextSniperScope(6), 0);
  assert.equal(nextSniperScope(undefined), 2);
});

test('scope labels, FOV and look scale follow the selected optic', () => {
  assert.equal(sniperScopeLabel(0), '');
  assert.equal(sniperScopeLabel(2), '2.0×');
  assert.equal(sniperScopeLabel(4), '4.0×');
  assert.equal(sniperFov(88, 1), 88);
  assert.equal(sniperFov(88, 2), 44);
  assert.equal(sniperFov(88, 4), 22);
  assert.ok(sniperLookScale(4) < sniperLookScale(2));
  assert.ok(sniperLookScale(2) < sniperLookScale(0));
});
