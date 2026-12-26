import * as THREE from 'three';

const TYPES = {
  // High-explosive frag: a heavier charge, a larger lethal radius and enough
  // throw speed to reach the far side of a container lane.
  frag: { label: '高爆手雷', fuse: 2.5, speed: 21, color: 0x303733, radius: 8.5, damage: 210 },
  smoke: { label: '烟雾弹', fuse: 1.4, speed: 12, color: 0x75827f },
  flash: { label: '闪光弹', fuse: 1.6, speed: 14, color: 0xb7b9b0 },
  // RPG-7 PG-7V rocket: a straight, fast flight that detonates on contact.
  rocket: { label: 'RPG-7 火箭弹', fuse: 4, speed: 58, color: 0x4d583e, radius: 9.5, damage: 320, rocket: true },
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

export function createThrowables(scene, obstacles, { onExplode, onFlash, onBounce, onRocketProximity,belowDeck } = {}) {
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
  // All render objects/materials exist before shader warm-up. Lights remain in the
  // scene at zero intensity so explosions never change NUM_POINT_LIGHTS.
  function pool(active,count,factory,nodeOf) {
    const slots=Array.from({length:count},()=>{
      const item=factory(),node=nodeOf(item);root.add(node);node.visible=false;return item;
    });
    let cursor=0;
    return () => {
      const item=slots.find(item=>!active.includes(item)) ?? slots[cursor++ % slots.length];
      const previous=active.indexOf(item);if(previous>=0)active.splice(previous,1);
      active.push(item);nodeOf(item).visible=true;return item;
    };
  }
  const getParticle=pool(particles,192,()=>({
    sprite:new THREE.Sprite(new THREE.SpriteMaterial({map:smokeMap,transparent:true,depthWrite:false})),
    velocity:new THREE.Vector3(),
  }),p=>p.sprite);
  const getLight=pool(lights,4,()=>({light:new THREE.PointLight(0xffb066,0,18,2)}),p=>p.light);
  // Keep every pooled light visible even while idle.
  const lightNodes=root.children.filter(n=>n.isPointLight);
  for(const light of lightNodes)light.visible=true;
  const getRing=pool(rings,6,()=>({mesh:new THREE.Mesh(ringGeometry,new THREE.MeshBasicMaterial({
    color:0xe9c9a0,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,forceSinglePass:true,
  }))}),p=>p.mesh);
  const getScorch=pool(scorches,8,()=>({mesh:new THREE.Mesh(scorchGeometry,new THREE.MeshBasicMaterial({
    map:scorchMap,transparent:true,opacity:0,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,
  }))}),p=>p.mesh);
  const flashGeometry=new THREE.SphereGeometry(.2,10,8);
  const getFlash=pool(effects,6,()=>{
    const material=flashMat.clone();return {mesh:new THREE.Mesh(flashGeometry,material),material};
  },p=>p.mesh);
  const getSmoke=pool(smokes,6,()=>{
    const group=new THREE.Group(),sprites=[];
    for(let i=0;i<7;i++) {
      const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:smokeMap,transparent:true,opacity:0,depthWrite:false,color:0xb8c4c0}));
      group.add(sprite);sprites.push(sprite);
    }
    return {group,sprites};
  },p=>p.group);
  const projectilePools=Object.fromEntries(Object.keys(TYPES).map(kind=>[kind,
    pool(projectiles,24,()=>({kind,mesh:makeMesh(kind),velocity:new THREE.Vector3(),position:new THREE.Vector3()}),p=>p.mesh)]));


  function groundBelow(x, z, y) {
    let floor = belowDeck?.(x,z)?-3.2:0;
    for (const box of obstacles) {
      if (!box?.min || x < box.min.x || x > box.max.x || z < box.min.z || z > box.max.z) continue;
      if (box.max.y <= y + .25) floor = Math.max(floor, box.max.y);
    }
    return floor;
  }

  function particle(map, color, blending, position, velocity, life, scale0, scale1, opacity, gravity, drag, delay = 0) {
    const item=getParticle(),sprite=item.sprite,material=sprite.material;
    material.map=map;material.color.set(color);material.blending=blending;material.opacity=opacity;
    sprite.position.copy(position);sprite.scale.setScalar(scale0);
    item.velocity.copy(velocity);
    Object.assign(item,{life,age:0,delay,scale0,scale1,opacity,gravity,drag});
  }

  // A high-explosive blast is layered like a real one: a short white-hot core,
  // a rolling fireball, a dirty smoke column, dust pushed out along the deck,
  // shrapnel sparks, two ground shockwaves and a broad scorch mark.
  function fragBlast(position) {
    const x = position.x, z = position.z;
    const floor = groundBelow(x, z, position.y);
    const y = Math.max(floor + .15, position.y);
    const centre = new THREE.Vector3(x, y, z);
    const flash=getLight(),light=flash.light;
    light.position.set(x,y+.62,z);
    Object.assign(flash,{age:0,life:.62,power:280});
    // White-hot core: a very short, very bright flash.
    particle(fireMap, 0xfff8e7, THREE.AdditiveBlending, centre.clone(),
      new THREE.Vector3(0, .5, 0), .14, 1.4, 4.2, 1, 0, 0);
    for (let i = 0; i < 14; i++) {
      const point = centre.clone().add(new THREE.Vector3(
        (Math.random() - .5) * .5, Math.random() * .3, (Math.random() - .5) * .5));
      particle(fireMap, i % 3 ? 0xffa04a : 0xff6a24, THREE.AdditiveBlending, point,
        new THREE.Vector3((Math.random() - .5) * 3.4, 1.8 + Math.random() * 3.2, (Math.random() - .5) * 3.4),
        .42 + Math.random() * .32, 1.0, 3.4 + Math.random() * 1.8, .94, -2.4, 2.2, i * .012);
    }
    for (let i = 0; i < 18; i++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = .14 + Math.random() * .55;
      const point = new THREE.Vector3(x + Math.cos(angle) * radius, y + Math.random() * .65, z + Math.sin(angle) * radius);
      particle(smokeMap, i % 2 ? 0x575c58 : 0x777b74, THREE.NormalBlending, point,
        new THREE.Vector3(Math.cos(angle) * (.6 + Math.random() * 1.2), .7 + Math.random() * 1.0, Math.sin(angle) * (.6 + Math.random() * 1.2)),
        2.5 + Math.random() * 1.8, 1.0, 4.0 + Math.random() * 2.0, .55, -.10, .72, .04 + i * .022);
    }
    for (let i = 0; i < 14; i++) {
      const angle = Math.random() * Math.PI * 2;
      const point = new THREE.Vector3(x + Math.cos(angle) * .28, floor + .12, z + Math.sin(angle) * .28);
      particle(smokeMap, 0xc4b8a2, THREE.NormalBlending, point,
        new THREE.Vector3(Math.cos(angle) * (3.4 + Math.random() * 3.2), .25 + Math.random() * .6, Math.sin(angle) * (3.4 + Math.random() * 3.2)),
        1.0 + Math.random() * .6, .55, 3.6 + Math.random() * 1.2, .46, .08, 2.2);
    }
    for (let i = 0; i < 24; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 6 + Math.random() * 9;
      particle(fireMap, i % 4 ? 0xffd28a : 0xff7d2e, THREE.AdditiveBlending,
        new THREE.Vector3(x, y + .1, z),
        new THREE.Vector3(Math.cos(angle) * speed * .62, 2.4 + Math.random() * 7.5, Math.sin(angle) * speed * .62),
        .38 + Math.random() * .5, .07, .018, 1, 9.8, .2);
    }
    for (let ringIndex = 0; ringIndex < 2; ringIndex++) {
      const wave=getRing(),shockwave=wave.mesh;
      shockwave.rotation.x=-Math.PI/2;shockwave.position.set(x,floor+.03+ringIndex*.02,z);shockwave.scale.setScalar(1);
      shockwave.material.opacity=ringIndex ? .22 : .38;
      Object.assign(wave,{age:0,life:.5+ringIndex*.16,opacity:ringIndex ? .22 : .38});
    }
    const soot=getScorch(),scorch=soot.mesh;
    scorch.rotation.set(-Math.PI/2,0,Math.random()*Math.PI*2);
    scorch.position.set(x,floor+.012,z);scorch.scale.setScalar(3.4+Math.random()*.9);
    scorch.material.opacity=.8;Object.assign(soot,{age:0,life:26});
  }

  function makeMesh(kind) {
    const group = new THREE.Group();
    if (kind === 'rocket') {
      const motor = new THREE.Mesh(new THREE.CylinderGeometry(.026, .026, .30, 14), materials.rocket);
      motor.rotation.x = Math.PI / 2;
      motor.position.z = .12;
      group.add(motor);
      const warhead = new THREE.Mesh(new THREE.ConeGeometry(.060, .18, 16), materials.rocket);
      warhead.rotation.x = -Math.PI / 2;
      warhead.position.z = -.12;
      group.add(warhead);
      const band = new THREE.Mesh(new THREE.TorusGeometry(.058, .004, 6, 16), new THREE.MeshStandardMaterial({
        color: 0xd8d4c4, roughness: .5, metalness: .3,
      }));
      band.position.z = -.035;
      group.add(band);
      for (let i = 0; i < 4; i++) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(.006, .050, .060), materials.rocket);
        const angle = i * Math.PI / 2;
        fin.position.set(Math.cos(angle) * .030, Math.sin(angle) * .030, .245);
        fin.rotation.z = angle;
        group.add(fin);
      }
      group.traverse(part => { if (part.isMesh) part.castShadow = true; });
      return group;
    }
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

  function throwable(kind, origin, direction, owner = 0, options = {}) {
    if (!TYPES[kind]) return null;
    const rocket = kind === 'rocket';
    const projectile=projectilePools[kind](),mesh=projectile.mesh;
    mesh.position.copy(origin);mesh.rotation.set(0,0,0);
    projectile.velocity.copy(direction).normalize().multiplyScalar(options.speed ?? TYPES[kind].speed);
    // A stronger arc lets a high-explosive throw clear the first container row.
    // The rocket leaves the tube already on its sight line.
    if (!rocket) projectile.velocity.y+=2.8;
    projectile.position.copy(origin);
    Object.assign(projectile,{
      fuse:options.fuse ?? TYPES[kind].fuse,age:0,owner,exploded:false,bounceAt:-1,
      radius:TYPES[kind].radius ?? 6, damage:TYPES[kind].damage ?? 120,
      rocket,
      spin:rocket ? new THREE.Vector3() : new THREE.Vector3((Math.random()-.5)*14,(Math.random()-.5)*8,(Math.random()-.5)*14),
    });
    if (rocket) {
      // Point the projectile mesh down the flight path.
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), projectile.velocity.clone().normalize());
    }
    return projectile;
  }

  function spawnSmoke(position) {
    const cloud=getSmoke(),group=cloud.group;group.position.copy(position);
    for(let i=0;i<cloud.sprites.length;i++) {
      const sprite=cloud.sprites[i],angle=i/7*Math.PI*2;
      sprite.position.set(Math.cos(angle)*.35,.3+Math.random()*.5,Math.sin(angle)*.35);
      sprite.scale.setScalar(1.1+Math.random()*.6);sprite.material.opacity=0;
    }
    Object.assign(cloud,{x:position.x,y:position.y+.55,z:position.z,radius:.4,until:performance.now()/1000+12,started:performance.now()/1000});
    return cloud;
  }

  function detonate(projectile) {
    if (projectile.exploded) return;
    projectile.exploded = true;
    projectile.mesh.visible=false;
    const { x, y, z } = projectile.position;
    if (projectile.kind === 'rocket') {
      fragBlast(projectile.position);
      onExplode?.('rocket', x, Math.max(.4, y), z, projectile.owner);
      return;
    }
    if (projectile.kind === 'smoke') {
      spawnSmoke(projectile.position);
      onExplode?.('smoke', x, y, z, projectile.owner);
      return;
    }
    if (projectile.kind === 'flash') {
      const effect=getFlash(),ball=effect.mesh;
      ball.position.set(x,Math.max(.35,y),z);ball.scale.setScalar(1);
      Object.assign(effect,{age:0,life:.35,growth:8});
      onFlash?.(x, Math.max(.35, y), z, projectile.owner);
      return;
    }
    fragBlast(projectile.position);
    onExplode?.('frag', x, Math.max(.4, y), z, projectile.owner);
  }

  const bouncePoint = new THREE.Vector3();
  const bounceNormal = new THREE.Vector3();
  const bounceTangent = new THREE.Vector3();
  const bounceDelta = new THREE.Vector3();

  // A small metal-on-steel spark and dust kick sells the ricochet without a
  // full impact effect. The particle pool recycles these like every other FX.
  function bounceFx(position, speed) {
    const sparks = speed > 7 ? 6 : 3;
    for (let i = 0; i < sparks; i++) {
      const angle = Math.random() * Math.PI * 2;
      const velocity = speed * .18 + .6 + Math.random() * 2.2;
      particle(fireMap, i % 2 ? 0xffd28a : 0xff9a4a, THREE.AdditiveBlending,
        position.clone().add(new THREE.Vector3((Math.random() - .5) * .07, (Math.random() - .5) * .07, (Math.random() - .5) * .07)),
        new THREE.Vector3(Math.cos(angle) * velocity, .35 + Math.random() * 1.9, Math.sin(angle) * velocity),
        .16 + Math.random() * .18, .028, .006, .95, 7.5, .55);
    }
    if (speed > 3.5) {
      particle(smokeMap, 0x9e988b, THREE.NormalBlending, position.clone(),
        new THREE.Vector3(0, .35, 0), .42, .10, .5, .30, 1.4, 1.1);
    }
  }

  function collideProjectile(p, half, dt) {
    if (p.rocket) {
      // Contact fuse: the first solid surface or the deck ends the flight.
      if (p.position.y < half && !belowDeck?.(p.position.x,p.position.z)) { p.position.y = half; detonate(p); return; }
      for (const box of obstacles) {
        if (box.projectiles === false) continue;
        bouncePoint.set(
          THREE.MathUtils.clamp(p.position.x, box.min.x, box.max.x),
          THREE.MathUtils.clamp(p.position.y, box.min.y, box.max.y),
          THREE.MathUtils.clamp(p.position.z, box.min.z, box.max.z),
        );
        if (p.position.distanceToSquared(bouncePoint) <= half * half) {
          detonate(p);
          return;
        }
      }
      return;
    }
    let speedBefore = p.velocity.length();
    if (p.position.y < half && !belowDeck?.(p.position.x,p.position.z)) {
      p.position.y = half;
      if (p.velocity.y < -2.4) {
        bounceFx(p.position, speedBefore);
        if (p.age - (p.bounceAt ?? -1) > .12) {
          p.bounceAt = p.age;
          onBounce?.(p.position.x, p.position.y, p.position.z, p.kind);
        }
      }
      p.velocity.y = Math.abs(p.velocity.y) * .38;
      p.velocity.x *= .72;
      p.velocity.z *= .72;
      p.spin.multiplyScalar(.62);
      speedBefore = p.velocity.length();
    }
    // Sphere-vs-AABB so grenades ricochet off containers, rails and crates
    // instead of exploding on contact. Thin chain-link runs opt out below so a
    // visible gap in the fence is a real gap for a thrown grenade.
    for (const box of obstacles) {
      if (box.projectiles === false) continue;
      bouncePoint.set(
        THREE.MathUtils.clamp(p.position.x, box.min.x, box.max.x),
        THREE.MathUtils.clamp(p.position.y, box.min.y, box.max.y),
        THREE.MathUtils.clamp(p.position.z, box.min.z, box.max.z),
      );
      bounceDelta.subVectors(p.position, bouncePoint);
      const distanceSq = bounceDelta.lengthSq();
      if (distanceSq > half * half) continue;
      let contact = true;
      if (distanceSq > 1e-10) {
        bounceNormal.copy(bounceDelta).multiplyScalar(1 / Math.sqrt(distanceSq));
        p.position.copy(bouncePoint).addScaledVector(bounceNormal, half);
      } else {
        // The centre finished inside the box: push out through the nearest face.
        const west = p.position.x - box.min.x, east = box.max.x - p.position.x;
        const down = p.position.y - box.min.y, up = box.max.y - p.position.y;
        const north = p.position.z - box.min.z, south = box.max.z - p.position.z;
        const least = Math.min(west, east, down, up, north, south);
        if (least === west) { p.position.x = box.min.x - half; bounceNormal.set(-1, 0, 0); }
        else if (least === east) { p.position.x = box.max.x + half; bounceNormal.set(1, 0, 0); }
        else if (least === down) { p.position.y = box.min.y - half; bounceNormal.set(0, -1, 0); }
        else if (least === up) { p.position.y = box.max.y + half; bounceNormal.set(0, 1, 0); }
        else if (least === north) { p.position.z = box.min.z - half; bounceNormal.set(0, 0, -1); }
        else { p.position.z = box.max.z + half; bounceNormal.set(0, 0, 1); }
      }
      const normalSpeed = p.velocity.dot(bounceNormal);
      if (normalSpeed < 0) {
        p.velocity.addScaledVector(bounceNormal, -1.55 * normalSpeed);
        const outSpeed = p.velocity.dot(bounceNormal);
        bounceTangent.copy(p.velocity).addScaledVector(bounceNormal, -outSpeed).multiplyScalar(.78);
        p.velocity.copy(bounceTangent).addScaledVector(bounceNormal, outSpeed);
      }
      const impactSpeed = Math.abs(normalSpeed);
      if (impactSpeed > 2.2) {
        bounceFx(p.position, impactSpeed);
        if (p.age - (p.bounceAt ?? -1) > .12) {
          p.bounceAt = p.age;
          onBounce?.(p.position.x, p.position.y, p.position.z, p.kind);
        }
      }
      p.spin.multiplyScalar(.55);
      p.spin.x += (Math.random() - .5) * 2.5;
      p.spin.z += (Math.random() - .5) * 2.5;
      break;
    }
  }

  function update(dt, now = performance.now() / 1000) {
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      p.age += dt;
      p.fuse -= dt;
      const half = .075;
      // Substep the flight so a 21 m/s throw cannot tunnel through a thin rail
      // between two 60 Hz frames.
      const steps = Math.min(8, Math.max(1, Math.ceil(p.velocity.length() * dt / .06)));
      const stepDt = dt / steps;
      for (let step = 0; step < steps; step++) {
        p.velocity.y -= gravity * stepDt;
        p.position.addScaledVector(p.velocity, stepDt);
        collideProjectile(p, half, stepDt);
        if (p.exploded) break;
        if (p.rocket && onRocketProximity?.(p.position.x, p.position.y, p.position.z, p.owner)) {
          detonate(p);
          break;
        }
      }
      if (p.exploded) {
        projectiles.splice(i, 1);
        continue;
      }
      p.mesh.position.copy(p.position);
      p.mesh.rotation.x += p.spin.x * dt;
      p.mesh.rotation.y += p.spin.y * dt;
      p.mesh.rotation.z += p.spin.z * dt;
      p.spin.multiplyScalar(Math.max(0, 1 - 1.6 * dt));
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
        cloud.group.visible=false;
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
        effect.mesh.visible=false;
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
        p.sprite.visible=false;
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
        shockwave.mesh.visible=false;
        rings.splice(i, 1);
      }
    }
    for (let i = lights.length - 1; i >= 0; i--) {
      const flash = lights[i];
      flash.age += dt;
      const t = Math.min(1, flash.age / flash.life);
      flash.light.intensity = flash.power * (1 - t) ** 2.4;
      if (t >= 1) {
        flash.light.intensity=0;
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
        scorch.mesh.visible=false;
        scorches.splice(i, 1);
      }
    }
  }

  function clear() {
    for(const list of [projectiles,smokes,effects,particles,rings,scorches]) {
      for(const item of list)(item.mesh ?? item.group ?? item.sprite).visible=false;
      list.length=0;
    }
    for(const item of lights)item.light.intensity=0;
    lights.length=0;
  }
  function warm() {
    // The registry draws all pooled objects, including every particle/flash variant.
    // Exercise fire/additive sprite materials before the registry's actual draw.
    fragBlast(new THREE.Vector3(0,-30,0));
    spawnSmoke(new THREE.Vector3(0,-30,0));
    const effect=getFlash();Object.assign(effect,{age:0,life:.35,growth:8});
  }
  function dispose() {
    clear();scene.remove(root);
    const geometries=new Set(),materials=new Set(),textures=new Set();
    root.traverse(node=>{
      if(node.geometry)geometries.add(node.geometry);
      for(const mat of node.material ? (Array.isArray(node.material)?node.material:[node.material]) : []) {
        materials.add(mat);for(const value of Object.values(mat))if(value?.isTexture)textures.add(value);
      }
    });
    for(const resource of [...geometries,...materials,...textures])resource.dispose();
  }

  return {
    throwable, update, clear, warm, dispose, root, spawnSmoke,
    limits:{particles:192,smokes:6,explosions:4,rings:6,scorches:8,projectiles:72},
    labels: Object.fromEntries(Object.entries(TYPES).map(([id, type]) => [id, type.label])),
    get smokes() { return smokes; },
    get projectilePositions() { return projectiles.map(p => ({ kind: p.kind, x: p.position.x, y: p.position.y, z: p.position.z, fuse: p.fuse })); },
    get count() { return projectiles.length; },
    get playerCount() { return projectiles.filter(p=>p.owner===0).length; },
  };
}
