import { applyQuayLight } from './dock-light.js';
import * as THREE from 'three';
import { letBrowserPaint } from './loading-frame.js';

const { clamp, lerp } = THREE.MathUtils;
const unit = value => clamp(value, 0, 1);

function hash(x, y) {
  const key = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  const mixed = Math.imul(key ^ (key >>> 13), 1274126177);
  return ((mixed ^ (mixed >>> 16)) >>> 0) / 4294967295;
}

function noise(x, y) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const a = THREE.MathUtils.smoothstep(x - i, 0, 1);
  const b = THREE.MathUtils.smoothstep(y - j, 0, 1);
  return lerp(lerp(hash(i, j), hash(i + 1, j), a),
    lerp(hash(i, j + 1), hash(i + 1, j + 1), a), b);
}

export function fbm(x, y) {
  return 0.57 * noise(x, y) + 0.28 * noise(x * 2.03 + 7, y * 2.03)
    + 0.15 * noise(x * 4.1, y * 4.1 + 9);
}

function paintContainer(ctx, width, height, label, number) {
  ctx.fillStyle = '#d2d0bd';
  ctx.font = '900 78px monospace';
  ctx.fillText(label, 83, 173);
  ctx.font = 'bold 39px monospace';
  ctx.fillText(number, 88, 221);
  ctx.font = 'bold 22px monospace';
  ctx.fillText('22G1 / MAX GROSS 30 480 KG', 88, 251);
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#c9c5b1';
  ctx.strokeRect(88, 271, 150, 40);
  ctx.fillText('DRY CARGO', 98, 299);
  ctx.fillStyle = '#4b362d80';
  for (let i = 0; i < 1800; i++) {
    ctx.fillRect(hash(i, 1) * width, hash(i, 2) * height, 1 + hash(i, 3) * 4, 1 + hash(i, 4) * 2);
  }
}

function paintPlaque(ctx, width, height) {
  ctx.strokeStyle = '#4f3b26';
  ctx.lineWidth = 2;
  ctx.strokeRect(6, 6, width - 12, height - 12);
  ctx.strokeRect(10, 10, width - 20, height - 20);
  ctx.fillStyle = '#302019';
  ctx.textAlign = 'center';
  ctx.font = 'bold 25px Georgia';
  ctx.fillText('NORTH QUAY', width / 2, 49);
  ctx.font = 'bold 12px monospace';
  ctx.fillText('BERTH 04  /  KEEP CLEAR', width / 2, 91);
  for (let i = 0; i < 110; i++) {
    const x = hash(i, 21) * width;
    const y = hash(i, 22) * height;
    ctx.strokeStyle = i % 3 ? '#e9d49a70' : '#4b32276a';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 8 + hash(i, 23) * 37, y - 3 + hash(i, 24) * 6);
    ctx.stroke();
  }
}

