import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js';
import * as THREE from 'three';
import { updateSurfaceNormals } from './surface-normals.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createFieldWatch } from './field-watch.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm } from './dock-materials.js';

function texture(canvas, color = false) {
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  return map;
}

export async function sleeveMaterial() {
  const loader = new THREE.TextureLoader();
  const normalMap = await loader.loadAsync('/materials/field-ripstop-normal.webp');
  normalMap.anisotropy = 8;
  return new THREE.MeshStandardMaterial({
    color:0x1c1e21, normalMap, normalScale: new THREE.Vector2(.52,.52), roughness:.94,
  });
}

// A tileable cellular height field gives molded rubber and leather shallow, irregular pores.
let grainMap;
export function surfaceGrain() {
  if (grainMap) return grainMap;
  const size = 128, cells = 16;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const pixels = ctx.createImageData(size, size);
  const centers = Array.from({length: cells * cells}, (_, i) => [
    .18 + .64 * fbm(i * 3.7, 11.3), .18 + .64 * fbm(5.7, i * 4.1)
  ]);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x * cells / size, v = y * cells / size;
    let nearest = Infinity, second = Infinity;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = Math.floor(u) + i, cy = Math.floor(v) + j;
      const center = centers[((cy + cells) % cells) * cells + (cx + cells) % cells];
      const d = (cx + center[0] - u) ** 2 + (cy + center[1] - v) ** 2;
      if (d < nearest) { second = nearest; nearest = d; }
      else if (d < second) second = d;
    }
    const h = 154 + 80 * THREE.MathUtils.smoothstep(second - nearest, 0, .60);
    pixels.data.set([h, h, h, 255], (y * size + x) * 4);
  }
  ctx.putImageData(pixels, 0, 0);
  grainMap = texture(canvas);
  grainMap.repeat.set(3, 3);
  return grainMap;
}

// UV runs from the base to the fingertip. The back of each finger is
// centred at u=.25, with a suede panel wrapping around the pad.
function fingerFabric() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const pixels = ctx.createImageData(256,512);
  for (let y=0;y<512;y++) for (let x=0;x<256;x++) {
    const back = Math.sin(x*Math.PI/128);
    const t = y/512;
    const suede = back < -.12 || t > .69 + .065*back;
    const twill = Math.sin((x+y)*1.57)*Math.cos((x-y)*.78);
    const nap = fbm(x*.47,y*.47)-.5;
    const v = (suede ? 58+38*nap : 77+17*twill+25*nap)
      * (.72+.28*Math.abs(back)) * (.78+.22*THREE.MathUtils.smoothstep(t,0,.19));
    pixels.data.set(suede ? [v-3,v-6,v-10,255] : [v+29,v+10,v-13,255],(256*y+x)*4);
  }
  ctx.putImageData(pixels,0,0);
  // Curved double seam around the soft reinforcement, with recessed thread.
  for (const path of ['M 5 6 L 5 348 Q 64 420 123 348 L 123 6',
    'M 18 45 Q 64 25 110 45 L 107 139 Q 64 164 21 139 Z']) {
    const edge = new Path2D(path);
    ctx.setLineDash([]);
    ctx.strokeStyle='#292921';
    ctx.lineWidth=5;
    ctx.stroke(edge);
    ctx.setLineDash([6,5]);
    ctx.strokeStyle='#756c58';
    ctx.lineWidth=1.6;
    ctx.stroke(edge);
  }
  const map=texture(canvas,true), bumpMap=texture(canvas);
  map.flipY=bumpMap.flipY=false;
  map.wrapT=bumpMap.wrapT=THREE.ClampToEdgeWrapping;
  return new THREE.MeshPhysicalMaterial({map,bumpMap,bumpScale:.00022,
    vertexColors:true,roughness:.97,specularIntensity:.22});
}

// One continuous coyote-brown glove panel. Its seams, flex channels and
// abrasion patches follow the shell UVs through the thumb web.
function tacticalPanel() {
  const canvas=document.createElement('canvas');
  canvas.width=768;
  canvas.height=512;
  const ctx=canvas.getContext('2d');
  const stitch=(path,color)=>{
    const outline=new Path2D(path);
    ctx.fillStyle=color;
    ctx.fill(outline);
    ctx.setLineDash([]);
    ctx.strokeStyle='#302a22';
    ctx.lineWidth=6;
    ctx.stroke(outline);
    ctx.setLineDash([7,5]);
    ctx.lineWidth=2;
    ctx.strokeStyle='#b99b6c';
    ctx.stroke(outline);
  };
  ctx.fillStyle='#655940';
  ctx.fillRect(0,0,768,512);
  stitch('M 0 0 H 180 Q 118 235 211 512 H 0 Z','#463e33');
  stitch('M 768 0 H 651 Q 590 250 662 512 H 768 Z','#403b31');
  stitch('M 282 108 Q 336 139 413 102 L 478 78 Q 522 220 473 415 L 367 383 Q 329 376 278 405 Q 222 239 282 108 Z','#534832');
  stitch('M 443 113 Q 486 74 535 94 Q 573 208 541 395 Q 496 427 443 389 Q 462 245 443 113 Z','#423b2e');
  ctx.setLineDash([]);
  ctx.lineCap='round';
  for(let i=0;i<4;i++) {
    const y=142+i*71;
    for(let j=-1;j<=1;j++) {
      ctx.strokeStyle='#24241e';
      ctx.lineWidth=12;
      ctx.beginPath();
      ctx.moveTo(475,y+j*15);
      ctx.quadraticCurveTo(498,y+9+j*15,523,y+j*15);
      ctx.stroke();
    }
  }
  for(let y=162;y<355;y+=19) for(let x=308;x<415;x+=20) {
    ctx.fillStyle='#352f25';
    ctx.beginPath();
    ctx.arc(x+(y%2)*9,y,3,0,Math.PI*2);
    ctx.fill();
  }
  const pixels=ctx.getImageData(0,0,768,512);
  for(let y=0;y<512;y++) for(let x=0;x<768;x++) {
    const n=(x+768*y)*4;
    const grain=13*Math.cos((x+y)*1.57)*Math.sin((x-y)*.78)+5*Math.sin(x*35+y*71);
    for(let c=0;c<3;c++) pixels.data[n+c]+=grain;
  }
  ctx.putImageData(pixels,0,0);
  const map=texture(canvas,true), bumpMap=texture(canvas);
  map.flipY=bumpMap.flipY=false;
  return new THREE.MeshPhysicalMaterial({map,bumpMap,bumpScale:.00038,
    roughness:.94,specularIntensity:.24,vertexColors:true});
}

