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

export function createThrowables(scene, obstacles, { onExplode, onFlash } = {}) {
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
  const projectiles = [];
  const smokes = [];
  const effects = [];
  const gravity = 9.8;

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
    const ball = new THREE.Mesh(new THREE.SphereGeometry(.25, 12, 10), blast.clone());
    ball.position.set(x, Math.max(.4, y), z);
    root.add(ball);
    effects.push({ mesh: ball, age: 0, life: .42, material: ball.material, growth: 11 });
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
        p.position.y = half;
        p.velocity.y = Math.abs(p.velocity.y) * .35;
        p.velocity.x *= .72;
        p.velocity.z *= .72;
      }
      const hit = obstacles.some(box =>
        p.position.x > box.min.x - half && p.position.x < box.max.x + half
        && p.position.z > box.min.z - half && p.position.z < box.max.z + half
        && p.position.y > box.min.y && p.position.y < box.max.y + half);
      p.mesh.position.copy(p.position);
      p.mesh.rotation.x += dt * 5;
      p.mesh.rotation.z += dt * 7;
      if (p.fuse <= 0 || (hit && p.age > .12)) {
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
    projectiles.length = smokes.length = effects.length = 0;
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
