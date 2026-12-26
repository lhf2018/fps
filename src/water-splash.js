import * as THREE from 'three';

export function createWaterSplashes() {
  const count = 24;
  const droplet = new THREE.SphereGeometry(1, 5, 4);
  const ring = new THREE.RingGeometry(.77, 1, 48);
  const facing = new THREE.Vector3(0, 1, 0);
  const flow = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const transform = new THREE.Object3D();
  const dropsColor = new THREE.Color();

  function foam() {
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      uniforms: { opacity: { value: 0 } },
      vertexShader: /* glsl */`
        varying vec2 ringCoord;
        void main() {
          ringCoord = position.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */`
        varying vec2 ringCoord;
        uniform float opacity;
        void main() {
          float a = atan(ringCoord.y, ringCoord.x);
          float edge = length(ringCoord) + 0.028 * sin(a * 7.0) + 0.014 * cos(a * 13.0);
          float distanceToBand = (edge - .876) * 30.0;
          float band = exp(-distanceToBand * distanceToBand);
          float broken = .54 + .34 * sin(a * 9.0 + 1.9 * sin(a * 4.0)) + .12 * cos(a * 19.0);
          gl_FragColor = vec4(.49, .68, .78, opacity * band * broken);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new THREE.Mesh(ring, material);
    mesh.rotation.x = -Math.PI / 2;
    return mesh;
  }

  function slot(group, mistMap) {
    const drops = new THREE.InstancedMesh(droplet,
      new THREE.MeshBasicMaterial({ color: 0xd0e8f2, transparent: true, depthWrite: false }), count);
    drops.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    drops.frustumCulled = false;
    const waves = [foam(), foam()];
    const mist = new THREE.Sprite(new THREE.SpriteMaterial({
      color: 0xaacada, map: mistMap, depthWrite: false, transparent: true,
    }));
    const particles = Array.from({ length: count }, () => ({
      velocity: new THREE.Vector3(), radius: 0, delay: 0,
    }));
    for (let i = 0; i < count; i++) {
      dropsColor.setHSL(.54 + .03 * Math.random(), .27, .59 + .35 * Math.random());
      drops.setColorAt(i, dropsColor);
    }
    const splash = new THREE.Group();
    splash.visible = false;
    splash.add(drops, ...waves, mist);
    group.add(splash);
    return { splash, drops, waves, mist, particles, azimuth: 0, slant: 0, peak: 0 };
  }

  function ignite(effect, point, shotDirection) {
    effect.splash.position.copy(point);
    effect.splash.visible = true;
    flow.copy(shotDirection).setY(0);
    const incidence = Math.abs(shotDirection.y);
    effect.slant = (1 - incidence) * .52;
    effect.azimuth = Math.atan2(flow.x, flow.z);
    effect.peak = .38 + incidence * .21;
    flow.normalize().multiplyScalar(effect.slant);
    for (let i = 0; i < count; i++) {
      const particle = effect.particles[i];
      const jet = i < 7;
      const yaw = i * 2.39996 + Math.random() * .28;
      const speed = jet ? .27 + Math.random() * .48 : .88 + Math.random() * 1.55;
      particle.velocity.set(Math.sin(yaw) * speed,
        jet ? 2.7 + incidence * .9 + Math.random() * 1.15 : 1.15 + Math.random() * 2.05,
        Math.cos(yaw) * speed).addScaledVector(flow, jet ? .85 : 1.8);
      particle.radius = (jet ? .015 : .009) + Math.random() * .013;
      particle.delay = 0.0011 * i;
    }
    update(effect, .018);
  }

  function update(effect, age) {
    const { drops, waves, mist, particles, peak, slant, azimuth } = effect;
    const gravity = 13.5;
    drops.visible = age < .72;
    if (drops.visible) {
      for (let i = 0; i < count; i++) {
        const { velocity, delay, radius } = particles[i];
        const t = Math.max(0, age - delay);
        const elevation = .009 + velocity.y * t - gravity * t * t * .5;
        if (elevation <= 0 || age < delay) {
          transform.scale.setScalar(0);
        } else {
          transform.position.copy(velocity).multiplyScalar(t);
          transform.position.y = elevation;
          axis.copy(velocity);
          axis.y -= gravity * t;
          const stretch = Math.min(5, 1.45 + axis.length() * (.92 - Math.min(t, .55)));
          transform.quaternion.setFromUnitVectors(facing, axis.normalize());
          const shrink = 1 - Math.min(.60, t * .95);
          transform.scale.set(radius * shrink, radius * stretch * shrink, radius * shrink);
        }
        transform.updateMatrix();
        drops.setMatrixAt(i, transform.matrix);
      }
      drops.instanceMatrix.needsUpdate = true;
      drops.material.opacity = Math.min(.90, 1.26 - age * .69);
    }
    for (let i = 0; i < waves.length; i++) {
      const wave = waves[i];
      const t = age - i * .075;
      wave.visible = t >= 0;
      if (!wave.visible) continue;
      const radius = .044 + Math.sqrt(t) * (.56 - i * .13);
      wave.position.set(Math.sin(azimuth) * slant * t * .30, .006 + .002 * i,
        Math.cos(azimuth) * slant * t * .30);
      wave.rotation.z = Math.PI * .5 - azimuth;
      wave.scale.set(radius * (1 + slant * .53), radius, 1);
      wave.material.uniforms.opacity.value = Math.max(0, 1 - t / (.66 + i * .09)) * (.76 - i * .25);
    }
    mist.visible = age < .29;
    mist.position.set(Math.sin(azimuth) * slant * age, Math.min(peak * .60, .063 + age * 1.38),
      Math.cos(azimuth) * slant * age);
    mist.scale.set(.13 + age * 1.2, .23 + age * .92, 1);
    mist.material.opacity = .48 * Math.max(0, 1 - age / .29);
  }

  return { slot, ignite, update };
}