let finishes;
function gloveFinishes() {
  if (finishes) return finishes;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const pixels = ctx.createImageData(128,128);
  for (let y=0; y<128; y++) for (let x=0; x<128; x++) {
    const i = (y*128+x)*4;
    const twill = Math.cos((x+y)*Math.PI/4) * Math.sin((x-y)*Math.PI/2);
    const v = 155 + 42*twill + 32*(fbm(x*.64,y*.64)-.5);
    pixels.data.set([v,v,v,255],i);
  }
  ctx.putImageData(pixels,0,0);
  const weave = texture(canvas);
  const dye = texture(canvas,true);
  dye.repeat.set(2,2);
  const grain = surfaceGrain();
  finishes = {
    fingers: fingerFabric(),
    palm: tacticalPanel(),
    textile: new THREE.MeshPhysicalMaterial({color:0x777566, map:dye, bumpMap:weave, bumpScale:.00018,
      roughness:.92, sheen:.16, sheenColor:0x908b79, sheenRoughness:.9}),
    leather: new THREE.MeshStandardMaterial({color:0x443e34, roughness:.92, bumpMap:grain, bumpScale:.00018}),
    armor: new THREE.MeshStandardMaterial({color:0x373831, roughness:.87, bumpMap:grain, bumpScale:.00011}),
    thread: new THREE.MeshStandardMaterial({color:0x93876c, roughness:.94}),
  };
  return finishes;
}

const leftWrist = [-.026,-.058,-.263];
const rightWrist = [.028,-.098,.072];
const rightDigits = [
  [[.025,-.014,.036],[.030,-.016,.010],[.030,-.019,-.014],[.020,-.020,-.032],[.003,-.016,-.034]],
  [[.025,-.032,.036],[.032,-.035,.010],[.033,-.038,-.016],[.024,-.040,-.036],[.002,-.042,-.041],[-.014,-.042,-.034]],
  [[.025,-.050,.035],[.032,-.053,.008],[.032,-.056,-.016],[.024,-.058,-.034],[.002,-.060,-.039],[-.012,-.060,-.032]],
  [[.023,-.068,.034],[.030,-.070,.008],[.030,-.072,-.014],[.022,-.074,-.030],[.002,-.074,-.034],[-.010,-.072,-.026]],
  [[-.011,-.047,.043],[-.025,-.032,.032],[-.031,-.022,.014],[-.030,-.021,-.007],[-.025,-.026,-.024]],
];
const leftDigits = [
  [[.015,-.023,-.370],[.031,-.010,-.371],[.036,.012,-.373],[.029,.027,-.374],[.014,.034,-.375]],
  [[.016,-.022,-.352],[.033,-.008,-.353],[.036,.014,-.354],[.028,.030,-.355],[.010,.036,-.356]],
  [[.015,-.022,-.334],[.031,-.009,-.335],[.035,.011,-.336],[.028,.028,-.337],[.013,.033,-.338]],
  [[.012,-.023,-.318],[.028,-.012,-.319],[.033,.006,-.320],[.029,.020,-.321],[.018,.028,-.322]],
  [[-.012,-.025,-.317],[-.028,-.017,-.331],[-.037,-.003,-.346],[-.037,.013,-.358],[-.031,.022,-.373]],
];

// Blend the palm, thumb web, heel and knuckle roots into one glove shell.
// Dimensions here are millimetres in hand-local space. Bake once per side.
// Relaxed left hand, with the fingertips following a shallow arc.
const guardDigits = [
  [[.022,-.021,-.363],[.026,-.017,-.387],[.029,-.019,-.408],[.029,-.031,-.422],[.029,-.043,-.429]],
  [[.005,-.021,-.370],[.006,-.016,-.395],[.007,-.018,-.417],[.007,-.031,-.431],[.007,-.045,-.437]],
  [[-.012,-.022,-.367],[-.014,-.017,-.390],[-.016,-.021,-.411],[-.017,-.030,-.426],[-.015,-.047,-.430]],
  [[-.027,-.024,-.357],[-.031,-.021,-.377],[-.034,-.025,-.393],[-.036,-.034,-.405],[-.032,-.048,-.407]],
  [[.014,-.030,-.320],[.031,-.037,-.335],[.045,-.046,-.351],[.054,-.051,-.368],[.056,-.052,-.383]],
];

