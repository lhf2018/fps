import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cheatDamageScales, cheatDefaults, playerDamageScale, readCheatSettings,
} from '../src/cheat-mode.js';
import { createActor, createMatch, damageActor, respawnActor } from '../src/battle-combat.js';

function setting(overrides = {}) {
  const values = new Map(Object.entries({ ...cheatDefaults, ...overrides }));
  return { get: key => (values.has(key) ? values.get(key) : null) };
}

test('cheat master switch disables every effect while keeping the defaults ready', () => {
  const off = readCheatSettings(setting());
  assert.equal(off.enabled, false);
  assert.equal(off.noDeath, false);
  assert.equal(off.infiniteAmmo, false);
  assert.equal(off.infiniteGrenades, false);
  assert.equal(off.damageMultiplier, 1);
  assert.equal(off.speedMultiplier, 1);
  assert.equal(off.perfectAccuracy, false);

  const on = readCheatSettings(setting({ cheat: '1' }));
  assert.equal(on.enabled, true);
  assert.equal(on.noDeath, true);
  assert.equal(on.infiniteAmmo, true);
  assert.equal(on.infiniteGrenades, true);
  assert.equal(on.damageMultiplier, 2);
  assert.equal(on.speedMultiplier, 1);
  assert.equal(on.perfectAccuracy, false);
});

test('each cheat row toggles independently and the damage scale is selectable', () => {
  const custom = readCheatSettings(setting({
    cheat: '1', cheatNoDeath: '0', cheatAmmo: '0', cheatGrenade: '1',
    cheatDamage: '1', cheatDamageScale: '10', cheatSpeed: '1', cheatAccuracy: '1',
  }));
  assert.equal(custom.noDeath, false);
  assert.equal(custom.infiniteAmmo, false);
  assert.equal(custom.infiniteGrenades, true);
  assert.equal(custom.damageMultiplier, 10);
  assert.equal(custom.speedMultiplier, 1.5);
  assert.equal(custom.perfectAccuracy, true);

  for (const scale of cheatDamageScales) {
    assert.equal(readCheatSettings(setting({ cheat: '1', cheatDamageScale: String(scale) })).damageMultiplier, scale);
  }
  assert.equal(readCheatSettings(setting({ cheat: '1', cheatDamageScale: '7' })).damageMultiplier, 2);
  assert.equal(readCheatSettings(setting({ cheat: '1', cheatDamage: '0', cheatDamageScale: '10' })).damageMultiplier, 1);
});

test('damage scaling only applies to the local player actor', () => {
  const cheat = { enabled: true, damageMultiplier: 5 };
  assert.equal(playerDamageScale(cheat, 0), 5);
  assert.equal(playerDamageScale(cheat, 1), 1);
  assert.equal(playerDamageScale(cheat, undefined), 1);
  assert.equal(playerDamageScale({ enabled: false, damageMultiplier: 5 }, 0), 1);
});

test('no-death damage floors the victim at one health and never fires a kill', () => {
  const match = createMatch();
  const [attacker, victim] = match.actors = [
    createActor(0, 'blue', '玩家'),
    createActor(1, 'red', '敌兵'),
  ];
  respawnActor(attacker, { x: 0, z: 0 }, 0, true);
  respawnActor(victim, { x: 1, z: 0 }, 0, true);
  match.time = 2;
  const events = [];
  const emit = type => events.push(type);
  assert.equal(damageActor(match, victim, attacker, 999, 'body', emit, 'carbine', { noDeath: true }), true);
  assert.equal(victim.alive, true);
  assert.equal(victim.hp, 1);
  assert.equal(victim.armor, 0);
  assert.equal(match.scores.blue, 0);
  assert.ok(events.includes('damage'));
  assert.ok(!events.includes('death'));

  respawnActor(victim, { x: 1, z: 0 }, 3);
  match.time = 5;
  damageActor(match, victim, attacker, 999, 'body', emit, 'carbine');
  assert.equal(victim.alive, false);
  assert.ok(events.includes('death'));
});
