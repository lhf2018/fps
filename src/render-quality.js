import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const profiles = {
  // samples drives real MSAA on the composer's HDR target. It replaces the FXAA
  // resolve on every tier that can afford it; PERFORMANCE keeps FXAA only.
  // budget is the most device pixels the internal buffer may cover. Without it a 4K
  // panel asked for ULTRA renders 5760x3240 with 4x MSAA - ~74M samples per frame,
  // which is far past the point where even a desktop GPU holds 60 fps. The scale is
  // reduced until the tier fits its budget; a small panel keeps the full multiplier.
  ULTRA: {scale:1.5, samples:4, budget:6000000, ao:1, shadow:2048, mirror:960, mirrorHz:30, bloom:.20},
  MEDIUM: {scale:.85, samples:2, budget:3000000, ao:.5, shadow:1024, mirror:448, mirrorHz:12, bloom:.11},
  HIGH: {scale:1, samples:2, budget:4600000, ao:.72, shadow:2048, mirror:640, mirrorHz:20, bloom:.17},
  PERFORMANCE: {scale:.68, samples:0, budget:2100000, ao:0, shadow:512, mirror:320, mirrorHz:15, bloom:0}
};
export function selectQuality(renderer, options) {
  const gl = renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '';
  const pixels = innerWidth * innerHeight * Math.min(devicePixelRatio,1.5) ** 2;
  const weak = /swiftshader|llvmpipe|intel.*(uhd|hd graphics)|mali|adreno/i.test(gpu);
  // ULTRA renders at 1.5x internally, so on a 1080p panel it is really 2880x1620 with
  // 4x MSAA. That was the auto pick for every RTX laptop and desktop and is the single
  // most expensive default in the game; keep ULTRA for panels where 1.5x still fits the
  // budget and let 1080p start at HIGH.
  const strong = /RTX|Radeon RX|Apple M/i.test(gpu);
  const automatic = weak ? 'PERFORMANCE'
    : pixels > 4200000 ? (strong ? 'HIGH' : 'PERFORMANCE')
      : strong && pixels < 1900000 ? 'ULTRA' : 'HIGH';
  const requested = options.get('quality')?.toUpperCase();
  // A requested tier is a preference, not permission to overrun the hardware. Software
  // rasterisers (remote desktop, disabled acceleration, a blocklisted driver) cannot hold
  // any tier above PERFORMANCE no matter what the URL says.
  const name = weak ? 'PERFORMANCE' : Object.hasOwn(profiles,requested) ? requested : automatic;
  const profile = profiles[name];
  const nominalScale = profile.scale;
  const areaOf = (width, height) => Math.max(1, width * height);
  const capScale = (width, height) =>
    Math.max(.4, Math.min(nominalScale, Math.sqrt(profile.budget / areaOf(width, height))));
  // The adaptive controller may go below the tier's scale, but never below a readable
  // buffer: 0.55 at 1080p (1056x594) and 0.45 at 4K (1728x972). The floor can never
  // exceed the tier's own cap, or PERFORMANCE would start already unable to drop.
  const floorScale = (width, height) =>
    Math.min(capScale(width, height),
      Math.max(.45, Math.min(.55, Math.sqrt(800000 / areaOf(width, height)))));
  const scale = capScale(innerWidth, innerHeight);
  // ?msaa=0|2|4 overrides the tier (and aa=0 still means "no anti-aliasing at all").
  const msaaRequest = options.get('msaa');
  const forcedMsaa = msaaRequest !== null && msaaRequest !== undefined;
  let msaa = options.get('aa') === '0' ? 0
    : forcedMsaa ? Math.min(4, Math.max(0, Number.parseInt(msaaRequest, 10) || 0))
    : profile.samples;
  // MSAA multiplies the bandwidth of a buffer that is already large. At 4K ULTRA the
  // 1.5x target is capped to 6M pixels; four samples of that is still too much for the
  // tier that used to run 4x at 1440p, so the sample count follows the pixel count.
  const nominalSamples=msaa;
  if (!forcedMsaa) {
    const targetPixels = innerWidth * innerHeight * scale * scale;
    if (msaa >= 4 && targetPixels > 5500000) msaa = 2;
    if (msaa >= 2 && targetPixels > 9000000) msaa = 0;
  }
  // grade=0 keeps the pre-grade pipeline bit for bit so both looks can be compared
  // from one build. The exposure lift and the tighter, stronger bloom are part of the
  // graded look: the grade pass adds contrast and a vignette, so the image is opened
  // up slightly first instead of being left muddy.
  const graded = name !== 'PERFORMANCE' && options.get('grade') !== '0';
  // Default is the literal look: ACES, accurate colour, no grain, no vignette, no colour
  // split. ?look=vivid keeps the stylised grade around for A/B only.
  const vivid = graded && options.get('look') === 'vivid';
  const realistic = graded && !vivid;
  // ?tm=agx is an A/B option: AgX holds highlight hue and saturation without the ACES
  // patches in the grade shader, but it is not the default until it has been compared.
  const tonemap = ['neutral', 'aces', 'agx'].includes(options.get('tm')) ? options.get('tm')
    : vivid ? 'neutral' : 'aces';
  // Three's ACES divides by 0.6 internally; AgX does not, so it needs the lift back to
  // land mid grey at roughly the same brightness.
  const exposureScale = tonemap === 'agx' ? 1.3 : 1;
  return {
    name, ...profile, samples: msaa, msaa, gpu, radius:.24,
    samplesForPixels(pixels) {
      if(options.get('aa')==='0') return msaa;
      return pixels>8200000 ? 0 : pixels>5000000 ? Math.min(nominalSamples,2) : nominalSamples;
    },
    // scale is already capped for the current window; nominalScale is what the tier would
    // use on a small panel. capScale()/floorScale() are the runtime bounds the adaptive
    // resolution controller uses after a resize or a fullscreen switch.
    scale, nominalScale, budget: profile.budget, capScale, floorScale, software: weak,
    dynamicResolution: options.get('dynamicResolution') === '1',
    grade: graded,
    look: vivid ? 'vivid' : realistic ? 'realistic' : 'off',
    tonemap,
    // Neutral keeps far more highlight chroma than ACES, so the vivid look opens the
    // exposure further and eases the grade off: contrast and saturation are trimmed
    // because the curve already delivers most of the punch.
    exposure: (graded ? (vivid ? 1.32 : 1.06) : 1) * exposureScale,
    // Realistic keeps the tone curve and the exposure honest and only adds the things a
    // lens actually does: a mild highlight shoulder and a bit of acutance. Grain, vignette,
    // chromatic aberration, split toning and the film toe are all off.
    gradeOptions: vivid ? {
      contrast: 1.18, saturation: 1.02, vibrance: .30, vignette: .20, knee: .84,
      sharpen: .26, shadowTint: new THREE.Vector3(0, .014, .024),
    } : realistic ? {
      contrast: 1.06, saturation: 1.0, vibrance: .06, highlightChroma: .04,
      knee: .80, shoulder: .35, sharpen: .18,
      vignette: 0, grain: 0, aberration: 0, toe: 0,
      shadowTint: new THREE.Vector3(0, 0, 0),
      highlightTint: new THREE.Vector3(0, 0, 0),
    } : null,
    bloomTint: vivid ? [.92, .98, 1.08] : null,
    bloomThreshold: graded ? .8 : .05,
    lighting: options.get('lighting') !== '0',
    antialias: options.get('aa') !== '0',
    reflection: options.get('reflection') !== '0',
    shafts:options.get('shafts') !== '0',
    // Global chunk rewrites from shader-upgrades.js; both are cheap enough for every tier.
    heightFog: options.get('hfog') !== '0',
    specularAA: options.get('saa') !== '0',
    atmosphere: options.get('volume') === '1',
    weather: options.get('weather'),
    storm: options.get('weather') === 'storm',
    bloom: options.get('bloom')
      ? (options.get('bloom') === '1' ? (graded ? .30 : .20) : 0)
      : graded ? profile.bloom * 1.65 : profile.bloom,
    ao: options.get('ssao') ? (options.get('ssao') === '1' ? .55 : 0) : profile.ao,
  };
}