function buildPalm(skin, left, finish, digits) {
  const center = left ? [0,-22,-340] : [2,-48,44];
  const lobes = left ? [
    [0,-21,-345,32,18,42], [-5,-29,-316,30,21,28],
    [-18,-21,-333,17,17,29], [-26,-13,-337,12,14,20],
    [16,-19,-345,17,15,36],
  ] : [
    [2,-47,43,31,42,19], [10,-73,51,30,25,22],
    [-14,-45,41,19,30,18], [-22,-32,32,13,16,15],
    [20,-43,36,17,37,16],
  ];
  for (const [base,next] of digits.slice(0,4)) {
    const at = base.map((v,k)=>1000*(v*.53+next[k]*.47));
    lobes.push([...at,...(left ? [13,14,10] : [12,11,15])]);
  }
  const size=44, half=62;
  const field=new MarchingCubes(size,finish,false,false,20000);
  field.isolation=0;
  field.field.fill(-20);
  for (const [x,y,z,w,h,d] of lobes) {
    // Evaluate only the local volume surrounding each ellipsoid.
    const grid=(v,k)=>size*.5*(1+(v-center[k])/half);
    const start=(v,r,k)=>Math.max(0,Math.floor(grid(v-r-9,k)));
    const end=(v,r,k)=>Math.min(size-1,Math.ceil(grid(v+r+9,k)));
    const xmax=end(x,w,0), ymax=end(y,h,1), zmax=end(z,d,2);
    const scale=Math.min(w,h,d);
    for(let k=start(z,d,2);k<=zmax;k++) for(let j=start(y,h,1);j<=ymax;j++) {
      const yz=((j*2*half/size-half+center[1]-y)/h)**2+((k*2*half/size-half+center[2]-z)/d)**2;
      for(let i=start(x,w,0);i<=xmax;i++) {
        const index=i+size*(j+size*k);
        const distance=scale*(1-Math.sqrt(yz+((i*2*half/size-half+center[0]-x)/w)**2));
        const old=field.field[index];
        const blend=Math.max(0,1-Math.abs(old-distance)/7);
        field.field[index]=Math.max(old,distance)+1.75*blend*blend;
      }
    }
  }
  field.update();
  const geometry=new THREE.BufferGeometry();
  for (const key of ['position','normal']) {
    geometry.setAttribute(key,new THREE.BufferAttribute(field.geometry.attributes[key].array.slice(0,field.count*3),3));
  }
  field.geometry.dispose();
  const pos=geometry.attributes.position;
  const uv=new THREE.Float32BufferAttribute(pos.count*2,2);
  const tint=new THREE.Float32BufferAttribute(pos.count*3,3);
  for(let i=0;i<pos.count;i++) {
    const x=pos.getX(i)*half, y=pos.getY(i)*half, z=pos.getZ(i)*half;
    pos.setXYZ(i,(x+center[0])*.001,(y+center[1])*.001,(z+center[2])*.001);
    const v=left ? z : y, depth=left ? -y : z;
    // Wrap the weave around the palm rather than projecting through its sides.
    let angle=.5+Math.atan2(x/33,depth/21)/(2*Math.PI);
    if (i%3) {
      const first=uv.getX(i-i%3);
      angle+=Math.round(first-angle);
    }
    uv.setXY(i,angle,.5+(left ? v : -v)/120);
    const shade=1-.20*THREE.MathUtils.smoothstep(x,15,34)-.12*THREE.MathUtils.smoothstep(-x,16,30);
    tint.setXYZ(i,shade,shade,shade);
  }
  geometry.normalizeNormals();
  geometry.setAttribute('uv',uv);
  geometry.setAttribute('color',tint);
  skin.add(new THREE.Mesh(geometry,finish));
}

