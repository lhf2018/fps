import * as THREE from 'three';
import {sectors, radius} from './hardpoint.js';

const colors = {neutral:0xffcd69, contested:0xffa554, blue:0x6ed2ff, red:0xff7666};

function stencil(code) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.strokeStyle = ctx.fillStyle = '#dbc99b';
  ctx.lineWidth = 5;
  ctx.setLineDash([40,14]);
  ctx.beginPath();
  ctx.arc(256,256,245,0,2*Math.PI);
  ctx.stroke();
  ctx.font = 'bold 112px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(code,256,272);
  ctx.font = 'bold 22px monospace';
  ctx.fillText('QUAY CONTROL',256,305);
  // Sparse chips let the underlying concrete show through the painted stencil.
  let seed = 31;
  const rand = () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let i=0;i<12000;i++) ctx.clearRect(rand()*512,rand()*512,1+rand()*4,1+rand()*2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createSectorBeacons(root) {
  const deck = new THREE.PlaneGeometry(radius*2/.957,radius*2/.957);
  const base = new THREE.CylinderGeometry(.18,.23,.11,12);
  const lens = new THREE.CylinderGeometry(.12,.15,.065,12);
  const housing = new THREE.MeshStandardMaterial({color:0x343d40,metalness:.65,roughness:.56});
  const lights = sectors.map(sector => {
    const group = new THREE.Group();
    group.position.set(sector.x,0,sector.z);
    root.add(group);
    const paint = new THREE.Mesh(deck,new THREE.MeshStandardMaterial({
      map:stencil(sector.code),transparent:true,opacity:.78,roughness:.91,depthWrite:false
    }));
    paint.rotation.x = -Math.PI/2;
    paint.position.y = .008;
    paint.receiveShadow = true;
    group.add(paint);
    const beacon = new THREE.MeshStandardMaterial({color:0xffe4ba,emissive:colors.neutral});
    for(let i=0;i<4;i++){
      const angle = (i+.5)*Math.PI/2;
      const foot = new THREE.Mesh(base,housing);
      foot.position.set(Math.cos(angle)*radius,.055,Math.sin(angle)*radius);
      const lamp = new THREE.Mesh(lens,beacon);
      lamp.position.y = .08;
      foot.add(lamp);
      group.add(foot);
    }
    return beacon;
  });
  // One shared, soft-edged texture breaks up the drifting signal plume.
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ink = canvas.getContext('2d');
  for(let i=0;i<18;i++){
    const angle = i*2.39996;
    const x = 64 + Math.cos(angle)*23, y = 64 + Math.sin(angle)*19;
    const gradient = ink.createRadialGradient(x,y,0,x,y,30);
    gradient.addColorStop(0,'rgba(255,255,255,.38)');
    gradient.addColorStop(1,'rgba(255,255,255,0)');
    ink.fillStyle = gradient;
    ink.fillRect(x-30,y-30,60,60);
  }
  const vapor = new THREE.CanvasTexture(canvas);
  const wisps = Array.from({length:9},() => {
    const cloud = new THREE.Sprite(new THREE.SpriteMaterial({map:vapor,depthWrite:false}));
    root.add(cloud);
    return cloud;
  });
  return (point,time) => {
    const sector = sectors[point.index];
    const source = radius*Math.SQRT1_2;
    wisps.forEach((cloud,i) => {
      const age = (time*.28+i/wisps.length)%1;
      const drift = age*age;
      cloud.position.set(sector.x+source+drift*.95+Math.sin(time+age*4)*age*.09,
        .18+age*2.65,sector.z-source+drift*.32);
      cloud.scale.setScalar(.22+age*1.65);
      cloud.material.color.setHex(colors[point.control]);
      cloud.material.opacity = .4*Math.sin(age*Math.PI);
      cloud.material.rotation = i*1.8+age*.75;
    });
    lights.forEach((lamp,i) => {
      lamp.emissive.setHex(i===point.index ? colors[point.control] : 0x141811);
      lamp.emissiveIntensity = i===point.index ? 1.5+.45*Math.sin(time*4) : .2;
    });
  };
}