const bloomLayer = 2;

// Contact shadows from the depth buffer only. The SSAO pass this replaces re-rendered the
// whole scene into a normal buffer. Reconstruct view position/normals from beauty
// depth and use four depth taps (one fetch per tap), rather than ten double fetches.
class DockContactPass extends ShaderPass {
  constructor(camera, scale) {
    super(contactShader);
    this.camera = camera;
    this.scale = scale;
    this.uniforms.cameraNear.value = camera.near;
    this.uniforms.cameraFar.value = camera.far;
    // ULTRA keeps the strongest contact, MEDIUM the softest.
    this.uniforms.strength.value = .35 + .35 * scale;
  }

  setSize(width, height) {
    this.uniforms.resolution.value.set(width, height);
  }

  render(renderer, writeBuffer, readBuffer, deltaTime, maskActive) {
    const uniforms = this.uniforms;
    const camera = this.camera;
    uniforms.tDepth.value = readBuffer.depthTexture;
    uniforms.projectionInverse.value.copy(camera.projectionMatrixInverse);
    // World radius to UV: 1 / tan(fovY / 2). The aim zoom raises the fov, so this is
    // recomputed every frame.
    uniforms.projScale.value = 1 / Math.tan(camera.fov * Math.PI / 360);
    return super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
  }
}

