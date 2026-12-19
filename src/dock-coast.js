import { coastalMotion } from './dock-motion.js';
import { buildHorizon } from './dock-horizon.js';
import * as THREE from 'three';

const terrainMaterial = color => new THREE.MeshStandardMaterial({
  color,
  roughness: 0.94,
  metalness: 0.04,
});

function createWater(daylight, panorama, storm, dusk, capture) {
  const geometry = new THREE.PlaneGeometry(520, 620, 180, 208);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, -3.2, -58);

  const material = new THREE.ShaderMaterial({
    defines:capture ? {PORT_PROBE:1} : {},
    uniforms: { portProbe:{value:capture?.texture}, dusk:{value:Number(dusk)}, uTime: { value: 0 }, daylight, skyMap:{value:panorama}, storm:{value:Number(!!storm)} },
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorld;
      float wave(vec2 p) {
        return sin(dot(p, vec2(0.74, 0.68)) * 0.17 + uTime * 0.47) * 0.20
          + sin(dot(p, vec2(-0.91, 0.42)) * 0.31 - uTime * 0.68) * 0.085
          + sin(dot(p, vec2(0.22, -0.97)) * 0.57 + uTime * 0.9) * 0.035;
      }
      void main() {
        vec3 p = position;
        p.y += wave(p.xz);
        vec4 world = modelMatrix * vec4(p, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform float uTime, daylight, storm, dusk;
      #ifdef PORT_PROBE
        uniform samplerCube portProbe;
      #endif
      uniform sampler2D skyMap;
      varying vec3 vWorld;
      float wave(vec2 p) {
        return sin(dot(p, vec2(0.74, 0.68)) * 0.17 + uTime * 0.47) * 0.20
          + sin(dot(p, vec2(-0.91, 0.42)) * 0.31 - uTime * 0.68) * 0.085
          + sin(dot(p, vec2(0.22, -0.97)) * 0.57 + uTime * 0.9) * 0.035;
      }
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        vec2 p = vWorld.xz;
        float hx = wave(p + vec2(0.16, 0.0)) - wave(p - vec2(0.16, 0.0));
        float hz = wave(p + vec2(0.0, 0.16)) - wave(p - vec2(0.0, 0.16));
        float nearDetail = 1.-smoothstep(36.,155.,distance(cameraPosition.xz,p));
        vec2 rippleUV = p*vec2(1.7,4.7)+vec2(.42,-.75)*uTime;
        vec2 ripple = vec2(noise(rippleUV),noise(rippleUV.yx*.74+9.))-.5;
        hx+=ripple.x*.064*nearDetail;
        hz+=ripple.y*.104*nearDetail;
        vec3 normal = normalize(vec3(-hx * 1.8, 1.0, -hz * 1.8));
        vec3 viewDirection = normalize(cameraPosition - vWorld);
        vec3 reflected = reflect(-viewDirection, normal);
        float sky = smoothstep(-0.18, 0.45, reflected.y);
        vec3 color = mix(vec3(0.021, 0.048, 0.061), vec3(0.079, 0.135, 0.17), sky);
        float cloud = noise(p * 0.014 + vec2(uTime * 0.006, -uTime * 0.004));
        color += vec3(0.019, 0.029, 0.035) * cloud;
        float fresnel = pow(1.0 - max(dot(normal, viewDirection), 0.0), 4.4);
        float moon = pow(max(dot(reflected, normalize(vec3(-0.55, 0.75, -0.36))), 0.0), 58.0);
        float shimmer = smoothstep(0.67, 0.97, noise(p * vec2(0.09, 0.23) + uTime * 0.13));
        color += vec3(0.43, 0.52, 0.58) * moon * shimmer * (0.24 + fresnel * 0.72);
        float lampLeft = exp(-abs(p.x + 5.45) * 0.47) * exp(-max(0.0, -p.y - 46.0) * 0.021);
        float lampRight = exp(-abs(p.x - 5.95) * 0.39) * exp(-max(0.0, -p.y - 53.0) * 0.019);
        float brokenReflection = 0.32 + 0.68 * noise(vec2(p.x * 1.4, p.y * 0.27) + uTime * 0.22);
        color += vec3(0.74, 0.36, 0.105) * (lampLeft * 0.43 + lampRight * 0.46)
          * brokenReflection * (0.18 + fresnel * 0.82);
        float foamBand = (1.0 - smoothstep(-54.0, -48.0, p.y)) * smoothstep(-62.0, -56.0, p.y);
        float foam = smoothstep(0.57, 0.83, noise(p * vec2(0.42, 0.18) + uTime * 0.05));
        color = mix(color, vec3(0.24, 0.31, 0.32), foamBand * foam * 0.24);
        float crest = smoothstep(0.66, 0.86, noise(p * 0.34 + vec2(uTime * 0.11, 0.0)));
        color = mix(color, vec3(0.20, 0.26, 0.28), crest * 0.10);
        float fog = smoothstep(96.0, 310.0, length(cameraPosition.xz - p));
        vec3 haze = vec3(0.037, 0.055, 0.072);
        color = mix(color, haze, fog * 0.82);
        vec3 dayWater = mix(vec3(.040,.116,.147), vec3(.27,.40,.48), sky * .65 + fresnel * .35);
        dayWater += moon * shimmer * .18 + crest * vec3(.025,.037,.04);
        dayWater = mix(dayWater, vec3(.36,.48,.55), fog * .92);
        // Broken reflections below the south berth, bounded by its waterline.
        vec2 berth=p-vec2(18.,34.);
        float sway=(brokenReflection-.65)*3.;
        float along=berth.x+sway;
        float wake=abs(berth.y-.09*berth.x);
        float hull=(1.-smoothstep(14.,19.,abs(along)))*(1.-smoothstep(4.,16.,wake));
        vec3 surface=mix(color,dayWater,daylight)*(1.-.62*hull);
        surface+=vec3(.54,.32,.14)*exp(-abs(along+10.)*.55)*hull*shimmer*(1.-daylight);
        vec2 uv=vec2(atan(reflected.z,reflected.x)*.159155+.5+daylight*.11,
          .5+asin(clamp(reflected.y,.0,1.))*.31831);
        vec3 skyRadiance=min(texture2D(skyMap,uv).rgb,vec3(2.6))*mix(vec3(.11,.15,.24),vec3(.64),daylight);
        float glint=pow(max(dot(reflected,normalize(vec3(-32.,30.,-18.))),.0),480.);
        surface=mix(surface,skyRadiance,(.11+.43*fresnel)*(1.-hull)*(1.-fog));
        surface+=vec3(1.,.86,.61)*glint*daylight*1.9;
        #ifdef PORT_PROBE
          // Parallax-correct the static reflection against the radius of the outer quays.
          vec2 origin=p-vec2(0.,-16.);
          vec2 rd=normalize(reflected.xz);
          float b=dot(origin,rd);
          float travel=max(0.,sqrt(max(0.,b*b+12100.-dot(origin,origin)))-b);
          vec3 probeDir=vec3(origin.x,-3.2,origin.y)+reflected*(travel/max(length(reflected.xz),.01));
          vec3 shore=textureCube(portProbe,probeDir).rgb;
          float shoreMask=(1.-smoothstep(.12,.33,reflected.y))*(1.-smoothstep(78.,111.,length(origin)));
          surface=mix(surface,shore,shoreMask*.65*(1.-hull));
        #endif
        vec3 sunset=normalize(vec3(-1.,.205,-.47));
        float stripe=pow(max(dot(reflected,sunset),0.),185.);
        surface=mix(surface,surface*vec3(.98,.58,.54)+vec3(1.,.43,.11)*(stripe*2.9+.055*fresnel),dusk);
        surface*=1.-storm*.37;
        gl_FragColor = vec4(surface, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const ocean = new THREE.Mesh(geometry, material);
  ocean.frustumCulled = false;
  ocean.receiveShadow = false;
  return { ocean, material };
}

function createBreakwater(scene) {
  const rock = terrainMaterial('#263238');
  const concrete = terrainMaterial('#414445');
  const geometry = new THREE.IcosahedronGeometry(1, 1);
  const count = 86;
  const rocks = new THREE.InstancedMesh(geometry, rock, count);
  const dummy = new THREE.Object3D();
  let index = 0;
  for (const side of [-1, 1]) {
    for (let i = 0; i < count / 2; i++) {
      const x = side * (28 + (i % 3) * 1.15 + Math.sin(i * 1.7) * 0.5);
      const z = -56 - i * 1.6;
      const scale = 0.65 + (i * 17 % 9) * 0.12;
      dummy.position.set(x, -2.45 + scale * 0.16, z);
      dummy.rotation.set(i * 0.37, i * 1.91, i * 0.71);
      dummy.scale.set(scale * 1.45, scale * 0.72, scale * 1.18);
      dummy.updateMatrix();
      rocks.setMatrixAt(index++, dummy.matrix);
    }
  }
  rocks.instanceMatrix.needsUpdate = true;
  scene.add(rocks);

  // The old north bulkhead ran through the expanded rear yard. Keep the
  // seawall and fenders on the exposed south edge, below the walking surface.
  const wall = new THREE.Mesh(new THREE.BoxGeometry(79, 3.45, 1.7), concrete);
  wall.position.set(7.5, -1.74, 14.65);
  wall.receiveShadow = true;
  scene.add(wall);
  for (let x = -30; x <= 46; x += 4) {
    const fender = new THREE.Mesh(new THREE.BoxGeometry(0.72, 2.1, 0.32), terrainMaterial('#20292b'));
    fender.position.set(x, -1.35, 15.66);
    scene.add(fender);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.085, 0.4), terrainMaterial('#5a5145'));
    cap.position.set(x, -.25, 15.67);
    scene.add(cap);
  }
}

function createDistantHarbor(scene) {
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const shipHull = terrainMaterial('#20292e');
  const shipDeck = terrainMaterial('#30383b');
  const shipCargo = new THREE.InstancedMesh(geometry, terrainMaterial('#dedede'), 16);
  const containerTransform = new THREE.Object3D();
  const transit=new THREE.Group();
  scene.add(transit);
  const ships = [[26, -97, 1.35], [-63, -68, 1.32]];
  let cargoIndex = 0;
  for (const [x, z, scale] of ships) {
    const parent=x<0 ? transit : scene;
    const plan = new THREE.Shape();
    plan.moveTo(-13, -1.35);
    plan.lineTo(-9.2, -2.48);
    plan.lineTo(10, -2.48);
    plan.lineTo(14.7, 0);
    plan.lineTo(10, 2.48);
    plan.lineTo(-9.2, 2.48);
    plan.lineTo(-13, 1.35);
    const hull = new THREE.Mesh(new THREE.ExtrudeGeometry(plan, { depth: 2.54, bevelEnabled: false }), shipHull);
    hull.rotation.x = -Math.PI / 2;
    hull.scale.setScalar(scale);
    hull.position.set(x, -3.5, z);
    const deckY=hull.position.y+2.54*scale;
    parent.add(hull);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(4.2 * scale, 4.1 * scale, 4.7 * scale), shipDeck);
    bridge.position.set(x + 9.4 * scale, deckY + 2.05 * scale, z);
    parent.add(bridge);
    const glazing = new THREE.Mesh(new THREE.BoxGeometry(4.25 * scale, .48 * scale, 4.74 * scale),
      terrainMaterial('#3c5660'));
    glazing.position.copy(bridge.position).y += 1.14 * scale;
    parent.add(glazing);
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(1.05 * scale, 1.75 * scale, .9 * scale), shipDeck);
    chimney.position.set(x + 8.35 * scale, deckY + 4.82 * scale, z + .37 * scale);
    parent.add(chimney);
    for (let row = 0; row < 2; row++) {
      for (let column = 0; column < 4; column++) {
        containerTransform.position.set(x - 7.7 * scale + column * 4.3 * scale,
          deckY + (.775 + row * 1.55) * scale, z);
        containerTransform.scale.set(4.08 * scale, 1.55 * scale, 3.7 * scale);
        containerTransform.updateMatrix();
        shipCargo.setColorAt(cargoIndex,new THREE.Color(['#94614d','#59707b','#ad876e','#8f9387'][(column+row)%4]));
        shipCargo.setMatrixAt(cargoIndex++, containerTransform.matrix);
      }
    }
  }
  shipCargo.instanceMatrix.needsUpdate = true;
  scene.add(shipCargo);
  const cargoFrames=shipCargo.instanceMatrix.array.slice();
  return time=>{
    const drift=10*Math.sin(time*.035),heave=.085*Math.sin(time*.87);
    transit.position.set(drift,heave,0);
    transit.updateMatrix();
    transit.matrixWorld.copy(transit.matrix);
    for(const child of transit.children) child.matrixWorld.multiplyMatrices(transit.matrixWorld,child.matrix);
    for(let i=8;i<16;i++) {
      const o=i*16+12;
      shipCargo.instanceMatrix.array[o]=cargoFrames[o]+drift;
      shipCargo.instanceMatrix.array[o+1]=cargoFrames[o+1]+heave;
    }
    shipCargo.instanceMatrix.needsUpdate=true;
  };
}

