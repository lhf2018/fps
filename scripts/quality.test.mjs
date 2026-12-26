import test from 'node:test';
import assert from 'node:assert/strict';
import { selectQuality } from '../src/render-quality.js';

// selectQuality reads the window globals, so each case sets them before asking.
function pick({ width, height, dpr = 1, gpu = 'ANGLE (NVIDIA GeForce RTX 3080)', ...params }) {
  globalThis.innerWidth = width;
  globalThis.innerHeight = height;
  globalThis.devicePixelRatio = dpr;
  const renderer = { getContext: () => ({ getExtension: () => ({}), getParameter: () => gpu }) };
  return selectQuality(renderer, { get: key => params[key] });
}

test('a 4K panel cannot ask ULTRA for a 5760x3240 buffer', () => {
  const q = pick({ width: 3840, height: 2160, quality: 'ultra' });
  assert.equal(q.name, 'ULTRA');
  const pixels = 3840 * 2160 * q.scale ** 2;
  assert.ok(pixels <= 6000000 + 1, 'internal buffer ' + pixels);
  assert.ok(q.scale < q.nominalScale, 'scale must be reduced below the tier multiplier');
  assert.ok(q.msaa <= 2, 'MSAA is capped once the buffer is large');
});

test('a 1080p panel keeps the ULTRA multiplier and 4x MSAA', () => {
  const q = pick({ width: 1920, height: 1080, quality: 'ultra' });
  assert.equal(q.name, 'ULTRA');
  assert.equal(q.scale, 1.5);
  assert.equal(q.msaa, 4);
});

test('software rasterisers are forced to PERFORMANCE even when ULTRA is requested', () => {
  const q = pick({ width: 1920, height: 1080, gpu: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))', quality: 'ultra' });
  assert.equal(q.name, 'PERFORMANCE');
  assert.equal(q.software, true);
  assert.equal(q.msaa, 0);
});

test('the adaptive floor never exceeds the tier cap', () => {
  for (const [width, height, quality] of [[3840, 2160, 'performance'], [1920, 1080, 'performance'], [1280, 720, 'ultra']]) {
    const q = pick({ width, height, quality });
    assert.ok(q.floorScale(width, height) <= q.capScale(width, height) + 1e-9, quality + ' ' + width + 'x' + height);
    assert.ok(q.scale <= q.capScale(width, height) + 1e-9);
  }
});

test('aa=0 removes MSAA and an explicit msaa=4 still overrides the cap', () => {
  assert.equal(pick({ width: 3840, height: 2160, quality: 'ultra', aa: '0' }).msaa, 0);
  assert.equal(pick({ width: 3840, height: 2160, quality: 'ultra', msaa: '4' }).msaa, 4);
});

test('a high-DPI 4K desktop keeps its multiplier because the CSS buffer is small', () => {
  const q = pick({ width: 1536, height: 864, dpr: 2.5, quality: 'ultra' });
  assert.equal(q.scale, 1.5);
  assert.ok(q.msaa === 4);
});


test('tier clarity is stable by default; dynamic resolution requires explicit opt-in',()=>{
  Object.assign(globalThis,{innerWidth:1920,innerHeight:1080,devicePixelRatio:1});
  const renderer={getContext:()=>({getExtension:()=>({}),getParameter:()=> 'RTX 3080'})};
  assert.equal(selectQuality(renderer,new URLSearchParams('quality=high')).dynamicResolution,false);
  assert.equal(selectQuality(renderer,new URLSearchParams('quality=high&dynamicResolution=1')).dynamicResolution,true);
});

test('tm=agx selects AgX and lifts exposure to make up for the ACES 1/0.6 gain', () => {
  const aces = pick({ width: 1920, height: 1080, quality: 'high' });
  const agx = pick({ width: 1920, height: 1080, quality: 'high', tm: 'agx' });
  assert.equal(aces.tonemap, 'aces');
  assert.equal(agx.tonemap, 'agx');
  assert.ok(Math.abs(agx.exposure / aces.exposure - 1.3) < 1e-9);
});

test('height fog and specular AA are on by default and switch off from the URL', () => {
  const on = pick({ width: 1920, height: 1080, quality: 'performance' });
  assert.equal(on.heightFog, true);
  assert.equal(on.specularAA, true);
  const off = pick({ width: 1920, height: 1080, hfog: '0', saa: '0' });
  assert.equal(off.heightFog, false);
  assert.equal(off.specularAA, false);
});