const contactShader = {
  name: 'ContactShader',
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    projectionInverse: { value: new THREE.Matrix4() },
    resolution: { value: new THREE.Vector2(1, 1) },
    cameraNear: { value: .06 },
    cameraFar: { value: 400 },
    projScale: { value: 1.3 },
    strength: { value: .55 },
    radius: { value: .34 },
    nearClip: { value: 1.1 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    uniform sampler2D tDiffuse, tDepth;
    uniform mat4 projectionInverse;
    uniform vec2 resolution;
    uniform float cameraNear, cameraFar, projScale;
    uniform float strength, radius, nearClip;
    varying vec2 vUv;

    vec3 viewPosition(vec2 uv, float d) {
      vec4 clip = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
      vec4 v = projectionInverse * clip;
      return v.xyz / v.w;
    }

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      float centerDepth = texture2D(tDepth, vUv).x;
      if (centerDepth >= 1.0) { gl_FragColor = base; return; }

      vec3 P = viewPosition(vUv, centerDepth);
      float depth = -P.z;
      vec3 N = normalize(cross(dFdx(P), dFdy(P)));
      if (N.z < 0.0) N = -N;

      // A millimetre-scale contact pass for the hands, rails and optics.
      // Limit the footprint in pixels and reject the background across silhouettes.
      if (depth < nearClip) {
        float reach = min(.014, 28.0*depth/(projScale*resolution.y));
        float contact = 0.;
        for (int i = 0; i < 12; i++) {
          float t = float(i)+.5;
          float a = t*2.39996323;
          vec2 offset = vec2(cos(a),sin(a)) * (1. + t*.95);
          vec2 sampleUV = vUv + offset/resolution;
          vec3 delta = viewPosition(sampleUV,textureLod(tDepth,sampleUV,0.).x) - P;
          float dist = length(delta);
          float facing = dot(delta,N)/max(dist,.00001);
          contact += max(facing-.09,0.) * (1.-smoothstep(reach*.3,reach*1.8,dist));
        }
        gl_FragColor=vec4(base.rgb*(1.-min(.56,contact*.17*strength)),base.a);
        return;
      }

      float rot = 6.28318531 * fract(sin(dot(vUv, vec2(12.9898, 78.233))) * 43758.5453);
      float spread = radius / depth * projScale * .5;
      float occ = 0.0;
      for (int i = 0; i < 4; i++) {
        float fi = float(i);
        float a = rot + fi * 2.39996323;
        float r = sqrt((fi + .5) / 4.0);
        vec2 uv2 = vUv + vec2(cos(a), sin(a)) * r * spread;
        if (uv2.x < 0.0 || uv2.x > 1.0 || uv2.y < 0.0 || uv2.y > 1.0) continue;
        float sampleDepth = texture2D(tDepth, uv2).x;
        if (sampleDepth >= 1.0) continue;
        vec3 v = viewPosition(uv2, sampleDepth) - P;
        float d2 = dot(v, v);
        occ += max(0.0, dot(v, N) * inversesqrt(d2 + 1e-8) - .08) / (1.0 + d2 / (radius * radius));
      }
      float ao = 1.0 - clamp(occ * strength * .875, 0.0, .88);
      gl_FragColor = vec4(base.rgb * ao, base.a);
    }`,
};

class EmitterBloomPass extends UnrealBloomPass {
  constructor(scene, camera, quality, type) {
    super(new THREE.Vector2(1, 1), quality.bloom, quality.radius, quality.bloomThreshold);
    // A pure white glow over a saturated sky is what makes the horizon read grey; the
    // vivid look tints the bloom slightly cool so the glow sits inside the scene's palette.
    if (quality.bloomTint) for (const tint of this.bloomTintColors) tint.fromArray(quality.bloomTint);
    this.scene = scene;
    this.camera = camera;
    this.emitters = [];
    this.tagLight = node => { if (node.isLight) node.layers.enable(bloomLayer); };
    this.frustum = new THREE.Frustum();
    this.viewProjection = new THREE.Matrix4();
    this.mask = new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: false });
    this.maskSize = new THREE.Vector2();
    this.mainDepth = { value: null };
    this.clearColorBeforeMask = new THREE.Color();
    const materials = new Map();
    scene.traverse(mesh => {
      // three.js only gathers lights that pass the camera's layer test. If the mask pass
      // (camera on the bloom layer) saw no lights, the light hash would flip twice a frame
      // and every lit material in the scene would re-select its program on the next beauty
      // render. Keeping the lights on the bloom layer keeps the light set identical.
      if (mesh.isLight) { mesh.layers.enable(bloomLayer); return; }
      const source = mesh.material;
      if (!source?.userData?.bloom) return;
      let material = materials.get(source);
      if (!material) {
        material = new THREE.MeshBasicMaterial({
          color: source.vertexColors ? 0xffffff : source.emissive.clone().multiplyScalar(source.emissiveIntensity),
          vertexColors: source.vertexColors,
          side: source.side,
          blending: source.blending,
          transparent: source.transparent,
          depthWrite: false,
          depthTest: false,
          forceSinglePass: true,
          fog: false,
        });
        material.onBeforeCompile = shader => {
          shader.uniforms.sceneDepth = this.mainDepth;
          shader.uniforms.maskSize = { value: this.maskSize };
          shader.fragmentShader = 'uniform sampler2D sceneDepth; uniform vec2 maskSize;\n'
            + shader.fragmentShader.replace('#include <clipping_planes_fragment>', `
              #include <clipping_planes_fragment>
              if (gl_FragCoord.z > texture2D(sceneDepth, gl_FragCoord.xy / maskSize).r + 0.00012) discard;
            `);
        };
        materials.set(source, material);
      }
      mesh.layers.enable(bloomLayer);
      this.emitters.push({ mesh, source, material });
    });
    this.maskMaterials = Array.from(materials.values());
    this.highPassUniforms.emitterTexture = { value: this.mask.texture };
    this.materialHighPassFilter.fragmentShader =
      this.materialHighPassFilter.fragmentShader.replaceAll('tDiffuse', 'emitterTexture');
  }

  setSize(width, height) {
    // The glow is blurry by definition, so the whole high pass and mip chain runs at half
    // resolution and gets upscaled by the composite. That is most of the bloom cost back.
    const scale=Math.min(.5,Math.sqrt(1048576/Math.max(1,width*height)));
    const w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale));
    super.setSize(w,h);
    this.mask.setSize(w, h);
    this.maskSize.set(w, h);
  }

  render(renderer, writeBuffer, readBuffer, deltaTime, maskActive) {
    this.camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.viewProjection.multiplyMatrices(this.camera.projectionMatrix,this.camera.matrixWorldInverse));
    if (!this.emitters.some(({mesh,source}) => {
      if(source.opacity<=0 || (source.emissiveIntensity ?? 1)<=0) return false;
      for(let node=mesh;node;node=node.parent) if(!node.visible) return false;
      return !mesh.frustumCulled || this.frustum.intersectsObject(mesh);
    })) return;
    const previousTarget = renderer.getRenderTarget();
    const previousBackground = this.scene.background;
    const previousLayers = this.camera.layers.mask;
    const previousAlpha = renderer.getClearAlpha();
    let priorShadowUpdate;
    renderer.getClearColor(this.clearColorBeforeMask);
    this.mainDepth.value = this.beautyDepth?.() ?? readBuffer.depthTexture;
    try {
      for (const { mesh, source, material } of this.emitters) {
        material.opacity = source.opacity;
        if (source.emissive) material.color.copy(source.emissive).multiplyScalar(source.emissiveIntensity);
        mesh.material = material;
      }
      this.scene.background=null;
      // Lights can be added after construction (muzzle pulses, throwables, site beacons),
      // so re-tag them every mask pass; the traversal is far cheaper than a program re-pick.
      this.scene.traverse(this.tagLight);
      this.camera.layers.set(bloomLayer);
      renderer.setRenderTarget(this.mask);
      renderer.setClearColor(0, 0);
      renderer.clear();
      // The lights now pass the layer test here, so make sure the mask never redraws shadows.
      priorShadowUpdate = renderer.shadowMap.needsUpdate;
      renderer.shadowMap.needsUpdate = false;
      renderer.render(this.scene, this.camera);
    } finally {
      if (priorShadowUpdate !== undefined) renderer.shadowMap.needsUpdate = priorShadowUpdate;
      for (const { mesh, source } of this.emitters) mesh.material = source;
      this.scene.background=previousBackground;
      this.camera.layers.mask = previousLayers;
      renderer.setClearColor(this.clearColorBeforeMask, previousAlpha);
      renderer.setRenderTarget(previousTarget);
    }
    super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
  }

  dispose() {
    super.dispose();
    this.mask.dispose();
    for (const material of this.maskMaterials) material.dispose();
  }
}

const gradeShader = {
  name: 'GradeShader',
  uniforms: {
    tDiffuse: { value: null },
    resolution: { value: new THREE.Vector2(1, 1) },
    time: { value: 0 },
    pivot: { value: .40 },
    contrast: { value: 1.14 },
    knee: { value: .78 },
    shoulder: { value: .50 },
    saturation: { value: 1.10 },
    vibrance: { value: .38 },
    highlightChroma: { value: .15 },
    shadowTint: { value: new THREE.Vector3(-.004, .020, .034) },
    highlightTint: { value: new THREE.Vector3(.070, .018, -.026) },
    toe: { value: .003 },
    vignette: { value: .24 },
    grain: { value: .012 },
    aberration: { value: .0012 },
    sharpen: { value: .20 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  // The input is already tone mapped and sRGB encoded by OutputPass, so this is a
  // display-space grade: it sees the image the player sees, not scene-referred HDR.
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec2 resolution;
    uniform float time;
    uniform float pivot, contrast, knee, shoulder, saturation, vibrance, highlightChroma, toe;
    uniform float vignette, grain, aberration, sharpen;
    uniform vec3 shadowTint, highlightTint;
    varying vec2 vUv;

    const vec3 LUMA = vec3(.2126, .7152, .0722);

    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

    void main() {
      vec2 texel = 1.0 / resolution;
      vec2 center = vUv - .5;
      float rim = length(center) * 1.41421356;

      // Radial chromatic aberration: the centre of the frame stays clean, the rim splits by ~1px.
      vec3 color;
      if (aberration > 0.0) {
        vec2 offset = center * aberration * rim * rim;
        color.r = texture2D(tDiffuse, clamp(vUv + offset, 0.0, 1.0)).r;
        color.g = texture2D(tDiffuse, vUv).g;
        color.b = texture2D(tDiffuse, clamp(vUv - offset, 0.0, 1.0)).b;
      } else {
        color = texture2D(tDiffuse, vUv).rgb;
      }

      // Unsharp mask: give back the contact the bloom and the resolution scale take away.
      if (sharpen > 0.0) {
        vec3 blur = texture2D(tDiffuse, vUv + vec2(texel.x * 1.35, 0.0)).rgb
          + texture2D(tDiffuse, vUv - vec2(texel.x * 1.35, 0.0)).rgb
          + texture2D(tDiffuse, vUv + vec2(0.0, texel.y * 1.35)).rgb
          + texture2D(tDiffuse, vUv - vec2(0.0, texel.y * 1.35)).rgb;
        color += (color - blur * .25) * sharpen;
      }

      // Contrast in log2 space around the pivot. A linear contrast about a display-space
      // pivot drives a night scene's shadows to zero - a 0.05 pixel lands on 0.0016, which is
      // what the first attempt measured as a 9 point jump in clipped blacks. Log space
      // multiplies the shadows instead, so they keep their separation.
      float pivotLog = log2(pivot);
      color = exp2((log2(max(color, 1e-4)) - pivotLog) * contrast + pivotLog);

      // Highlight shoulder. A smoothstep S-curve was tried here first: it brightens
      // everything above the pivot, which blew 1% of the day sky to flat white. Compressing
      // the slope above the knee instead keeps the sky gradient and the lamp edges.
      vec3 over = max(color - knee, 0.0);
      color -= over * shoulder;

      // Saturation, then vibrance: only the muted pixels take the extra push, so skin tones
      // and direct sunlight stay out of the orange.
      float luma = dot(color, LUMA);
      color = mix(vec3(luma), color, saturation);
      float chroma = max(color.r, max(color.g, color.b)) - min(color.r, min(color.g, color.b));
      luma = dot(color, LUMA);
      color = mix(vec3(luma), color, 1.0 + vibrance * (1.0 - chroma));

      // Split toning: cool shadows, warm highlights. The shadow tint fades out below 0.08 so
      // true black stays black and only the shadows that carry detail turn teal - a flat
      // additive lift over the whole toe is what made the first tuning read milky.
      luma = dot(color, LUMA);
      color += shadowTint * (1.0 - smoothstep(0.0, .55, luma)) * smoothstep(0.0, .08, luma);
      color += highlightTint * smoothstep(.45, 1.0, luma);

      // Chroma recovery at the top of the range. ACES and the shoulder both pull the bright
      // end toward white, which is why the measured saturation fell off a cliff above 0.7
      // luminance - the sky and the lamp cores were the greyest part of the frame.
      luma = dot(color, LUMA);
      color = mix(vec3(luma), color, 1.0 + highlightChroma * smoothstep(.55, .98, luma));

      // Dither floor: a hair of lift keeps the log curve from banding in the near-black.
      color += toe * (1.0 - smoothstep(0.0, .18, max(luma, 0.0)));

      // Vignette. smoothstep is only defined for edge0 < edge1, hence the inverted curve.
      color *= mix(1.0, 1.0 - smoothstep(.35, 1.25, length(center) * 1.6), vignette);

      // Grain, weighted to the midtones so pure black and blown highlights stay clean.
      if (grain > 0.0) {
        float noise = hash(vUv * resolution + vec2(time * 37.0, time * 17.0)) - .5;
        float tone = clamp(luma * (1.0 - luma) * 4.0, 0.0, 1.0);
        color += noise * grain * tone;
      }

      gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
    }`
};

