import * as THREE from 'three';

const TYPES = {
  frag: { label: '破片手雷', fuse: 2.3, speed: 15, color: 0x3d4a34 },
  smoke: { label: '烟雾弹', fuse: 1.4, speed: 12, color: 0x75827f },
  flash: { label: '闪光弹', fuse: 1.6, speed: 14, color: 0xb7b9b0 },
};

function smokeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const paint = ctx.createRadialGradient(32, 32, 1, 32, 32, 32);
  paint.addColorStop(0, 'rgba(210,218,214,.72)');
  paint.addColorStop(.55, 'rgba(178,190,186,.42)');
  paint.addColorStop(1, 'rgba(150,165,160,0)');
  ctx.fillStyle = paint;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function fireTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const paint = ctx.createRadialGradient(32, 32, 1, 32, 32, 32);
  paint.addColorStop(0, 'rgba(255,255,240,1)');
  paint.addColorStop(.22, 'rgba(255,221,150,.98)');
  paint.addColorStop(.48, 'rgba(255,132,40,.72)');
  paint.addColorStop(.76, 'rgba(168,46,10,.30)');
  paint.addColorStop(1, 'rgba(80,20,6,0)');
  ctx.fillStyle = paint;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function scorchTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const paint = ctx.createRadialGradient(64, 64, 3, 64, 64, 62);
  paint.addColorStop(0, 'rgba(8,7,6,.92)');
  paint.addColorStop(.45, 'rgba(14,12,10,.78)');
  paint.addColorStop(.8, 'rgba(26,22,18,.32)');
  paint.addColorStop(1, 'rgba(30,25,20,0)');
  ctx.fillStyle = paint;
  ctx.fillRect(0, 0, 128, 128);
  // Soot streaks and spatter so the decal does not read as a perfect circle.
  for (let i = 0; i < 60; i++) {
    const angle = Math.random() * Math.PI * 2;
    const radius = Math.random() * 58;
    const size = 1 + Math.random() * 7;
    ctx.fillStyle = 'rgba(10,9,8,' + (.05 + Math.random() * .16).toFixed(2) + ')';
    ctx.beginPath();
    ctx.arc(64 + Math.cos(angle) * radius, 64 + Math.sin(angle) * radius, size, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createThrowables(scene, obstacles, { onExplode, onFlash, onBounce } = {}) {
  const root = new THREE.Group();
  scene.add(root);
  const idle = new THREE.SphereGeometry(.075, 12, 8);
  const ring = new THREE.TorusGeometry(.078, .012, 5, 16);
  const materials = Object.fromEntries(Object.entries(TYPES).map(([id, type]) =>
    [id, new THREE.MeshStandardMaterial({ color: type.color, roughness: .68, metalness: id === 'frag' ? .36 : .12 })]));
  const band = new THREE.MeshStandardMaterial({ color: 0xc7a85c, roughness: .42, metalness: .55 });
  const blast = new THREE.MeshBasicMaterial({
    color: new THREE.Color(4.2, 2.1, .55), transparent: true, opacity: 0, depthWrite: false,
  });
  const flashMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(8, 8, 7), transparent: true, opacity: 0, depthWrite: false,
  });
  const smokeMap = smokeTexture();
  const fireMap = fireTexture();
  const scorchMap = scorchTexture();
  const projectiles = [];
  const smokes = [];
  const effects = [];
  const particles = [];
  const rings = [];
  const lights = [];
  const scorches = [];
  const ringGeometry = new THREE.RingGeometry(.82, 1, 48);
  const scorchGeometry = new THREE.PlaneGeometry(1, 1);
  const gravity = 9.8;

  function groundBelow(x, z, y) {
    let floor = 0;
    for (const box of obstacles) {
      if (!box?.min || x < box.min.x || x > box.max.x || z < box.min.z || z > box.max.z) continue;
      if (box.max.y <= y + .25) floor = Math.max(floor, box.max.y);
    }
    return floor;
  }

  function particle(map, color, blending, position, velocity, life, scale0, scale1, opacity, gravity, drag, delay = 0) {
    const material = new THREE.SpriteMaterial({
      map, color, transparent: true, opacity, depthWrite: false, blending,
    });
    const sprite = new THREE.Sprite(material);
    sprite.position.copy(position);
    sprite.scale.setScalar(scale0);
    root.add(sprite);
    particles.push({ sprite, velocity, life, age: 0, delay, scale0, scale1, opacity, gravity, drag });
  }

  // A frag blast is layered like a real one: a short hot core, a dirty smoke
  // column, dust pushed out along the deck, sparks, a ground shockwave and soot.
  function fragBlast(position) {
    const x = position.x, z = position.z;
    const floor = groundBelow(x, z, position.y);
    const y = Math.max(floor + .15, position.y);
    const centre = new THREE.Vector3(x, y, z);
    const light = new THREE.PointLight(0xffb066, 0, 18, 2);
    light.position.set(x, y + .55, z);
    root.add(light);
    lights.push({ light, age: 0, life: .52, power: 190 });
    // White-hot core: a very short, very bright flash.
    particle(fireMap, 0xfff3d6, THREE.AdditiveBlending, centre.clone(),
      new THREE.Vector3(0, .4, 0), .12, 1.1, 3.0, 1, 0, 0);
    for (let i = 0; i < 8; i++) {
      const point = centre.clone().add(new THREE.Vector3(
        (Math.random() - .5) * .32, Math.random() * .26, (Math.random() - .5) * .32));
      particle(fireMap, 0xffa04a, THREE.AdditiveBlending, point,
        new THREE.Vector3((Math.random() - .5) * 2.6, 1.4 + Math.random() * 2.4, (Math.random() - .5) * 2.6),
        .38 + Math.random() * .26, .8, 2.6 + Math.random() * 1.4, .92, -2.2, 2.4, i * .012);
    }
    for (let i = 0; i < 14; i++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = .12 + Math.random() * .4;
      const point = new THREE.Vector3(x + Math.cos(angle) * radius, y + Math.random() * .5, z + Math.sin(angle) * radius);
      particle(smokeMap, 0x6f736e, THREE.NormalBlending, point,
        new THREE.Vector3(Math.cos(angle) * (.4 + Math.random()), .55 + Math.random() * .8, Math.sin(angle) * (.4 + Math.random())),
        2.2 + Math.random() * 1.6, .8, 3.4 + Math.random() * 1.6, .50, -.10, .75, .05 + i * .026);
    }
    for (let i = 0; i < 10; i++) {
      const angle = Math.random() * Math.PI * 2;
      const point = new THREE.Vector3(x + Math.cos(angle) * .25, floor + .12, z + Math.sin(angle) * .25);
      particle(smokeMap, 0xc0b39d, THREE.NormalBlending, point,
        new THREE.Vector3(Math.cos(angle) * (2.8 + Math.random() * 2.4), .2 + Math.random() * .5, Math.sin(angle) * (2.8 + Math.random() * 2.4)),
        .9 + Math.random() * .5, .5, 2.9 + Math.random() * .9, .42, .08, 2.3);
    }
    for (let i = 0; i < 16; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 5 + Math.random() * 7;
      particle(fireMap, 0xffd28a, THREE.AdditiveBlending,
        new THREE.Vector3(x, y + .1, z),
        new THREE.Vector3(Math.cos(angle) * speed * .55, 2 + Math.random() * 6, Math.sin(angle) * speed * .55),
        .35 + Math.random() * .45, .06, .015, 1, 9.8, .2);
    }
    const ringMaterial = new THREE.MeshBasicMaterial({
      color: 0xe9c9a0, transparent: true, opacity: .32, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const shockwave = new THREE.Mesh(ringGeometry, ringMaterial);
    shockwave.rotation.x = -Math.PI / 2;
    shockwave.position.set(x, floor + .03, z);
    root.add(shockwave);
    rings.push({ mesh: shockwave, age: 0, life: .5, opacity: .32 });
    const scorchMaterial = new THREE.MeshBasicMaterial({
      map: scorchMap, transparent: true, opacity: .75, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2,
    });
    const scorch = new THREE.Mesh(scorchGeometry, scorchMaterial);
    scorch.rotation.x = -Math.PI / 2;
    scorch.position.set(x, floor + .012, z);
    scorch.scale.setScalar(2.7 + Math.random() * .7);
    scorch.rotation.z = Math.random() * Math.PI * 2;
    root.add(scorch);
    scorches.push({ mesh: scorch, age: 0, life: 24 });
    while (scorches.length > 8) {
      const stale = scorches.shift();
      root.remove(stale.mesh);
      stale.mesh.material.dispose();
    }
  }

  function makeMesh(kind) {
    const group = new THREE.Group();
    const body = new THREE.Mesh(idle, materials[kind]);
    group.add(body);
    if (kind === 'frag') {
      const collar = new THREE.Mesh(ring, band);
      collar.rotation.x = Math.PI / 2;
      group.add(collar);
    } else if (kind === 'smoke') {
      body.scale.set(.8, 1.5, .8);
    }
    group.traverse(part => { if (part.isMesh) part.castShadow = true; });
    return group;
  }

  function throwable(kind, origin, direction, owner = 0) {
    if (!TYPES[kind]) return null;
    const mesh = makeMesh(kind);
    mesh.position.copy(origin);
    root.add(mesh);
    const velocity = direction.clone().normalize().multiplyScalar(TYPES[kind].speed);
    velocity.y += 2.2;
    const projectile = {
      kind, mesh, velocity, fuse: TYPES[kind].fuse, age: 0, owner,
      position: origin.clone(), exploded: false,
    };
    projectiles.push(projectile);
    return projectile;
  }

  function spawnSmoke(position) {
    const group = new THREE.Group();
    group.position.copy(position);
    const sprites = [];
    for (let i = 0; i < 7; i++) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: smokeMap, transparent: true, opacity: 0, depthWrite: false,
        color: new THREE.Color(0xb8c4c0),
      }));
      const angle = i / 7 * Math.PI * 2;
      sprite.position.set(Math.cos(angle) * .35, .3 + Math.random() * .5, Math.sin(angle) * .35);
      sprite.scale.setScalar(1.1 + Math.random() * .6);
      group.add(sprite);
      sprites.push(sprite);
    }
    root.add(group);
    const cloud = {
      group, sprites, x: position.x, y: position.y + .55, z: position.z,
      radius: .4, until: performance.now() / 1000 + 12, started: performance.now() / 1000,
    };
    smokes.push(cloud);
    return cloud;
  }

  function detonate(projectile) {
    if (projectile.exploded) return;
    projectile.exploded = true;
    root.remove(projectile.mesh);
    const { x, y, z } = projectile.position;
    if (projectile.kind === 'smoke') {
      spawnSmoke(projectile.position);
      onExplode?.('smoke', x, y, z, projectile.owner);
      return;
    }
    if (projectile.kind === 'flash') {
      const ball = new THREE.Mesh(new THREE.SphereGeometry(.2, 10, 8), flashMat.clone());
      ball.position.set(x, Math.max(.35, y), z);
      root.add(ball);
      effects.push({ mesh: ball, age: 0, life: .35, material: ball.material, growth: 8 });
      onFlash?.(x, Math.max(.35, y), z, projectile.owner);
      return;
    }
    fragBlast(projectile.position);
    onExplode?.('frag', x, Math.max(.4, y), z, projectile.owner);
  }

  function update(dt, now = performance.now() / 1000) {
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      p.age += dt;
      p.fuse -= dt;
      p.velocity.y -= gravity * dt;
      p.position.addScaledVector(p.velocity, dt);
      const half = .075;
      if (p.position.y < half) {
        if (p.velocity.y < -2 && p.age - (p.bounceAt ?? -1) > .12) {
          p.bounceAt = p.age;
          onBounce?.(p.position.x, p.position.y, p.position.z, p.kind);
        }
        p.position.y = half;
        p.velocity.y = Math.abs(p.velocity.y) * .34;
        p.velocity.x *= .70;
        p.velocity.z *= .70;
      }
      // Real grenades ricochet off containers instead of detonating on contact.
      let hitBox = null;
      for (const box of obstacles) {
        if (p.position.x > box.min.x - half && p.position.x < box.max.x + half
          && p.position.z > box.min.z - half && p.position.z < box.max.z + half
          && p.position.y > box.min.y && p.position.y < box.max.y + half) { hitBox = box; break; }
      }
      if (hitBox) {
        const west = p.position.x - (hitBox.min.x - half);
        const east = (hitBox.max.x + half) - p.position.x;
        const north = p.position.z - (hitBox.min.z - half);
        const south = (hitBox.max.z + half) - p.position.z;
        const least = Math.min(west, east, north, south);
        if (least === west) { p.position.x = hitBox.min.x - half; p.velocity.x = -Math.abs(p.velocity.x) * .46; }
        else if (least === east) { p.position.x = hitBox.max.x + half; p.velocity.x = Math.abs(p.velocity.x) * .46; }
        else if (least === north) { p.position.z = hitBox.min.z - half; p.velocity.z = -Math.abs(p.velocity.z) * .46; }
        else { p.position.z = hitBox.max.z + half; p.velocity.z = Math.abs(p.velocity.z) * .46; }
        if (p.velocity.length() > 2.6 && p.age - (p.bounceAt ?? -1) > .12) {
          p.bounceAt = p.age;
          onBounce?.(p.position.x, p.position.y, p.position.z, p.kind);
        }
      }
      p.mesh.position.copy(p.position);
      p.mesh.rotation.x += dt * 5;
      p.mesh.rotation.z += dt * 7;
      if (p.fuse <= 0) {
        detonate(p);
        projectiles.splice(i, 1);
      }
    }
    for (let i = smokes.length - 1; i >= 0; i--) {
      const cloud = smokes[i];
      const age = now - cloud.started;
      const grow = Math.min(1, age / 1.1);
      cloud.radius = .4 + grow * 3.1;
      for (let s = 0; s < cloud.sprites.length; s++) {
        const sprite = cloud.sprites[s];
        const fade = Math.min(1, (cloud.until - now) / 2.2);
        sprite.material.opacity = Math.max(0, Math.min(1, fade)) * (.42 + grow * .24);
        sprite.scale.setScalar((1.3 + grow * 3.2) * (s % 2 ? .84 : 1));
      }
      if (now >= cloud.until) {
        root.remove(cloud.group);
        cloud.group.traverse(part => { if (part.material) part.material.dispose(); });
        smokes.splice(i, 1);
      }
    }
    for (let i = effects.length - 1; i >= 0; i--) {
      const effect = effects[i];
      effect.age += dt;
      const t = Math.min(1, effect.age / effect.life);
      effect.mesh.scale.setScalar(1 + t * effect.growth);
      effect.material.opacity = (1 - t) * .9;
      if (t >= 1) {
        root.remove(effect.mesh);
        effect.mesh.geometry.dispose();
        effect.material.dispose();
        effects.splice(i, 1);
      }
    }
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.age += dt;
      if (p.age < p.delay) { p.sprite.visible = false; continue; }
      p.sprite.visible = true;
      const t = (p.age - p.delay) / p.life;
      if (t >= 1) {
        root.remove(p.sprite);
        p.sprite.material.dispose();
        particles.splice(i, 1);
        continue;
      }
      const ease = 1 - (1 - t) ** 3;
      p.velocity.y -= p.gravity * dt;
      p.velocity.multiplyScalar(Math.max(0, 1 - p.drag * dt));
      p.sprite.position.addScaledVector(p.velocity, dt);
      p.sprite.scale.setScalar(p.scale0 + (p.scale1 - p.scale0) * ease);
      p.sprite.material.opacity = p.opacity * (1 - THREE.MathUtils.smoothstep(t, .55, 1));
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      const shockwave = rings[i];
      shockwave.age += dt;
      const t = Math.min(1, shockwave.age / shockwave.life);
      shockwave.mesh.scale.setScalar(1 + t * 4.6);
      shockwave.mesh.material.opacity = shockwave.opacity * (1 - t) ** 2;
      if (t >= 1) {
        root.remove(shockwave.mesh);
        shockwave.mesh.material.dispose();
        rings.splice(i, 1);
      }
    }
    for (let i = lights.length - 1; i >= 0; i--) {
      const flash = lights[i];
      flash.age += dt;
      const t = Math.min(1, flash.age / flash.life);
      flash.light.intensity = flash.power * (1 - t) ** 2.4;
      if (t >= 1) {
        root.remove(flash.light);
        lights.splice(i, 1);
      }
    }
    for (let i = scorches.length - 1; i >= 0; i--) {
      const scorch = scorches[i];
      scorch.age += dt;
      if (scorch.age > scorch.life - 3) {
        scorch.mesh.material.opacity = .75 * Math.max(0, (scorch.life - scorch.age) / 3);
      }
      if (scorch.age >= scorch.life) {
        root.remove(scorch.mesh);
        scorch.mesh.material.dispose();
        scorches.splice(i, 1);
      }
    }
  }

  function clear(dispose = true) {
    for (const p of projectiles) root.remove(p.mesh);
    for (const cloud of smokes) {
      root.remove(cloud.group);
      if (dispose) cloud.group.traverse(part => { if (part.material) part.material.dispose(); });
    }
    for (const effect of effects) {
      root.remove(effect.mesh);
      if (dispose) {
        effect.mesh.geometry.dispose();
        effect.material.dispose();
      }
    }
    for (const p of particles) {
      root.remove(p.sprite);
      if (dispose) p.sprite.material.dispose();
    }
    for (const shockwave of rings) {
      root.remove(shockwave.mesh);
      if (dispose) shockwave.mesh.material.dispose();
    }
    for (const flash of lights) root.remove(flash.light);
    for (const scorch of scorches) {
      root.remove(scorch.mesh);
      if (dispose) scorch.mesh.material.dispose();
    }
    projectiles.length = smokes.length = effects.length = 0;
    particles.length = rings.length = lights.length = 0;
    scorches.length = 0;
  }

  function warm() {
    const at = new THREE.Vector3(0, -30, 0);
    spawnSmoke(at);
    for (const material of [blast.clone(), flashMat.clone()]) {
      const ball = new THREE.Mesh(new THREE.SphereGeometry(.25, 12, 10), material);
      ball.position.copy(at);
      root.add(ball);
      effects.push({ mesh: ball, age: 0, life: .4, material, growth: 10 });
    }
  }

  return {
    throwable, update, clear, warm,
    labels: Object.fromEntries(Object.entries(TYPES).map(([id, type]) => [id, type.label])),
    get smokes() { return smokes; },
    get count() { return projectiles.length; },
  };
}
