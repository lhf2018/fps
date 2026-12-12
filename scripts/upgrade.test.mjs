import test from 'node:test';
import assert from 'node:assert/strict';
import { battleDamage, createMatch } from '../src/battle-combat.js';
import { assignKeybind, keybindDefaults } from '../src/keybinds.js';
import { levelFromXp, levelProgress, recentBattles } from '../src/progression.js';
import { saveBattleRecord } from '../src/local-records.js';
import { weapons } from '../src/weapons.js';
import { createAcoustics } from '../src/acoustics.js';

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

test('sound is low-passed by walls and by distance, and low props do not block', () => {
  const wall = { min: { x: -.12, y: 0, z: -4 }, max: { x: .12, y: 3, z: 4 } };
  const from = { x: -5, y: 1.5, z: 0 }, to = { x: 5, y: 1.5, z: 0 };
  const clear = createAcoustics([])(from, to);
  const blocked = createAcoustics([wall])(from, to);
  assert.equal(clear.walls, 0);
  assert.equal(blocked.walls, 1);
  assert.ok(blocked.cutoff < clear.cutoff * .6);
  assert.ok(blocked.gain < clear.gain);
  assert.ok(blocked.send < clear.send);
  const near = createAcoustics([])({ x: 0, y: 1.5, z: 0 }, { x: 4, y: 1.5, z: 0 });
  const far = createAcoustics([])({ x: 0, y: 1.5, z: 0 }, { x: 42, y: 1.5, z: 0 });
  assert.ok(far.cutoff < near.cutoff);
  assert.equal(clear.gain, 1);
  const pallet = { min: { x: -1, y: 0, z: -.1 }, max: { x: 1, y: .22, z: .1 } };
  assert.equal(createAcoustics([pallet])(from, to).walls, 0);
});

test('recent battle history is read by count instead of treating count as storage', () => {
  const values = new Map();
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const previous = globalThis.localStorage;
  globalThis.localStorage = storage;
  try {
    for (let i = 0; i < 3; i++) {
      saveBattleRecord({
        version: 1, mode: 'battle', at: i, duration: 60 + i,
        scores: { blue: i, red: 0 }, kills: i, deaths: 0,
      });
    }
    const recent = recentBattles(2);
    assert.equal(recent.length, 2);
    assert.equal(recent[0].duration, 62);
    assert.equal(recent[1].duration, 61);
    assert.equal(recentBattles(8).length, 3);
  } finally {
    globalThis.localStorage = previous;
  }
});

test('profile levels advance smoothly and normalize progress', () => {
  assert.equal(levelFromXp(0), 1);
  assert.equal(levelFromXp(90), 2);
  assert.equal(levelFromXp(360), 3);
  const level = levelProgress(120);
  assert.ok(level.progress > 0 && level.progress < 1);
  assert.ok(level.next > level.floor);
});