export function createHarbor(scene, daylight, panorama, quality, dusk, weather) {
  createBreakwater(scene);
  const transit=createDistantHarbor(scene);
  const animate=coastalMotion(scene,weather);
  const shore=new THREE.Group();
  buildHorizon(shore,daylight,quality);
  scene.add(shore);
  const capture=quality.name==='HIGH'||quality.name==='ULTRA' ?
    new THREE.WebGLCubeRenderTarget(256,{type:THREE.HalfFloatType}) : null;
  const { ocean, material } = createWater(daylight,panorama,quality.storm,dusk,capture);
  scene.add(ocean);
  return {
    update(time){material.uniforms.storm.value=weather.rain.value;material.uniforms.uTime.value=time;animate(time);transit(time);},
    bake(renderer,sky,fill,sun){
      if(!capture)return;
      const remote=new THREE.Scene();
      remote.fog=scene.fog;
      const light=sun.clone();
      light.castShadow=false;
      light.position.sub(sun.target.position);
      light.target.position.set(0,0,0);
      remote.add(shore,sky.clone(),fill.clone(),light);
      const camera=new THREE.CubeCamera(.5,400,capture);
      camera.position.set(0,0,-16);
      camera.update(renderer,remote);
      scene.add(shore);
    },
    dispose(){capture?.dispose();}
  };
}