export function createGlove(side, guard = false) {
  const left = side === 'left';
  const root = new THREE.Group();
  const skin = new THREE.Group();
  const digits = guard ? guardDigits : left ? leftDigits : rightDigits;
  const wrist = guard ? new THREE.Vector3(0,-.023,-.290) : new THREE.Vector3(...(left ? leftWrist : rightWrist));
  skin.position.copy(wrist).negate();
  root.add(skin);
  const {palm,fingers} = gloveFinishes();
  buildPalm(skin,left,palm,digits);
  const palmPoint = new THREE.Vector3(...(left ? [0,-.020,-.345] : [.002,-.048,.044])).sub(wrist);
  const palmHeel = new THREE.Vector3(...(left ? [-.004,-.028,-.319] : [.008,-.069,.049])).sub(wrist);
  const curves = digits.map((row,i) => {
    const rest = row.map(p => new THREE.Vector3(...p));
    const joints = rest.map(p=>p.clone());
    const lengths = rest.map((p,j)=>j ? p.distanceTo(rest[j-1]) : 0);
    const surface = createSurface(skin,57,24,()=>1,fingers);
    const radius = [.0092,.0096,.009,.008,.0118][i];
    const profile = new Float32Array(surface.positions.count*2);
    const colors = surface.geometry.attributes.color;
    // Bake the glove profile once. Only the centreline moves during animation.
    for (let j=0;j<surface.rings;j++) for (let k=0;k<=surface.sides;k++) {
      const t=Math.min(1,j/48), a=k*2*Math.PI/surface.sides;
      const x=Math.cos(a), y=Math.sin(a);
      const bend=t+.014*x+.008*Math.sin(i*2+a*2);
      const crease=(at,w)=>Math.exp(-(((bend-at)/w)**2));
      const folds=crease(.35,.016)+.65*crease(.405,.012)+.85*crease(.672,.016);
      const joint=crease(.375,.09)+.7*crease(.65,.075);
      const cap=Math.cos(Math.max(0,j-48)*Math.PI/16);
      const rootBlend=1+(i===4 ? .36 : .07)*(1-THREE.MathUtils.smoothstep(t,0,.35));
      const baseCap=Math.sqrt(1-Math.max(0,1-t/.115)**2);
      const r=radius*(1.04-.22*t+.085*joint-.075*folds+.045*crease(.91,.12))*cap*rootBlend*baseCap;
      const n=j*surface.columns+k;
      profile[2*n]=r*x*(1+.13*y*y);
      profile[2*n+1]=r*y*(.91+.12*x*x+.06*joint-.08*Math.max(0,-y));
      const shade=(1-.36*folds)*(.78+.22*y*y);
      colors.setXYZ(n,shade,shade,shade);
    }
    return {rest,joints,lengths,surface,profile,radius};
  });
  let lastOpen = -1, lastTrigger = -1;
  const contactProbe=new THREE.Vector3(),contactGradient=new THREE.Vector3();
  const segment=new THREE.Vector3(), previousTangent=new THREE.Vector3();
  const turn=new THREE.Quaternion();
  function pose(open=0, trigger=0, contact=null) {
    if (Math.abs(open-lastOpen)<.004 && Math.abs(trigger-lastTrigger)<.004 && !contact) return;
    lastOpen=open; lastTrigger=trigger;
    // Each digit answers the grip release a little differently; the same fan on all four
    // fingers was the other half of why the hand read as a rigid clamp.
    curves.forEach(({rest,joints,lengths,surface,profile,radius}, digit) => {
      const spread = [1, 1.08, 1.02, .88, .86][digit];
      joints.forEach((p,i) => {
        if (!i) return p.copy(rest[0]);
        segment.subVectors(rest[i],rest[i-1]);
        if (left) {
          const angle = digit===4 ? .14*i : -(.13+.34*(i-1));
          segment.applyAxisAngle(fingerPlane,angle*spread*open);
        } else if (digit===0) segment.applyAxisAngle(reference,.048*i*trigger);
        p.copy(joints[i-1]).add(segment);
      });
      // Adapt the upstream contact-distance constraint to this glove's curve controls.
      // Preserve the local stitched glove rather than importing a second hand skeleton.
      if(contact)for(let k=1;k<joints.length;k++){
        const p=joints[k], d=contact(p)-radius;
        if(d<0 && d>-.025){
          const e=.0005;
          contactGradient.set(
            contact(contactProbe.copy(p).add(new THREE.Vector3(e,0,0)))-contact(contactProbe.copy(p).add(new THREE.Vector3(-e,0,0))),
            contact(contactProbe.copy(p).add(new THREE.Vector3(0,e,0)))-contact(contactProbe.copy(p).add(new THREE.Vector3(0,-e,0))),
            contact(contactProbe.copy(p).add(new THREE.Vector3(0,0,e)))-contact(contactProbe.copy(p).add(new THREE.Vector3(0,0,-e))));
          if(contactGradient.lengthSq()>1e-12)p.addScaledVector(contactGradient.normalize(),Math.min(.004,-d));
        }
        p.sub(joints[k-1]).setLength(lengths[k]).add(joints[k-1]);
      }
      for (let j=0;j<surface.rings;j++) {
        const t = Math.min(1,j/48);
        // Quadratic spline between bone midpoints keeps the bend inside
        // the joint envelope. Position and tangent use the same curve.
        const s=t*(joints.length-1), b=Math.round(s);
        const a=joints[Math.max(0,b-1)], mid=joints[b], c=joints[Math.min(joints.length-1,b+1)];
        const u=s-b+.5;
        const wa=.5*(1-u)**2, wc=.5*u*u;
        ringCenter.copy(mid).multiplyScalar(1-wa-wc).addScaledVector(a,wa).addScaledVector(c,wc);
        tangent.subVectors(mid,a).multiplyScalar(1-u).addScaledVector(segment.subVectors(c,mid),u).normalize();
        if (b===0) ringCenter.lerpVectors(mid,c,s-.28*(1-2*s)**2);
        if (b===joints.length-1) ringCenter.lerpVectors(mid,a,b-s);
        const cap = Math.max(0,j-48)*Math.PI/16;
        ringCenter.addScaledVector(tangent,Math.sin(cap)*radius*.68);
        if (!j) {
          const plane=left ? fingerPlane : reference;
          axis.copy(plane).addScaledVector(tangent,-plane.dot(tangent)).normalize();
          if (digit===4) axis.negate();
        } else axis.applyQuaternion(turn.setFromUnitVectors(previousTangent,tangent));
        previousTangent.copy(tangent);
        second.crossVectors(tangent,axis);
        for (let k=0;k<surface.columns;k++) {
          const n=j*surface.columns+k;
          vertex.copy(ringCenter).addScaledVector(axis,profile[2*n]).addScaledVector(second,profile[2*n+1]);
          surface.positions.setXYZ(n,vertex.x,vertex.y,vertex.z);
        }
      }
      invalidate(surface);
      updateSurfaceNormals(surface);
      segment.subVectors(joints[0],joints[1]).normalize();
      for (let k=0;k<surface.columns;k++) surface.normals.setXYZ(k,segment.x,segment.y,segment.z);
      for (let k=surface.positions.count-surface.columns;k<surface.positions.count;k++)
        surface.normals.setXYZ(k,tangent.x,tangent.y,tangent.z);
    });
  }
  pose();
  return {root,wrist,pose,palmHeel,palmPoint};
}

const fingerPlane = new THREE.Vector3(0,0,1);