// One pass for the whole look: contrast, saturation, vibrancy, split toning, vignette,
// grain, aberration and sharpening. It runs in display space between OutputPass and the
// FXAA resolve, which keeps the cost to a single fullscreen draw.
class GradePass extends ShaderPass {
  constructor(overrides = {}) {
    super(gradeShader);
    for (const [key, value] of Object.entries(overrides)) {
      if (!this.uniforms[key]) continue;
      if (typeof value === 'number') this.uniforms[key].value = value;
      else this.uniforms[key].value.copy(value);
    }
  }

  setSize(width, height) {
    this.uniforms.resolution.value.set(width, height);
  }

  render(renderer, writeBuffer, readBuffer, deltaTime, maskActive) {
    this.uniforms.time.value = performance.now() * .001;
    return super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
  }
}

export function createPipeline(renderer, scene, camera, q) {
  const type = renderer.extensions.has('EXT_color_buffer_float') ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const samples = Math.min(q.msaa ?? q.samples ?? 0, renderer.capabilities.maxSamples);
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type,
    // The contact pass depth-tests against this buffer at full resolution, so it exists even
    // when bloom is off.
    depthTexture: new THREE.DepthTexture(1, 1),
    samples,
  });
  const composer = new EffectComposer(renderer,target);
  // One resolve, no second fullscreen blur: with MSAA enabled FXAA would soften the
  // image the multisample resolve already cleaned up.
  const fxaa = q.antialias ? new ShaderPass(FXAAShader) : null;
  if(fxaa)fxaa.enabled=samples===0;
  const beauty = new RenderPass(scene,camera);
  let beautyDepth;
  const renderBeauty = beauty.render.bind(beauty);
  beauty.render = (renderer,write,read,...args) => {
    beautyDepth=read.depthTexture;
    return renderBeauty(renderer,write,read,...args);
  };
  composer.addPass(beauty);
  const ao = q.ao && new DockContactPass(camera, q.ao);
  if (ao) composer.addPass(ao);
  const bloom = q.bloom ? new EmitterBloomPass(scene, camera, q, type) : null;
  if (bloom) {bloom.beautyDepth=()=>beautyDepth;composer.addPass(bloom);}
  const output=new OutputPass();
  composer.addPass(output);
  const grade = q.grade ? new GradePass(q.gradeOptions ?? {}) : null;
  if (grade) composer.addPass(grade);
  if (fxaa) composer.addPass(fxaa);
  const optional = { bloom, ao, grade, fxaa };
  return {
    validate() {
      const gl=renderer.getContext(),prior=renderer.getRenderTarget();
      try {
        composer.render();
        for(const target of [composer.renderTarget1,composer.renderTarget2]) {
          renderer.setRenderTarget(target);
          if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Incomplete restored framebuffer');
        }
      } finally {renderer.setRenderTarget(prior);}
    },
    resize(w, h, dpr) {
      const pixels=Math.round(w*dpr)*Math.round(h*dpr);
      const nextSamples=Math.min(renderer.capabilities.maxSamples,q.samplesForPixels(pixels));
      q.msaa=nextSamples;
      if(fxaa)fxaa.enabled=nextSamples===0;
      for(const rt of [composer.renderTarget1,composer.renderTarget2]) {
        if(rt.samples!==nextSamples){rt.dispose();rt.samples=nextSamples;}
      }
      composer.setPixelRatio(dpr);
      composer.setSize(w, h);
      if (fxaa) fxaa.uniforms.resolution.value.set(1 / composer.renderTarget1.width, 1 / composer.renderTarget1.height);
    },
    render() {
      if(renderer.getContext().isContextLost() || q.renderBlocked?.())return;
      if(q.renderDegraded?.()){renderer.setRenderTarget(null);renderer.render(scene,camera);}
      else composer.render();
    },
    async prepareHDR() {
      if(!renderer.extensions.has('KHR_parallel_shader_compile'))return;
      const prior=renderer.getRenderTarget();
      try {
        // Link the material batch before the first draw needs any uniforms.
        // Match the beauty pass's color space, tone mapping and light list.
        renderer.setRenderTarget(composer.readBuffer);
        await renderer.compileAsync(scene,camera);
      } finally {renderer.setRenderTarget(prior);}
    },
    // Reuse the main HDR target and tone mapper. The screen pass restores
    // the player's viewport/scissor, including the inset replay rectangle.
    renderReplay(view) {
      if(q.renderDegraded?.())return renderer.render(scene,view);
      const prior=renderer.getRenderTarget(),screen=output.renderToScreen;
      try {
        const target=composer.readBuffer;
        renderer.setRenderTarget(target);
        renderer.render(scene,view);
        output.renderToScreen=true;
        output.render(renderer,null,target);
      } finally {
        output.renderToScreen=screen;
        renderer.setRenderTarget(prior);
      }
    },
    warmFallback() {
      if(q.renderBlocked?.() || q.renderDegraded?.() || renderer.getContext().isContextLost() || !fxaa)return;
      const prior=fxaa.enabled;fxaa.enabled=true;
      try {composer.render();}finally{fxaa.enabled=prior;}
    },
    // The adaptive resolution controller can reach a scale where the remaining cost is
    // the post chain rather than the raster. Each optional pass is skippable by the
    // composer, so the frame rate can be rescued without rebuilding the pipeline.
    setEffect(name, enabled) {
      const pass = optional[name];
      if (!pass) return false;
      pass.enabled = enabled;
      return true;
    },
    get effects() {
      return {
        bloom: !!bloom?.enabled, ao: !!ao?.enabled,
        grade: !!grade?.enabled, fxaa: !!fxaa?.enabled,
      };
    },
    dispose(){for(const pass of composer.passes)pass.dispose();composer.dispose()}
  };
}
