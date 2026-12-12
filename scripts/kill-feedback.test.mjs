import test from 'node:test';
import assert from 'node:assert/strict';
import {killIcons, iconMarkup, chainKind, multiKillName} from '../src/kill-feedback.js';

test('every kill tier has a shared tactical glyph', () => {
  for (const kind of ['kill', 'head', 'multikill', 'double', 'triple', 'quad', 'grenade', 'assist']) {
    assert.equal(typeof killIcons[kind], 'string');
    assert.ok(killIcons[kind].startsWith('<svg'));
    assert.equal(iconMarkup(kind), killIcons[kind]);
  }
  assert.equal(iconMarkup('missing'), killIcons.kill);
});

test('kill chains map to the same three visual tiers', () => {
  assert.equal(chainKind(1), '');
  assert.equal(chainKind(2), 'double');
  assert.equal(chainKind(3), 'triple');
  assert.equal(chainKind(4), 'quad');
  assert.equal(chainKind(9), 'quad');
  assert.equal(multiKillName(2), '双杀');
  assert.equal(multiKillName(4), '四杀');
  assert.equal(multiKillName(99), '超神');
});
