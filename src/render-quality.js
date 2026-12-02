import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const profiles = {
  ULTRA: {scale:1.5, samples:0, ao:1, shadow:2048, mirror:960, mirrorHz:30, bloom:.20},
  MEDIUM: {scale:.85, samples:0, ao:.5, shadow:1024, mirror:448, mirrorHz:12, bloom:.11},
  HIGH: {scale:1, samples:0, ao:.72, shadow:2048, mirror:640, mirrorHz:20, bloom:.17},
  PERFORMANCE: {scale:.68, samples:0, ao:0, shadow:512, mirror:320, mirrorHz:15, bloom:0}
};
export function selectQuality(renderer, options) {
  const gl = renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '';
  const pixels = innerWidth * innerHeight * Math.min(devicePixelRatio,1.5) ** 2;
  const weak = /swiftshader|llvmpipe|intel.*(uhd|hd graphics)|mali|adreno/i.test(gpu);
  const automatic = weak || pixels > 4200000 ? 'PERFORMANCE' : /RTX|Radeon RX|Apple M/i.test(gpu) && pixels < 3000000 ? 'ULTRA' : 'HIGH';
  const requested = options.get('quality')?.toUpperCase();
  const name = Object.hasOwn(profiles,requested) ? requested : automatic;
  const profile = profiles[name];
  return {
    name, ...profile, gpu, exposure:1, radius:.24,
    lighting: options.get('lighting') !== '0',
    antialias: options.get('aa') !== '0',
    reflection: options.get('reflection') !== '0',
    atmosphere: options.get('volume') === '1',
    bloom: options.get('bloom') ? (options.get('bloom') === '1' ? .20 : 0) : profile.bloom,
    ao: options.get('ssao') ? (options.get('ssao') === '1' ? .55 : 0) : profile.ao,
  };
}

const bloomLayer = 2;

class DockContactPass extends SSAOPass {
  constructor(scene, camera, scale) {
    super(scene, camera, 1, 1, 16);
    this.scale = scale;
    this.kernelRadius = .38;
    // Three's SSAO shader measures its depth thresholds in camera depth range.
    this.minDistance = .012 / (camera.far - camera.near);
    this.maxDistance = .38 / (camera.far - camera.near);
    this.ssaoMaterial.uniforms.cameraProjectionMatrix.value = camera.projectionMatrix;
    this.ssaoMaterial.uniforms.cameraInverseProjectionMatrix.value = camera.projectionMatrixInverse;

    // Multiply only where the opaque dock surface passes the beauty pass depth test.
    // An intervening arm or actor keeps its own color, even over a dark corner.
    this.copyMaterial.depthTest = true;
    this.copyMaterial.uniforms.dockDepth = { value: this.normalRenderTarget.depthTexture };
    this.copyMaterial.fragmentShader = `
      uniform sampler2D dockDepth, tDiffuse;
      varying vec2 vUv;
      void main() {
        float depth = texture2D(dockDepth, vUv).r;
        if (depth == 1.0) discard;
        gl_FragDepth = depth;
        float contact = texture2D(tDiffuse, vUv).r;
        gl_FragColor = vec4(vec3(mix(1.0, contact, 0.45)), 1.0);
      }`;
  }

  setSize(width, height) {
    super.setSize(Math.max(1, Math.round(width * this.scale)), Math.max(1, Math.round(height * this.scale)));
    // Match the main depth buffer pixel for pixel at every dynamic resolution.
    this.normalRenderTarget.setSize(Math.floor(width), Math.floor(height));
  }

  render(renderer, writeBuffer, readBuffer) {
    const layers = this.camera.layers.mask;
    this.camera.layers.set(0);
    try {
      super.render(renderer, writeBuffer, readBuffer);
    } finally {
      this.camera.layers.mask = layers;
    }
  }

  dispose() {
    this.ssaoMaterial.dispose();
    this.noiseTexture.dispose();
    super.dispose();
  }
}

class EmitterBloomPass extends UnrealBloomPass {
  constructor(scene, camera, quality, type) {
    super(new THREE.Vector2(1, 1), quality.bloom, quality.radius, .05);
    this.scene = scene;
    this.camera = camera;
    this.emitters = [];
    this.mask = new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: false });
    this.maskSize = new THREE.Vector2();
    this.mainDepth = { value: null };
    this.clearColorBeforeMask = new THREE.Color();
    const materials = new Map();
    scene.traverse(mesh => {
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
    super.setSize(width, height);
    const w = Math.max(1, Math.round(width * .5)), h = Math.max(1, Math.round(height * .5));
    this.mask.setSize(w, h);
    this.maskSize.set(w, h);
  }

  render(renderer, writeBuffer, readBuffer, deltaTime, maskActive) {
    const previousTarget = renderer.getRenderTarget();
    const previousLayers = this.camera.layers.mask;
    const previousAlpha = renderer.getClearAlpha();
    renderer.getClearColor(this.clearColorBeforeMask);
    this.mainDepth.value = readBuffer.depthTexture;
    try {
      for (const { mesh, source, material } of this.emitters) {
        material.opacity = source.opacity;
        if (source.emissive) material.color.copy(source.emissive).multiplyScalar(source.emissiveIntensity);
        mesh.material = material;
      }
      this.camera.layers.set(bloomLayer);
      renderer.setRenderTarget(this.mask);
      renderer.setClearColor(0, 0);
      renderer.clear();
      renderer.render(this.scene, this.camera);
    } finally {
      for (const { mesh, source } of this.emitters) mesh.material = source;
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

export function createPipeline(renderer, scene, camera, q) {
  const type = renderer.extensions.has('EXT_color_buffer_float') ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type,
    depthTexture: q.bloom ? new THREE.DepthTexture(1, 1) : null,
    samples: Math.min(q.samples, renderer.capabilities.maxSamples),
  });
  const composer = new EffectComposer(renderer,target);
  composer.addPass(new RenderPass(scene,camera));
  const ao = q.ao && new DockContactPass(scene, camera, q.ao);
  if (ao) composer.addPass(ao);
  if (q.bloom) composer.addPass(new EmitterBloomPass(scene, camera, q, type));
  composer.addPass(new OutputPass());
  const fxaa = q.antialias ? new ShaderPass(FXAAShader) : null;
  if (fxaa) composer.addPass(fxaa);
  return {
    resize(w, h, dpr) {
      composer.setPixelRatio(dpr);
      composer.setSize(w, h);
      if (fxaa) fxaa.uniforms.resolution.value.set(1 / composer.renderTarget1.width, 1 / composer.renderTarget1.height);
    },
    render() { composer.render(); },
    dispose(){for(const pass of composer.passes)pass.dispose();composer.dispose()}
  };
}
