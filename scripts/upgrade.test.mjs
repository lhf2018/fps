import test from 'node:test';
import assert from 'node:assert/strict';
import { battleDamage, createMatch } from '../src/battle-combat.js';
import { assignKeybind, keybindDefaults } from '../src/keybinds.js';
import { levelFromXp, levelProgress } from '../src/progression.js';
import { weapons } from '../src/weapons.js';

test('hardcore raises body damage and makes headshots lethal', () => {
  const arcade = battleDamage(weapons.carbine, 8, 'body', false);
  const hardcore = battleDamage(weapons.carbine, 8, 'body', true);
  assert.ok(hardcore > arcade * 1.4);
  assert.equal(battleDamage(weapons.carbine, 8, 'head', true), 1000);
});

test('match carries hardcore and countdown into state', () => {
  const match = createMatch('normal', { type: 'tdm', hardcore: true, countdown: 3 });
  assert.equal(match.hardcore, true);
  assert.equal(match.countdown, 3);
});

test('key bindings are unique and reserved keys are rejected', () => {
  const binds = { ...keybindDefaults };
  assert.equal(assignKeybind(binds, 'reload', 'KeyT'), true);
  assert.equal(binds.reload, 'KeyT');
  assert.equal(assignKeybind(binds, 'interact', 'KeyT'), true);
  assert.equal(binds.reload, '');
  assert.equal(assignKeybind(binds, 'reload', 'Escape'), false);
});

test('profile levels advance smoothly and normalize progress', () => {
  assert.equal(levelFromXp(0), 1);
  assert.equal(levelFromXp(90), 2);
  assert.equal(levelFromXp(360), 3);
  const level = levelProgress(120);
  assert.ok(level.progress > 0 && level.progress < 1);
  assert.ok(level.next > level.floor);
});