export async function createDockMaterials(renderer, tier) {
  const hd = tier === 'HIGH' || tier === 'ULTRA';
  const loader = new THREE.TextureLoader();
  async function surface(name, repeatX, repeatY, scan=false) {
    const [map, normalMap, roughnessMap] = await Promise.all(['diff','nor_gl','rough'].map(async kind => {
      const tex = await loader.loadAsync('/materials/' + name + '-' + kind + (scan ? '.webp' : hd ? '-2k.jpg' : '.jpg'));
      tex.colorSpace = kind === 'diff' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
      tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      return tex;
    }));
    return {map, normalMap, roughnessMap};
  }
  const [paving, concrete, sheet, timber, brick, tread, asphalt, castMap, castNormal] = await Promise.all([
    surface('floor',16,14), surface('wall',2,1), surface('metal',2,1),
    surface('timber',1,1,true), surface('masonry',1,1,true),
    surface('rubber',2,1,true), surface('asphalt',1,1,true),
    loader.loadAsync('/materials/cast-concrete.webp'), loader.loadAsync('/materials/cast-concrete-normal.webp'),
  ]);
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  castMap.colorSpace = THREE.SRGBColorSpace;
  for (const tex of [castMap,castNormal]) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = anisotropy;
  }
  const castConcrete = new THREE.MeshStandardMaterial({map:castMap,normalMap:castNormal,roughness:.93});

  async function material(width, height, sample, options = {}) {
    const { repeat = [1, 1], bumpScale = 0.012, metalness = 0, paint } = options;
    const contexts = Array.from({ length: metalness ? 4 : 3 }, () => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      return canvas.getContext('2d');
    });
    const pixels = contexts.map(ctx => ctx.createImageData(width, height));
    let sliceStarted = performance.now();
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const values = sample(x / width, y / height, hash(x, y));
        const offset = (y * width + x) * 4;
        for (let m = 0; m < pixels.length; m++) {
          const { data } = pixels[m];
          const channel = m === 0 ? 0 : m + 2;
          data[offset] = 255 * values[channel];
          data[offset + 1] = 255 * values[m === 0 ? 1 : channel];
          data[offset + 2] = 255 * values[m === 0 ? 2 : channel];
          data[offset + 3] = 255;
        }
      }
      if (performance.now() - sliceStarted >= 10) {
        await letBrowserPaint();
        sliceStarted = performance.now();
      }
    }
    const [map, roughnessMap, bumpMap, metalnessMap = null] = contexts.map((ctx, i) => {
      ctx.putImageData(pixels[i], 0, 0);
      if (i === 0) paint?.(ctx, width, height);
      const texture = new THREE.CanvasTexture(ctx.canvas);
      if (i === 0) texture.colorSpace = THREE.SRGBColorSpace;
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.repeat.set(...repeat);
      texture.anisotropy = anisotropy;
      return texture;
    });
    return new THREE.MeshStandardMaterial({
      map, roughnessMap, bumpMap, bumpScale, metalness, metalnessMap, roughness: 1,
    });
  }

  function container(color, label, number) {
    const scale=hd ? 2 : 1;
    return material(1024*scale, 384*scale, (u, v, grit) => {
      const mottling = fbm(u * 27, v * 14);
      const streak = fbm(u * 112, v * 3);
      const pitting = fbm(u * 172, v * 109);
      const edge = Math.max(0, 1 - (1 - v) * 11) * 0.28 + Math.max(0, 1 - v * 18) * 0.09;
      const scratches = fbm(u*41,v*420);
      const seam = Math.max(0,1-Math.min(u,1-u)*54);
      const rust = unit((mottling*.39+streak*.21+pitting*.29+scratches*.11+edge+seam*.24-.64)*11);
      const tint = 0.76 + mottling * 0.23 + streak * 0.19 + (grit - 0.5) * 0.065;
      return [lerp(color[0] * tint, 0.25 + pitting * 0.27, rust),
        lerp(color[1] * tint, 0.073 + pitting * 0.13, rust),
        lerp(color[2] * tint, 0.027 + pitting * 0.058, rust),
        lerp(0.45 + streak * 0.26, 0.93, rust), 0.26 + 0.37 * pitting + rust * 0.24,
        lerp(0.12, 0.03, rust)];
    }, { metalness: 1, bumpScale: 0.006, paint: ctx => {
      ctx.scale(scale,scale);
      paintContainer(ctx,1024,384,label,number);
    } });
  }

  const floor = new THREE.MeshStandardMaterial({...paving, color:0xbdbbb5, roughness:.93, envMapIntensity:.77});
  floor.normalScale.set(.9,.9);
  const wall = new THREE.MeshStandardMaterial({...concrete, color:0xa1acaf, roughness:.88});
  const galvanized = new THREE.MeshStandardMaterial({...sheet, roughness:.91, metalness:.53});
  galvanized.normalScale.set(.66,.66);

  const rubber = new THREE.MeshStandardMaterial({...tread,roughness:.97});
  rubber.normalScale.set(.46,.46);
  const masonry = new THREE.MeshStandardMaterial({...brick,color:0xc7c6b9,roughness:.96});
  const wood = new THREE.MeshStandardMaterial({...timber,color:0xf1d5b0,roughness:.93});
  wood.normalScale.set(.64,.64);
  // Mirror at seams and shift all three maps together per plank.
  for (const map of [wood.map,wood.normalMap,wood.roughnessMap]) {
    map.wrapS=map.wrapT=THREE.MirroredRepeatWrapping;
  }
  wood.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>', `
      #include <uv_vertex>
      #ifdef USE_INSTANCING
        vec3 pivot=instanceMatrix[3].xyz;
        vec2 grainShift=fract(pivot.xz*vec2(.74,2.76)+pivot.y*4.82);
        vec2 span=vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz));
        if(abs(normal.x)>.5)span.x=length(instanceMatrix[2].xyz);
        if(abs(normal.y)>.5)span.y=length(instanceMatrix[2].xyz);
        vMapUv=uv.yx*span.yx/1.42+grainShift;
        vNormalMapUv=vMapUv;
        vRoughnessMapUv=vMapUv;
      #endif
    `);
  };

  const plaque = await material(256, 128, (u, v, grit) => {
    const n = fbm(u * 15, v * 12);
    const scratch = fbm(u * 15, v * 120);
    const tarnish = unit((n - 0.49) * 2.3);
    return [lerp(0.75, 0.31, tarnish) + 0.08 * scratch, lerp(0.55, 0.30, tarnish),
      lerp(0.29, 0.23, tarnish), 0.27 + 0.52 * tarnish + 0.12 * grit,
      0.35 + n * 0.3, 0.82 - 0.30 * tarnish];
  }, { bumpScale: 0.003, metalness: 1, paint: paintPlaque });

  return {
    floor, wall, castConcrete, galvanized, rubber, wood, plaque, masonry, asphalt,
    rustRed: await container([0.58, 0.26, 0.17], 'NORTH QUAY', 'NQDU 480317 6'),
    paintedBlue: await container([0.23, 0.39, 0.47], 'PORT SERVICE', 'NQSU 710284 3'),
  };
}

// Sample the paving grain in metres so adjacent instances age differently.
// Box faces use their physical span for consistent concrete texel density.
export function weatherDock(materials, metals, weather, field) {
  for (const mat of [...metals, materials.galvanized, materials.masonry, materials.wall, materials.castConcrete, materials.rustRed, materials.paintedBlue]) {
    const masonry = mat === materials.masonry || mat === materials.wall || mat === materials.castConcrete;
    const cladding=mat===materials.rustRed || mat===materials.paintedBlue;
    const spanMetres=mat===materials.masonry?'1.5':'2.8';
    mat.customProgramCacheKey = () => 'quay-weather-' + masonry + cladding + spanMetres;
    mat.onBeforeCompile = shader => {
      applyQuayLight(shader,field,'quayPos');
      shader.uniforms.quayGrain = {value: materials.floor.map};
      shader.uniforms.waterLevel=weather.water;
      shader.vertexShader = 'varying vec3 quayPos; varying vec2 edgeUV;\n' + shader.vertexShader.replace('#include <uv_vertex>', `
        #include <uv_vertex>
        mat4 basis = modelMatrix;
        #ifdef USE_INSTANCING
          basis = basis * instanceMatrix;
        #endif
        edgeUV=uv;
        quayPos = (basis * vec4(position,1.)).xyz;
        ${masonry ? `
          vec3 span = vec3(length(basis[0].xyz),length(basis[1].xyz),length(basis[2].xyz));
          vec2 size = vec2(abs(normal.x)>.5 ? span.z : span.x, abs(normal.y)>.5 ? span.z : span.y);
          vMapUv = uv * size / ${spanMetres} + basis[3].xz * .17;
          vNormalMapUv = vMapUv;
          #ifdef USE_ROUGHNESSMAP
            vRoughnessMapUv = vMapUv;
          #endif
        ` : ''}
      `);
      shader.fragmentShader = `
        varying vec3 quayPos;
        varying vec2 edgeUV;
        uniform sampler2D quayGrain;
        uniform vec2 waterLevel;
      ` + shader.fragmentShader.replace('#include <map_fragment>', `
        #include <map_fragment>
        vec2 grainUV = quayPos.xz + vec2(.61,-.78)*quayPos.y;
        float fleck = texture2D(quayGrain,grainUV*.73).g;
        float runoff = texture2D(quayGrain,vec2(quayPos.x+quayPos.z,quayPos.y*.095)*.48).r;
        float rainFilm = mix(waterLevel.x,waterLevel.y,.35)*(1.-indoor);
        float foot = 1.-smoothstep(.02,.18+runoff*.9,quayPos.y);
        float patina=texture2D(quayGrain,grainUV*.041).r;
        diffuseColor.rgb*=.89+.39*patina;
        float soil = clamp(.52 - fleck - runoff*.65,0.,.45);
        diffuseColor.rgb *= (1.09-soil*.77)*(1.-.42*foot-.12*rainFilm);
        vec2 rim=min(edgeUV,1.-edgeUV);
        float chips=(1.-smoothstep(.0,.024,min(rim.x,rim.y)))*smoothstep(.14,.36,fleck);
        float drip=smoothstep(.26,.48,soil)*(.3+.7*foot);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.126,.049,.016),drip*.39);
        diffuseColor.rgb+=chips*.066;
        ${cladding ? `
          float weld=abs(fract(edgeUV.x*3.+.5)-.5);
          float bead=(1.-smoothstep(.001,.004+fwidth(weld),weld))*(.45+fleck);
          float loss=smoothstep(.39,.61,soil+.28*foot+.46*chips+.14*bead+.11*patina);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.16,.051,.012)*(.56+fleck),loss);
          diffuseColor.rgb+=.034*bead;
          soil+=.35*loss;
        ` : ''}
        diffuseColor.rgb+=vec3(.047,.041,.033)*foot*smoothstep(.24,.41,runoff);
      `).replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + soil*.38 - chips*.12 - .08 - rainFilm*.19, .19, 1.);
      `);
    };
  }
}
