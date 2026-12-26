import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installShaderUpgrades, heightFogDefaults } from '../src/shader-upgrades.js';

const fresh = () => ({ ...THREE.ShaderChunk });

test('height fog adds a world-space ray and integrates density along it', () => {
  const chunks = fresh();
  installShaderUpgrades({ heightFog: true, specularAA: false }, chunks);
  assert.match(chunks.fog_vertex, /vFogRay = transpose\( mat3\( viewMatrix \) \) \* mvPosition\.xyz/);
  assert.match(chunks.fog_pars_vertex, /varying vec3 vFogRay/);
  assert.match(chunks.fog_pars_fragment, /varying vec3 vFogRay/);
  assert.match(chunks.fog_fragment, /fogOptical/);
  assert.match(chunks.fog_fragment, /smoothstep\( fogNear, fogFar, vFogDepth \)/, 'linear fog is untouched');
  assert.equal(chunks.lights_physical_fragment, THREE.ShaderChunk.lights_physical_fragment);
});

test('specular AA widens roughness only where a normal or bump map perturbs the normal', () => {
  const chunks = fresh();
  installShaderUpgrades({ heightFog: false, specularAA: true }, chunks);
  assert.match(chunks.normal_fragment_begin, /float saaToksvig = 0\.0;/);
  assert.match(chunks.normal_fragment_maps, /saaToksvig = max/);
  assert.match(chunks.lights_physical_fragment, /#if defined\( USE_NORMALMAP \) \|\| defined\( USE_BUMPMAP \)/);
  assert.equal(chunks.fog_fragment, THREE.ShaderChunk.fog_fragment);
});

test('installing twice or switching off restores the original chunks', () => {
  const chunks = fresh();
  installShaderUpgrades({}, chunks);
  installShaderUpgrades({}, chunks);
  assert.equal(chunks.fog_vertex.match(/vFogRay =/g).length, 1);
  installShaderUpgrades({ heightFog: false, specularAA: false }, chunks);
  for (const key of ['fog_vertex', 'fog_fragment', 'normal_fragment_maps', 'lights_physical_fragment'])
    assert.equal(chunks[key], THREE.ShaderChunk[key], key);
});

test('the analytic height term equals 1 for a level ray at the base height and thins upward', () => {
  // Mirror of the GLSL so the curve is checked numerically, not just textually.
  const { falloff: k, base, floor } = heightFogDefaults;
  const term = (camY, dy) => {
    const x = Math.min(30, Math.max(-12, k * dy));
    const span = Math.abs(x) < 1e-3 ? 1 - .5 * x : (1 - Math.exp(-x)) / x;
    const t = Math.exp(-k * Math.min(60, Math.max(-12, camY - base))) * span;
    return floor + (1 - floor) * Math.min(t, 4);
  };
  assert.ok(Math.abs(term(base, 0) - 1) < 1e-9);
  assert.ok(term(base, 30) < .6, 'a ray to a crane top 30 m up averages well under the deck-level fog');
  assert.ok(term(base, 200) >= floor, 'never below the floor');
  assert.ok(term(base, -1.6) > 1, 'looking down at the deck is slightly hazier');
});
