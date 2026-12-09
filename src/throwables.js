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
    color:0xe9c9a0,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,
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
    let floor = 0;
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

  // A frag blast is layered like a real one: a short hot core, a dirty smoke
  // column, dust pushed out along the deck, sparks, a ground shockwave and soot.
  function fragBlast(position) {
    const x = position.x, z = position.z;
    const floor = groundBelow(x, z, position.y);
    const y = Math.max(floor + .15, position.y);
    const centre = new THREE.Vector3(x, y, z);
    const flash=getLight(),light=flash.light;
    light.position.set(x,y+.55,z);
    Object.assign(flash,{age:0,life:.52,power:190});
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
    const wave=getRing(),shockwave=wave.mesh;
    shockwave.rotation.x=-Math.PI/2;shockwave.position.set(x,floor+.03,z);shockwave.scale.setScalar(1);
    shockwave.material.opacity=.32;Object.assign(wave,{age:0,life:.5,opacity:.32});
    const soot=getScorch(),scorch=soot.mesh;
    scorch.rotation.set(-Math.PI/2,0,Math.random()*Math.PI*2);
    scorch.position.set(x,floor+.012,z);scorch.scale.setScalar(2.7+Math.random()*.7);
    scorch.material.opacity=.75;Object.assign(soot,{age:0,life:24});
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
    const projectile=projectilePools[kind](),mesh=projectile.mesh;
    mesh.position.copy(origin);mesh.rotation.set(0,0,0);
    projectile.velocity.copy(direction).normalize().multiplyScalar(TYPES[kind].speed);
    projectile.velocity.y+=2.2;projectile.position.copy(origin);
    Object.assign(projectile,{fuse:TYPES[kind].fuse,age:0,owner,exploded:false,bounceAt:-1});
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
    throwable, update, clear, warm, dispose, root,
    limits:{particles:192,smokes:6,explosions:4,rings:6,scorches:8,projectiles:72},
    labels: Object.fromEntries(Object.entries(TYPES).map(([id, type]) => [id, type.label])),
    get smokes() { return smokes; },
    get count() { return projectiles.length; },
    get playerCount() { return projectiles.filter(p=>p.owner===0).length; },
  };
}