// Each piece is a continuous surface sampled around a curved centerline.
function createSurface(root, rings, sides, shade, finish) {
  const columns = sides + 1;
  const positions = new THREE.Float32BufferAttribute(rings * columns * 3, 3);
  const normals = new THREE.Float32BufferAttribute(rings * columns * 3, 3);
  const uv = new THREE.Float32BufferAttribute(rings * columns * 2, 2);
  const colors = new THREE.Float32BufferAttribute(rings * columns * 3, 3);
  positions.setUsage(THREE.DynamicDrawUsage);
  normals.setUsage(THREE.DynamicDrawUsage);
  const indices = [], color = new THREE.Color();
  for (let ring = 0; ring < rings; ring++) {
    for (let side = 0; side < columns; side++) {
      const vertex = ring * columns + side;
      const u = side / sides, t = ring / (rings - 1);
      uv.setXY(vertex, u, t);
      color.setScalar(shade(u, t));
      colors.setXYZ(vertex, color.r * .92, color.g, color.b * .95);
      if (ring === rings - 1 || side === sides) continue;
      indices.push(vertex, vertex + 1, vertex + columns, vertex + columns, vertex + 1, vertex + columns + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position', positions);
  geometry.setAttribute('normal', normals);
  geometry.setAttribute('uv', uv);
  geometry.setAttribute('color', colors);
  const mesh = new THREE.Mesh(geometry, finish);
  mesh.frustumCulled = false;
  root.add(mesh);
  return { rings, sides, columns, positions, normals, geometry, mesh };
}


const ringCenter = new THREE.Vector3(), tangent = new THREE.Vector3();
const axis = new THREE.Vector3(), second = new THREE.Vector3();
const normal = new THREE.Vector3(), vertex = new THREE.Vector3();
const reference = new THREE.Vector3(0, 1, 0);

function setRing(surface, ring, center, direction, width, thick, referenceAxis) {
  axis.copy(referenceAxis).addScaledVector(direction, -referenceAxis.dot(direction)).normalize();
  second.crossVectors(direction, axis).normalize();
  for (let i = 0; i <= surface.sides; i++) {
    const angle = Math.PI * 2 * i / surface.sides;
    const x = Math.cos(angle), y = Math.sin(angle);
    vertex.copy(center).addScaledVector(axis, width * x).addScaledVector(second, thick * y);
    normal.copy(axis).multiplyScalar(x / width).addScaledVector(second, y / thick).normalize();
    const cell = ring * surface.columns + i;
    surface.positions.setXYZ(cell, vertex.x, vertex.y, vertex.z);
    surface.normals.setXYZ(cell, normal.x, normal.y, normal.z);
  }
}

function invalidate(surface) {
  surface.positions.needsUpdate = surface.normals.needsUpdate = true;
}

export function createSleeve(root, fabric, wearsWatch = false) {
  const finish = fabric.clone();
  finish.vertexColors = true;
  const { armor, leather, textile } = gloveFinishes();
  const webbing = armor.clone();
  webbing.vertexColors = true;
  webbing.roughness = .91;
  const binding = leather.clone();
  binding.vertexColors = true;
  binding.map = textile.map;
  binding.color.setHex(0x574a35);
  const rings = 81, sides = 36;
  const surface = createSurface(root, rings, sides, (u, t) => {
    if (wearsWatch && t >= .787 && t <= .851) {
      const hem = t < .802 || t > .836;
      return hem ? .53 : .85 + .12*Math.cos(u*Math.PI*36);
    }
    if (t >= .875) {
      const row = Math.round(t*80);
      if (row===71 || row===75) return .65 + .85*Math.abs(Math.sin(u*17*Math.PI));
      return row===70 || row===76 ? .46 : .88;
    }
    const seam=Math.abs(Math.sin(Math.PI*2*(u+.035*Math.sin(t*6))));
    if(seam<.09)return .59+.34*Math.abs(Math.sin(t*145));
    return .91 + .04 * Math.cos(t * 19 + u * 8);
  }, [finish, webbing, binding, textile]);
  // Give the binding its own UV density, independent of the camouflage.
  const uv = surface.geometry.attributes.uv;
  for (let j=71;j<rings;j++) for (let i=0;i<=sides;i++) {
    uv.setXY(j*surface.columns+i, i/sides, .875+(j-70)*.055);
  }
  const watch = wearsWatch ? createFieldWatch() : null;
  if (watch) root.add(watch.root);
  const watchAt = .8125;
  const offsets = new Float32Array(rings * (sides + 1) * 2);
  let first = 0, previousMaterial = 0;
  // Cut the strap and cuff into the same deforming surface as the cloth.
  // Circumference is largest over the proximal forearm and narrows at the wrist bones.
  for (let j = 0; j < rings; j++) {
    const t = j / (rings - 1);
    const band = watch && Math.abs(t - watchAt) <= .0251;
    const cuff = t >= .875;
    const material = band ? 1 : t >= .95 ? 3 : cuff ? 2 : 0;
    if (previousMaterial !== material || j === rings - 1) {
      surface.geometry.addGroup(first * sides * 6, (j - first) * sides * 6, previousMaterial);
      first = j;
      previousMaterial = material;
    }
    const taper = THREE.MathUtils.smoothstep(t, .49, .97);
    const belly = Math.exp(-((t-.57)**2)/.012);
    const fullness = 1 - THREE.MathUtils.smoothstep(t, .57, .785);
    // Fade the extra volume before the watch band so the cuff still fits.
    const bulk = 1 + .12 * (1 - THREE.MathUtils.smoothstep(t, .66, .7875));
    const width = (.064 - .034*taper + .004*belly + .004*fullness)*bulk;
    const depth = (.057 - .031*taper + .003*belly + .003*fullness)*bulk;
    for (let i = 0; i <= sides; i++) {
      const a = i * 2*Math.PI / sides;
      const grain = t * 63 + 3.4*Math.sin(a + 4*t) + 1.5*Math.cos(2*a - 6*t);
      const folds = (.0031*Math.sin(grain) - .0014*Math.cos(2*grain)+.0008*Math.sin(3*grain+a)) * (.74+.26*Math.cos(3*a+t*13));
      const edge = band ? .0033 : cuff ? (t >= .95 ? -.002 : .001) : folds;
      const index = 2*(j*(sides+1)+i);
      offsets[index] = Math.cos(a)*(width + edge);
      offsets[index+1] = Math.sin(a)*(depth + edge);
    }
  }
  const points = Array.from({ length: 5 }, () => new THREE.Vector3());
  const curve = new THREE.CatmullRomCurve3(points);
  const forearm = new THREE.Vector3(), previous = new THREE.Vector3();
  const transport = new THREE.Quaternion();
  const outward = new THREE.Vector3(), across = new THREE.Vector3(), frame = new THREE.Matrix4();
  const heel = new THREE.Vector3(), bend = new THREE.Vector3();
  const incoming = new THREE.Vector3(), outgoing = new THREE.Vector3();
  function pose(shoulder, elbow, wrist, wristRotation, offscreen, time = 0, palmHeel = null) {
    forearm.subVectors(wrist,elbow).normalize();
    points[0].copy(offscreen);
    points[1].lerpVectors(shoulder, elbow, .54);
    points[2].copy(elbow);
    points[3].lerpVectors(elbow, wrist, .54);
    points[4].copy(wrist).addScaledVector(forearm, -.002);
    if (palmHeel) {
      heel.copy(palmHeel).applyQuaternion(wristRotation).add(wrist);
      // Ease the wrist across the last part of the forearm. Keep the
      // control point behind the heel even when the palm folds inward.
      const span=heel.distanceTo(points[3]);
      bend.copy(points[3]).addScaledVector(forearm,span*.57);
      incoming.subVectors(elbow,points[1]);
      outgoing.subVectors(points[3],elbow);
    }
    // Transport the wrist frame toward the elbow. Projecting world X at every
    // ring flips the fabric when an arm swings through the horizontal axis.
    for (let j = rings-1; j >= 0; j--) {
      const t = j / (rings - 1);
      if (palmHeel && t >= .75) {
        // Blend the sleeve into the glove with one continuous wrist surface.
        const u = (t-.75)*4;
        ringCenter.copy(points[3]).multiplyScalar((1-u)**2)
          .addScaledVector(bend,2*u*(1-u)).addScaledVector(heel,u*u);
        tangent.subVectors(bend,points[3]).multiplyScalar(1-u)
          .addScaledVector(across.subVectors(heel,bend),u).normalize();
      } else if (palmHeel && t >= .25) {
        // Round the elbow over both bones. No tangent reversal at the joint.
        const u=(t-.25)*2;
        ringCenter.copy(elbow).addScaledVector(incoming,-((1-u)**2)).addScaledVector(outgoing,u*u);
        tangent.copy(incoming).multiplyScalar(1-u).addScaledVector(outgoing,u).normalize();
      } else {
        curve.getPoint(t, ringCenter);
        curve.getTangent(t, tangent);
      }
      if (j === rings-1) {
        previous.set(0,0,-1).applyQuaternion(wristRotation);
        axis.set(1,0,0).applyQuaternion(wristRotation);
      }
      axis.applyQuaternion(transport.setFromUnitVectors(previous,tangent));
      previous.copy(tangent);
      second.crossVectors(tangent, axis).normalize();
      const tuck = palmHeel ? 1-.47*THREE.MathUtils.smoothstep(t,.95,1) : 1;
      const base = j * surface.columns;
      for (let i = 0; i <= sides; i++) {
        const k = base + i;
        vertex.copy(ringCenter).addScaledVector(axis,offsets[k*2]*tuck).addScaledVector(second,offsets[k*2+1]*tuck);
        surface.positions.setXYZ(k,vertex.x,vertex.y,vertex.z);
      }
      if (watch && t === watchAt) {
        outward.copy(second).negate().addScaledVector(axis,-.24);
        across.crossVectors(tangent,outward).normalize();
        outward.crossVectors(across,tangent).normalize();
        const rx = offsets[base*2], ry = offsets[(base+sides/4)*2+1];
        const radius = 1/Math.hypot(outward.dot(axis)/rx, outward.dot(second)/ry);
        watch.root.position.copy(ringCenter).addScaledVector(outward,radius-.001);
        watch.root.quaternion.setFromRotationMatrix(frame.makeBasis(across,tangent,outward));
        watch.update(time);
      }
    }
    invalidate(surface);
    updateSurfaceNormals(surface);
  }
  pose.setVisible = visible => {
    surface.mesh.visible = visible;
    if (watch) watch.root.visible = visible;
  };
  return pose;
}

// A dedicated fist for the melee blades. Unlike the firearm hands, whose fingers
// follow the front strap of a grip, this hand is modelled around the dagger's
// handle axis: four fingers wrap the handle in the XY plane and the thumb locks
// over the spine side. Keeping it a separate glove avoids compromising either
// pose and gives the melee weapon a deliberate, readable grip.
export function createMeleeHand(roll = 0) {
  const root = new THREE.Group();
  root.name = 'melee-hand';
  const skin = new THREE.Group();
  const wrist = new THREE.Vector3(.009, .100, .053);
  root.add(skin);
  const {textile, leather, armor, thread, fingers: fabric} = gloveFinishes();

  function add(geometry, material, x, y, z) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    skin.add(mesh);
    return mesh;
  }

  // The back of the hand is a rounded, tapered glove surface rather than a
  // single box: this reads as a fist wrapped around the handle from the player
  // camera, with a slight crown over the knuckles.
  const palmCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(.031, -.003, .070),
    new THREE.Vector3(.034, -.004, .030),
    new THREE.Vector3(.034, -.003, -.010),
    new THREE.Vector3(.031, .000, -.050),
  ]);
  const padding = add(new THREE.SphereGeometry(1, 24, 16), leather, .022, .006, .002);
  padding.scale.set(.022, .030, .057);
  const palmSurface = createSurface(skin, 22, 24, () => 1, textile);
  for (let j = 0; j < palmSurface.rings; j++) {
    const t = j / (palmSurface.rings - 1);
    palmCurve.getPoint(t, ringCenter);
    palmCurve.getTangent(t, tangent);
    const crown = Math.sin(Math.PI * t);
    const taper = Math.sqrt(Math.min(1, t*6, (1-t)*7));
    const width = (.024 + .009 * crown) * taper;
    const depth = (.012 + .004 * crown) * taper;
    setRing(palmSurface, j, ringCenter, tangent, width, depth, new THREE.Vector3(0, 1, 0));
  }
  invalidate(palmSurface);
  palmSurface.geometry.computeVertexNormals();

  // A smaller leather reinforcement and four separate knuckle shells follow
  // the glove's back instead of one flat slab.
  const palmLeather = new THREE.Mesh(new RoundedBoxGeometry(.005, .046, .052, 3, .0025), leather);
  palmLeather.position.set(.0456, -.001, .004);
  skin.add(palmLeather);
  for (let i = 0; i < 4; i++) {
    const guard = new THREE.Mesh(new RoundedBoxGeometry(.0085, .020, .015, 3, .0026), armor);
    guard.position.set(.0492, .001, .038 - i * .0215);
    guard.rotation.z = -.07;
    skin.add(guard);
  }
  for (let i = 0; i < 7; i++) {
    const stitch = new THREE.Mesh(new THREE.OctahedronGeometry(1), thread);
    stitch.scale.set(.0006, .0012, .0006);
    stitch.position.set(.048, .019, .027 - i * .0085);
    skin.add(stitch);
  }

  // The wrist sits down and to the right of the handle, so the forearm enters
  // from the edge of frame instead of pointing a cuff cap at the camera.
  const bridgeStart = new THREE.Vector3(.026, .013, .012);
  const bridgeAxis = wrist.clone().sub(bridgeStart);
  const bridgeRotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), bridgeAxis.clone().normalize());
  const bridge = add(new THREE.CylinderGeometry(.030, .032, bridgeAxis.length() + .010, 24), textile, 0, 0, 0);
  bridge.position.lerpVectors(bridgeStart, wrist, .5);
  bridge.quaternion.copy(bridgeRotation);

  const cuffStart = new THREE.Vector3(.021, .039, .025);
  const cuffAxis = wrist.clone().sub(cuffStart).normalize();
  const cuffRotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), cuffAxis);
  for (const [t, r, length, material] of [
    [.48, .0375, wrist.distanceTo(cuffStart) + .014, leather],
    [.62, .0395, .017, armor],
    [.54, .0395, .0022, leather],
    [.80, .0395, .0024, armor],
  ]) {
    const cuff = add(new THREE.CylinderGeometry(r, r * .95, length, 32), material, 0, 0, 0);
    cuff.position.lerpVectors(cuffStart, wrist, t);
    cuff.quaternion.copy(cuffRotation);
  }
  const strap = add(new RoundedBoxGeometry(.028, .013, .009, 3, .003), armor, 0, 0, 0);
  strap.position.lerpVectors(cuffStart, wrist, .66);
  strap.position.x += .038;
  strap.quaternion.copy(cuffRotation);

  const fingerPlane = new THREE.Vector3(0, 0, 1);
  // The handle runs along Z. Every finger now leaves the palm already near the
  // handle and wraps over the top, around the far side and back under toward
  // the palm. The old path bulged outward first and stopped on the far side,
  // which left an open C and visible daylight through the fist.
  const fingerRows = [
    {z: -.035, radius: .0100, wrap: .0270, start: .88, end: 5.30},
    {z: -.012, radius: .0106, wrap: .0273, start: .80, end: 5.24},
    {z: .011, radius: .0102, wrap: .0266, start: .74, end: 5.14},
    {z: .034, radius: .0088, wrap: .0245, start: .68, end: 5.04},
  ];
  const fingers = fingerRows.map(({z, radius, wrap, start, end}) => {
    const steps = [0, .16, .32, .50, .68, .85, 1];
    const points = steps.map(t => {
      const angle = start + (end - start) * t;
      const knuckle = 1 + .034 * Math.exp(-Math.pow((t - .30) * 8.5, 2))
        + .024 * Math.exp(-Math.pow((t - .64) * 8.5, 2));
      return new THREE.Vector3(Math.cos(angle) * wrap * knuckle, Math.sin(angle) * wrap * knuckle, z + .003 * t * Math.sign(-z));
    });
    const curve = new THREE.CatmullRomCurve3(points);
    const surface = createSurface(skin, 29, 16, (u,t) => .65 + .35*Math.sin(u*Math.PI*2)**2 - .15*t, fabric);
    for (let j = 0; j < surface.rings; j++) {
      const t = j / (surface.rings - 1);
      curve.getPoint(t, ringCenter);
      curve.getTangent(t, tangent);
      // Same knuckle definition as the firearm glove, so both hands read as one pair.
      const knuckles = 1 + .05 * Math.exp(-Math.pow((t - .30) * 7.5, 2)) + .04 * Math.exp(-Math.pow((t - .64) * 7.5, 2));
      const tip = 1 - .30 * THREE.MathUtils.smoothstep(t, .86, 1);
      const width = radius * (1 - .07 * t) * knuckles * tip;
      setRing(surface, j, ringCenter, tangent, width * 1.11, width * .93, fingerPlane);
    }
    invalidate(surface);
    surface.geometry.computeVertexNormals();
    // Cap the tip: an open tube reads as a black hole when the fist is backlit.
    curve.getPoint(1, ringCenter);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(radius * .70, 12, 9), leather);
    cap.position.copy(ringCenter);
    cap.scale.set(1, .92, 1.05);
    skin.add(cap);
    return {curve, radius};
  });

  // Glove creases at the proximal and distal joints; without them the curled
  // fingers merge into one smooth sausage at viewmodel distance.
  const creaseGeometries = [];
  const creaseAxis = new THREE.Vector3(0, 0, 1);
  for (const {curve, radius} of fingers) {
    for (const t of [.33, .66]) {
      curve.getPoint(t, ringCenter);
      curve.getTangent(t, tangent);
      const torus = new THREE.TorusGeometry(radius * .87, .00032, 4, 18);
      torus.applyMatrix4(new THREE.Matrix4().compose(
        ringCenter,
        new THREE.Quaternion().setFromUnitVectors(creaseAxis, tangent),
        new THREE.Vector3(1, 1, 1),
      ));
      creaseGeometries.push(torus);
    }
  }

  // The thumb leaves the thumb side of the palm, crosses over the top of the
  // handle and presses down just behind the guard, rather than lying parallel
  // to the handle as a fifth finger.
  const thumbPoints = [
    new THREE.Vector3(.027, .018, -.016),
    new THREE.Vector3(.031, .025, -.028),
    new THREE.Vector3(.025, .036, -.040),
    new THREE.Vector3(.014, .039, -.046),
    new THREE.Vector3(-.001, .036, -.048),
    new THREE.Vector3(-.013, .029, -.043),
  ];
  const thumbCurve = new THREE.CatmullRomCurve3(thumbPoints);
  const thumb = createSurface(skin, 27, 16, () => 1, fabric);
  for (let j = 0; j < thumb.rings; j++) {
    const t = j / (thumb.rings - 1);
    thumbCurve.getPoint(t, ringCenter);
    thumbCurve.getTangent(t, tangent);
    const tip = 1 - .24 * THREE.MathUtils.smoothstep(t, .88, 1);
    setRing(thumb, j, ringCenter, tangent, .0128 * (1 - .08 * t) * tip, .0112 * (1 - .08 * t) * tip, fingerPlane);
  }
  invalidate(thumb);
  thumb.geometry.computeVertexNormals();
  for (const t of [.36, .70]) {
    thumbCurve.getPoint(t, ringCenter);
    thumbCurve.getTangent(t, tangent);
    const torus = new THREE.TorusGeometry(.0106, .00042, 4, 18);
    torus.applyMatrix4(new THREE.Matrix4().compose(
      ringCenter,
      new THREE.Quaternion().setFromUnitVectors(creaseAxis, tangent),
      new THREE.Vector3(1, 1, 1),
    ));
    creaseGeometries.push(torus);
  }
  thumbCurve.getPoint(1, ringCenter);
  const thumbCap = new THREE.Mesh(new THREE.SphereGeometry(.0082, 12, 9), leather);
  thumbCap.position.copy(ringCenter);
  thumbCap.scale.set(1, .9, 1.04);
  skin.add(thumbCap);
  skin.add(new THREE.Mesh(mergeGeometries(creaseGeometries), textile));
  creaseGeometries.forEach(geometry => geometry.dispose());

  const outward = new THREE.Vector3(), lateral = new THREE.Vector3(), basis = new THREE.Matrix4();
  thumbCurve.getPoint(.22, ringCenter);
  thumbCurve.getTangent(.22, tangent);
  outward.set(ringCenter.x, ringCenter.y, 0).normalize();
  lateral.crossVectors(tangent, outward).normalize();
  outward.crossVectors(lateral, tangent).normalize();
  const thumbGuard = new THREE.Mesh(new RoundedBoxGeometry(.011, .017, .0055, 3, .0018), armor);
  thumbGuard.position.copy(ringCenter).addScaledVector(outward, .0092);
  thumbGuard.quaternion.setFromRotationMatrix(basis.makeBasis(lateral, tangent, outward));
  skin.add(thumbGuard);
  // A stitched thumb pad presses on the handle side of the thumb, just behind
  // the guard, so the grip reads as thumb-over-hand rather than a floating digit.
  thumbCurve.getPoint(.80, ringCenter);
  thumbCurve.getTangent(.80, tangent);
  outward.set(-ringCenter.x, -ringCenter.y, 0).normalize();
  lateral.crossVectors(tangent, outward).normalize();
  outward.crossVectors(lateral, tangent).normalize();
  const thumbPad = new THREE.Mesh(new RoundedBoxGeometry(.016, .024, .0055, 3, .0022), leather);
  thumbPad.position.copy(ringCenter).addScaledVector(outward, .0084);
  thumbPad.quaternion.setFromRotationMatrix(basis.makeBasis(lateral, tangent, outward));
  skin.add(thumbPad);

  // A stitched leather wedge closes the gap between the index finger and thumb.
  const web = new THREE.Mesh(new RoundedBoxGeometry(.024, .028, .026, 3, .010), leather);
  web.position.set(.027, .018, -.020);
  web.rotation.z = -.24;
  skin.add(web);

  skin.rotation.z = roll;
  const wristOut = wrist.clone().applyAxisAngle(new THREE.Vector3(0, 0, 1), roll);
  return {root, wrist: wristOut, gripPoint: new THREE.Vector3(0, 0, 0)};
}
