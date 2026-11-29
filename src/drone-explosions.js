import * as THREE from 'three';

function particleTexture(fire) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const ctx = canvas.getContext('2d');
  for (let i = 0; i < 26; i++) {
    const angle = i * 2.39996;
    const distance = Math.sqrt(i / 26) * 23;
    const x = 48 + Math.cos(angle) * distance, y = 48 + Math.sin(angle) * distance;
    const radius = 11 + (i % 7) * 2.1;
    const puff = ctx.createRadialGradient(x, y, 0, x, y, radius);
    puff.addColorStop(0, fire ? '#fff3cda6' : '#b9b2a575');
    puff.addColorStop(.44, fire ? '#ff982b75' : '#6f655b51');
    puff.addColorStop(1, fire ? '#f34d0000' : '#3f383300');
    ctx.fillStyle = puff;
    ctx.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createDroneExplosions(scene, advanceDebris) {
  const debrisCount = 9, sparkCount = 22;
  const lifetime = 1.7;
  const fireMap = particleTexture(true);
  const smokeMap = particleTexture(false);
  const sparkShape = new THREE.OctahedronGeometry(1);
  const debrisShape = new THREE.DodecahedronGeometry(1, 0);
  const shrapnelMaterial = new THREE.MeshStandardMaterial({ color: 0x535656, roughness: .82, metalness: .46 });
  const up = new THREE.Vector3(0, 1, 0);
  const direction = new THREE.Vector3();
  const transform = new THREE.Object3D();
  const tempColor = new THREE.Color();
  const slots = Array.from({ length: 8 }, () => {
    const group = new THREE.Group();
    group.visible = false;
    scene.add(group);
    const flame = new THREE.Sprite(new THREE.SpriteMaterial({
      map: fireMap, color: 0xffb059, depthWrite: false, transparent: true,
      blending: THREE.AdditiveBlending,
    }));
    const smoke = Array.from({ length: 4 }, () => {
      const puff = new THREE.Sprite(new THREE.SpriteMaterial({
        map: smokeMap, color: 0x988273, transparent: true, depthWrite: false,
      }));
      group.add(puff);
      return { puff, drift: new THREE.Vector3() };
    });
    const sparks = new THREE.InstancedMesh(sparkShape,
      new THREE.MeshBasicMaterial({ color: 0xffba62, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending }), sparkCount);
    const debris = new THREE.InstancedMesh(debrisShape, shrapnelMaterial, debrisCount);
    for (const batch of [sparks, debris]) {
      batch.frustumCulled = false;
      batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < batch.count; i++) {
        tempColor.setHSL(.079 + Math.random() * .045, batch === sparks ? .71 : .14, .45 + Math.random() * .45);
        batch.setColorAt(i, tempColor);
      }
    }
    group.add(debris, sparks, flame);
    const motion = count => Array.from({ length: count }, () => ({
      position: new THREE.Vector3(), velocity: new THREE.Vector3(), size: 0, spin: 0,
    }));
    return { group, flame, smoke, sparks, debris, hot: motion(sparkCount), pieces: motion(debrisCount),
      age: 0, size: 1 };
  });
  const light = new THREE.PointLight(0xff8e44, 0, 5, 2);
  scene.add(light);
  let next = 0;

  function draw(slot, dt) {
    const { age, size } = slot;
    slot.flame.visible = age < .25;
    slot.flame.material.opacity = .92 * Math.max(0, 1 - age / .25);
    slot.flame.material.rotation += dt * 1.6;
    slot.flame.scale.setScalar(size * (.47 + 7 * age));
    slot.sparks.visible = age < .58;
    slot.sparks.material.opacity = Math.max(0, 1 - age / .6);
    for (const [mesh, particles, hot] of [[slot.sparks, slot.hot, true], [slot.debris, slot.pieces, false]]) {
      if (!mesh.visible) continue;
      for (let i = 0; i < particles.length; i++) {
        const piece = particles[i];
        if (hot) {
          piece.velocity.y -= dt * 5;
          piece.velocity.multiplyScalar(Math.exp(-dt * 2.1));
          piece.position.addScaledVector(piece.velocity, dt);
          piece.position.y = Math.max(.008 - slot.group.position.y, piece.position.y);
        } else if (!piece.sleeping) {
          piece.sleeping = advanceDebris(piece.position,piece.velocity,piece.size*.65,dt,.28,slot.group.position);
          piece.angle += dt * Math.min(1,piece.velocity.length());
        }
        transform.position.copy(piece.position);
        if (hot) transform.quaternion.setFromUnitVectors(up, direction.copy(piece.velocity).normalize());
        else transform.rotation.set(piece.spin * piece.angle, i + piece.angle * (3 + i), piece.spin * .6 * piece.angle);
        const scale = piece.size * (hot ? 1 : 1 - THREE.MathUtils.smoothstep(age, 1.2, lifetime));
        transform.scale.set(scale, scale * (hot ? 2.6 + piece.velocity.length() * .66 : .43), scale * (hot ? 1 : 1.27));
        transform.updateMatrix();
        mesh.setMatrixAt(i, transform.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (let i = 0; i < slot.smoke.length; i++) {
      const { puff, drift } = slot.smoke[i];
      const t = Math.max(0, age - .038 * i);
      puff.material.opacity = THREE.MathUtils.smoothstep(t, .025, .24)
        * (1 - THREE.MathUtils.smoothstep(t, .58, lifetime)) * .59;
      puff.position.copy(drift).multiplyScalar(Math.sqrt(t));
      puff.position.y += t * .50;
      puff.scale.setScalar(size * (.25 + t * .95 + i * .06));
      puff.material.rotation += dt * drift.x * .92;
    }
  }

  function burst(point, size = 1) {
    const slot = slots[next++ % slots.length];
    slot.age = .020;
    slot.size = size;
    slot.group.visible = true;
    slot.group.position.copy(point);
    slot.flame.material.rotation = Math.random() * Math.PI * 2;
    for (const [particles, fast] of [[slot.hot, true], [slot.pieces, false]]) {
      for (const piece of particles) {
        piece.position.set(0, 0, 0);
        piece.velocity.randomDirection().multiplyScalar(size * (1.7 + Math.random() * (fast ? 7 : 3.2)));
        piece.velocity.y += fast ? .9 : 1.8;
        piece.size = size * (fast ? .009 + Math.random() * .015 : .034 + Math.random() * .08);
        piece.spin = 3 + Math.random() * 16;
        piece.angle = 0;
        piece.sleeping = false;
      }
    }
    for (const { puff, drift } of slot.smoke) {
      drift.set(Math.random() * .7 - .26, .15 + Math.random() * .45, Math.random() * .64 - .32);
      puff.material.rotation = Math.random() * Math.PI;
    }
    light.position.copy(point);
    light.intensity = size * 3.1;
    draw(slot, .018);
  }

  return {
    burst,
    update(dt) {
      light.intensity *= Math.exp(-dt * 29);
      for (const slot of slots) {
        if (!slot.group.visible) continue;
        slot.age += dt;
        if (slot.age >= lifetime) slot.group.visible = false;
        else draw(slot, dt);
      }
    },
    clear() {
      light.intensity = 0;
      for (const slot of slots) slot.group.visible = false;
    },
    ages: () => slots.filter(slot => slot.group.visible).map(slot => slot.age),
  };
}
