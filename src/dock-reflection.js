import * as THREE from 'three';
import { weaponLightLayer } from './world-scale.js';

const basins = [[-.8,-1.9,3.3,2.65], [-2.8,-3.5,3.05,3.10], [2.25,-8.55,3.65,2.10], [0.7,-12.55,4.20,2.23],
  [4.6,-0.7,2.35,1.40], [-6.5,-8.3,1.65,2.32], [-2.5,2.2,2.10,1.15], [13.0,-17.5,4.1,2.15], [-13.2,-27.3,3.1,2.45],
  [-15.5,-8.4,3.7,1.65], [17.4,2.0,3.75,1.9]];

export function isPuddle(x, z) {
  const noise = 0.07 * Math.sin(x * 7.8 + z * 4.9) + 0.05 * Math.cos(z * 13.5 - x * 6.2)
    + 0.023 * Math.sin(x * 20.3 + z * 19.4);
  return basins.some(([cx, cz, w, h]) => Math.hypot((x-cx)/w, (z-cz)/h) + noise < 0.89);
}

export const directViewLayer = 3;

export function createDockReflection(renderer, scene, ground, quality) {
  const mirror = new THREE.PerspectiveCamera();
  // Same light layers as the player and replay cameras: the only program variant the
  // mirror needs then comes from its clipping plane, not from a different light count.
  mirror.layers.enable(weaponLightLayer);
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: renderer.extensions.has('EXT_color_buffer_float') ? THREE.HalfFloatType : THREE.UnsignedByteType,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
  });
  const projection = new THREE.Matrix4();
  const height = ground.position.y;
  const clip = new THREE.Plane(new THREE.Vector3(0, 1, 0), -height);
  const direction = new THREE.Vector3();
  const lookAt = new THREE.Vector3();
  const time = { value: 0 };
  let lastRender = -Infinity;
  let dirty = true;
  let status = quality.reflection ? 'waiting' : 'off';
  const reflect = { value: 0 };
  const lastPosition = new THREE.Vector3();
  const lastRotation = new THREE.Quaternion();
  const cameraFrustum = new THREE.Frustum();
  const cameraProjection = new THREE.Matrix4();
  const visibilityBounds = basins.map(([x, z, w, h]) => new THREE.Box3(
    new THREE.Vector3(x - w, height - .1, z - h),
    new THREE.Vector3(x + w, height + .1, z + h),
  ));
  let lastFov = 0;
  // Actor rigs are excluded from the mirror pass. A soldier is a hundred separate
  // meshes, so reflecting a full 6v6 line-up doubles the draw calls of the frame the
  // player walks past a puddle. Reflections stay world-only: the puddles are small,
  // the sample is heavily mip-blurred, and a soldier standing in one is barely legible.
  const mirrorHidden = new Set();
  let backoff = 0,burst=0,burstStarted=0,cooldownUntil=0;

  const lightDeck=ground.userData.lightDeck;
  ground.material.onBeforeCompile = shader => {
    lightDeck?.(shader);
    Object.assign(shader.uniforms, {
      dockMirror: { value: target.texture },
      dockProjection: { value: projection },
      dockTime: time,
      dockReflectionWeight: reflect,
    });
    shader.vertexShader = 'varying vec3 dockWorld;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\ndockWorld = (modelMatrix * vec4(position, 1.0)).xyz;',
    );
    shader.fragmentShader = [
      'varying vec3 dockWorld;',
      'uniform sampler2D dockMirror;',
      'uniform mat4 dockProjection;',
      'uniform float dockTime, dockReflectionWeight;',
      'vec2 rainHash(vec2 cell){',
      '  return fract(sin(vec2(dot(cell,vec2(127.1,311.7)),dot(cell,vec2(269.5,183.3))))*43758.5453);',
      '}',
      'vec2 rainRipples(vec2 p){',
      '  vec2 cell=floor(p*3.7), local=fract(p*3.7), ripple=vec2(0.0);',
      '  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){',
      '    vec2 offset=vec2(float(x),float(y));',
      '    vec2 seed=rainHash(cell+offset);',
      '    vec2 delta=local-offset-seed;',
      '    float age=fract(dockTime*(1.1+seed.y*0.85)+seed.x*9.0);',
      '    float distanceToDrop=length(delta);',
      '    float wave=distanceToDrop-age*0.63;',
      '    float ring=sin(wave*41.0)*exp(-abs(wave)*21.0);',
      '    ripple+=delta/max(distanceToDrop,0.001)*ring*(1.0-age)*(1.0-age);',
      '  }',
      '  return ripple;',
      '}',
      'float quayBasin(vec2 p, vec2 center, vec2 size) {',
      '  vec2 d = p - center;',
      '  float edge = length(d / size) + 0.07 * sin(p.x * 7.8 + p.y * 4.9)',
      '    + 0.05 * cos(p.y * 13.5 - p.x * 6.2) + 0.023 * sin(p.x * 20.3 + p.y * 19.4);',
      '  return 1.0 - smoothstep(0.75, 1.03, edge);',
      '}',
    ].join('\n') + '\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <map_fragment>', [
        '#include <map_fragment>',
        'vec2 p = dockWorld.xz;',
        'float wet = 0.0;',
        ...basins.map(([x,z,w,h]) => `wet = max(wet, quayBasin(p, vec2(${x.toFixed(2)}, ${z.toFixed(2)}), vec2(${w.toFixed(2)}, ${h.toFixed(2)})));`),
        'float damp = smoothstep(0.0, 0.80, wet);',
        'float trackX = abs(abs(p.x + .13*p.y + .35*sin(p.y*.19)) - 1.12);',
        'float tread = (1.-smoothstep(.075,.13,trackX))*smoothstep(-.4,.3,sin(p.y*39.+p.x*21.));',
        'float oil = 1.-smoothstep(.3,1.1,length((p-vec2(2.5,-3.6))*vec2(1.3,.68))+.09*sin(8.*p.y));',
        'diffuseColor.rgb *= mix(0.92, 0.46, damp)*(1.-.23*tread)*(1.-.42*oil);',
        'diffuseColor.rgb += oil*.009*(.5+.5*cos(p.x*5.+p.y*2.+vec3(0.,2.,4.)));',
      ].join('\n'))
      .replace('#include <roughnessmap_fragment>', [
        '#include <roughnessmap_fragment>',
        'roughnessFactor = mix(mix(roughnessFactor,.29,oil), .12+.06*(1.-wet), damp);',
      ].join('\n'))
      .replace('#include <normal_fragment_maps>', [
        '#include <normal_fragment_maps>',
        'normal = normalize(mix(normal, nonPerturbedNormal, damp * 0.96));',
      ].join('\n'))
      .replace('#include <opaque_fragment>', [
        'if (wet > 0.0 && dockReflectionWeight > 0.0) {',
        '  vec4 projected = dockProjection * vec4(dockWorld, 1.0);',
        '  vec2 uvMirror = projected.xy / max(projected.w, 0.0001) * 0.5 + 0.5;',
        '  uvMirror += rainRipples(p) * 0.0018;',
        '  vec2 edge = min(uvMirror, 1.0 - uvMirror);',
        '  float valid = step(0.001, projected.w) * smoothstep(0.0, 0.025, min(edge.x, edge.y));',
        '  vec3 reflection = textureLod(dockMirror, clamp(uvMirror, 0.001, 0.999), mix(3.6, 1.65, wet)).rgb;',
        '  float facing = abs(normalize(cameraPosition - dockWorld).y);',
        '  float fresnel = 0.025 + 0.34 * pow(1.0 - facing, 5.0);',
        '  outgoingLight = mix(outgoingLight, reflection, wet * fresnel * valid * dockReflectionWeight);',
        '}',
        '#include <opaque_fragment>',
      ].join('\n'));
  };

  ground.material.needsUpdate=true;

  function resize(width, height) {
    const scale = Math.min(.5, quality.mirror / Math.max(width, height, 1));
    target.setSize(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
    invalidate();
  }

  function invalidate() {
    dirty = true;
    // Coalesce dirty notifications; never bypass the minimum update interval.
  }

  function render(camera, now, force = false, frameMs = 0) {
    time.value = now / 1000;
    if (!quality.reflection || quality.renderBlocked?.() || quality.renderDegraded?.() || renderer.getContext().isContextLost()) return;
    if (!force && frameMs > 0) {
      // The mirror is optional detail and must never be the draw that pushes a frame
      // past vsync. If the frame it lands on is already late, stretch the gap before
      // the next refresh (up to ~2.5x); recover slowly once frames are smooth again.
      if (frameMs > 26) backoff = Math.min(1.5, backoff + .35);
      else if (frameMs < 17.5) backoff = Math.max(0, backoff - .03);
    }
    camera.updateMatrixWorld();
    cameraFrustum.setFromProjectionMatrix(cameraProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    if (!force && !visibilityBounds.some(bounds => cameraFrustum.intersectsBox(bounds))) {
      status = 'hidden';
      reflect.value = 0;
      return;
    }
    const translation = lastPosition.distanceTo(camera.position);
    const rotation = lastRotation.angleTo(camera.quaternion);
    const zoom = Math.abs(lastFov - camera.fov);
    const moved = translation > .12 || rotation > .045 || zoom > .8;
    if (!force && now - lastRender < Math.max(120, 1000 / quality.mirrorHz) * (1 + backoff)) {
      // A cached sample still describes the last camera pose. Attenuate it during quick turns.
      reflect.value = 1 - Math.max(THREE.MathUtils.smoothstep(rotation, .016, .096),
        THREE.MathUtils.smoothstep(translation, .065, .28), THREE.MathUtils.smoothstep(zoom, .35, 4));
      status = reflect.value < .99 ? 'fading' : 'cached';
      return;
    }
    if (!force && !dirty && !moved) {
      reflect.value = 1;
      status = 'cached';
      return;
    }
    if(!force) {
      if(now<cooldownUntil)return;
      if(now-burstStarted>1500){burst=0;burstStarted=now;}
      if(++burst>3){cooldownUntil=now+500;burst=0;return;}
    }
    status = 'updated';
    lastRender = now;
    dirty = false;
    lastPosition.copy(camera.position);
    lastRotation.copy(camera.quaternion);
    lastFov = camera.fov;
    reflect.value = 1;
    camera.getWorldDirection(direction);
    lookAt.copy(camera.position).add(direction);
    lookAt.y = 2 * height - lookAt.y;
    mirror.position.copy(camera.position);
    mirror.position.y = 2 * height - camera.position.y;
    mirror.up.set(0, -1, 0);
    mirror.lookAt(lookAt);
    mirror.projectionMatrix.copy(camera.projectionMatrix);
    mirror.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    mirror.updateMatrixWorld();
    projection.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse);

    const priorTarget = renderer.getRenderTarget();
    const priorClip = renderer.clippingPlanes;
    const priorShadowUpdate = renderer.shadowMap.needsUpdate;
    const groundVisible = ground.visible;
    ground.visible = false;
    renderer.clippingPlanes = [clip];
    renderer.shadowMap.needsUpdate = false;
    renderer.setRenderTarget(target);
    const restore = [];
    for (const root of mirrorHidden) { restore.push(root, root.visible); root.visible = false; }
    try {
      renderer.render(scene, mirror);
    } finally {
      for (let i = 0; i < restore.length; i += 2) restore[i].visible = restore[i + 1];
      renderer.setRenderTarget(priorTarget);
      renderer.clippingPlanes = priorClip;
      renderer.shadowMap.needsUpdate = priorShadowUpdate;
      ground.visible = groundVisible;
    }
  }

  // Create the reflection's program variants (clipped) while the loading bar is up.
  // Otherwise the first time a new prop enters a puddle, the mirror links a program in
  // the middle of a fight - measured at 1.3 s on the reference machine.
  function compile(root = scene) {
    const prior = renderer.clippingPlanes;
    renderer.clippingPlanes = [clip];
    try { return renderer.compileAsync(root, mirror, scene); }
    finally { renderer.clippingPlanes = prior; }
  }

  // Roots that should not be rendered into the puddle mirror (battle actors, corpses).
  function setMirrorHidden(roots) {
    mirrorHidden.clear();
    for (const root of roots) if (root) mirrorHidden.add(root);
  }

  return {
    resize, render, compile, invalidate, setMirrorHidden,
    get status() { return status; },
    get enabled() { return !!quality.reflection; },
    // Turning the mirror off mid-match must clear the ground's reflection weight too,
    // otherwise the puddles keep sampling the last (now frozen) mirror frame.
    set enabled(value) {
      quality.reflection = !!value;
      status = value ? 'waiting' : 'off';
      if (value) invalidate();
      else reflect.value = 0;
    },
    dispose: () => target.dispose(),
  };
}
