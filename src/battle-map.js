import {sites} from './demolition.js';
import * as THREE from 'three';
import { createMissionProps } from './mission-visuals.js';

function createMarkers(root) {
  for (const site of sites) {
    const color=site.code==='A'?'#ffae48':'#56e3df';
    const circle=new THREE.Mesh(new THREE.RingGeometry(3.08,3.2,80),
      new THREE.MeshBasicMaterial({color,side:THREE.DoubleSide}));
    circle.rotation.x=-Math.PI/2;
    circle.position.set(site.x,.048,site.z);
    root.add(circle);
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=256;
    const ctx=canvas.getContext('2d');
    ctx.translate(128,128);
    ctx.rotate(Math.PI/4);
    ctx.fillStyle='#0d1c25';
    ctx.fillRect(-84,-84,168,168);
    ctx.strokeStyle=color;
    ctx.lineWidth=9;
    ctx.strokeRect(-80,-80,160,160);
    ctx.rotate(-Math.PI/4);
    ctx.fillStyle=color;
    ctx.font='900 126px Arial';
    ctx.textAlign='center';
    ctx.fillText(site.code,0,44);
    const map=new THREE.CanvasTexture(canvas);
    map.colorSpace=THREE.SRGBColorSpace;
    const marker=new THREE.Sprite(new THREE.SpriteMaterial({map,depthTest:false,depthWrite:false,fog:false}));
    marker.scale.set(1.65,1.65,1);
    marker.position.set(site.x,3.7,site.z);
    marker.renderOrder=50;
    root.add(marker);
  }
  const token=new THREE.Mesh(new THREE.BoxGeometry(.52,.28,.38),new THREE.MeshBasicMaterial({color:0xffc458}));
  const casing=new THREE.Mesh(new THREE.BoxGeometry(.58,.21,.42),new THREE.MeshStandardMaterial({color:0x20303a,roughness:.7}));
  token.scale.set(.42,.16,.52);
  casing.position.y=-.12;
  const pack=new THREE.Group();
  pack.add(casing,token);
  const band=new THREE.MeshStandardMaterial({color:0xd88c32});
  for(const x of [-.19,.19]){
    const strap=new THREE.Mesh(new THREE.BoxGeometry(.05,.22,.43),band);
    strap.position.set(x,-.12,0);
    pack.add(strap);
  }
  root.add(pack);
  token.visible=false;
  return (d,t)=>{
    const point=d.planted || (d.attack==='blue' && d.dropped);
    pack.visible=token.visible=!!point && !d.winner;
    if (!point) return;
    pack.position.set(point.x,d.planted?.24:.32+.06*Math.sin(4*t),point.z);
    token.material.color.set(d.planted && Math.sin(t*(d.remaining<10?18:7))<0?0x421419:0xffba35);

  };
}
export function createBattleMap(root, concrete, demolition,sector) {
  const { cover } = createMissionProps(concrete);
  const shadowMap=document.createElement('canvas');
  shadowMap.width=192;shadowMap.height=96;
  const ctx=shadowMap.getContext('2d');
  ctx.filter='blur(8px)';
  ctx.fillStyle='rgba(23,22,21,.48)';
  ctx.fillRect(17,27,158,42);
  const contactMaterial=new THREE.MeshBasicMaterial({
    map:new THREE.CanvasTexture(shadowMap),transparent:true,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-1,
  });
  const shadowPlane=new THREE.PlaneGeometry(3.65,1.7);
  const layout = demolition ? [
    [-6,1,1.5],[5,1,1.6],[-4,-9,1.8],[3,-15,1.7],
    [-9,-16,1.5],[-13,-7,1.2],[8,-20,1.6],[12,-29,1.3],
    [-4,-26,1.3],[2,-24,1.8],
  ] : [
    [-5, 3, 1.8],
    [4, 2, 1.8],
    [-6, -28, 1.8],
    [5, -26, 1.8],
    [0, -12, 1],
    [-9, -9, 1],
    [8, -17, 1],
    [-3, -19, 1.4],
  ];
  if(!demolition&&sector==='depot'){
    layout.splice(4,4,[-4,-9,1.8],[3,-15,1.7],[-9,-16,1.5],[-13,-7,1.2],[8,-20,1.6],[2,-24,1.8]);
  }
  // Stagger the approach to each objective around that map's buildings.
  // Tall central barriers interrupt the direct sightline between spawn rows.
  const arenaCover={
    factory:[[-5,3,1.8],[4,2,1.8],[-6,-28,1.8],[8,-26,1.8],[0,-10,1.5],[-9,-9,1],[10,-17,1],[-2,-21,1.4]],
    town:[[-4,3,1.8],[5,2,1.8],[-6,-28,1.8],[8,-26,1.8],[0,-11,1.5],[-10,-8,1],[6,-17,1],[-4,-20,1.4]],
    city:[[-5,3,1.8],[4,2,1.8],[-6,-28,1.8],[5,-26,1.8],[-1,-9,1.5],[-13,-6,1],[8,-23,1],[-2,-18,1.4]],
    alpine:[[-5,3,1.8],[4,2,1.8],[-6,-28,1.8],[9,-26,1.8],[0,-12,1.5],[-9,-9,1],[8,-17,1],[-3,-19,1.4]],
  };
  if(!demolition && Object.hasOwn(arenaCover,sector))layout.splice(0,layout.length,...arenaCover[sector]);
  const covers = layout.map(([x, z, height]) => {
    const mesh = cover();
    mesh.scale.y = height;
    mesh.position.set(x, 0, z);
    root.add(mesh);
    const shadow=new THREE.Mesh(shadowPlane,contactMaterial);
    shadow.rotation.x=-Math.PI/2;
    shadow.position.set(x,-.008,z);
    root.add(shadow);
    mesh.updateWorldMatrix(true, true);
    return {
      bounds: new THREE.Box3().setFromObject(mesh.getObjectByName('concrete-barrier')),
      surface: 'concrete',
    };
  });
  const port=demolition ? buildPort(root,covers) : null;
  return {
    covers,
    port,
    updateObjective: demolition ? createMarkers(root) : null,
    points(team, route, obstacles, teamSize) {
      const points = [];
      const xs = [0, -4, 4, -8, 8, -12, 12, -16, 16];
      const rows = team === 'blue' ? [6, 9, 4, -1] : [-31, -33, -29, -23];
      if (teamSize > 6) {
        xs.push(24, 32, 38);
        if (team === 'red') rows.push(-43);
      }
      for (const z of rows) {
        for (const x of xs) {
          const path = route({ x: 0, z: -12 }, { x, z });
          const end = path.at(-1);
          if (!end || Math.hypot(end[0] - x, end[1] - z) > 0.8) continue;
          const center = new THREE.Vector3(end[0], 1, end[1]);
          const cover = obstacles.some((b) => b.distanceToPoint(center) < 4);
          points.push({ x: end[0], z: end[1], cover: +cover, reachable: true });
        }
      }
      return points;
    },
  };
}

// Solid parts use the same boxes for routing, collision, radar and occlusion.
function buildPort(root,covers) {
  const cube=new THREE.BoxGeometry();
  const paint=color=>new THREE.MeshStandardMaterial({color,roughness:.78,metalness:.26});
  const steel=paint(0x304552), amber=paint(0xca7832), teal=paint(0x257b80);
  const strip=new THREE.MeshBasicMaterial({color:0xc5ffff});
  function panel(material,x,y,z,w,h,l,solid=false) {
    const mesh=new THREE.Mesh(cube,material);
    mesh.position.set(x,y,z);
    mesh.scale.set(w,h,l);
    mesh.castShadow=mesh.receiveShadow=true;
    root.add(mesh);
    if(solid) covers.push({bounds:new THREE.Box3().setFromObject(mesh),surface:'metal'});
    return mesh;
  }
  // Offset cargo lanes at A, with an opening between the yard and mid.
  for(const [x,z,w,l] of [[-9,-10,2,5],[-15,-18,5,2],[0,-5,4,1.6]]) {
    panel(amber,x,1.35,z,w,2.7,l,true);
    for(const y of [.13,2.58]) panel(steel,x,y,z,w+.04,.13,l+.04);
    for(const side of [-1,1]) {
      for(let k=-2;k<=2;k++) panel(amber,x+(w>l?k*.75:side*w/2),1.3,z+(w>l?side*l/2:k*.8),.13,2.4,.13);
    }
  }
  // Walkable service deck above a sheltered ground-level passage.
  panel(steel,-5.8,2.53,-19,2.8,.22,8,true);
  for(let i=1;i<=12;i++) {
    const height=i*.22;
    panel(steel,-5.8,height/2,-10.4-i*.37,2.4,height,.38,true);
  }
  for(const x of [-7.05,-4.55]) {
    for(const z of [-22.7,-15.3]) panel(amber,x,1.23,z,.2,2.46,.21,true);
    panel(amber,x,2.63,-19,.13,.12,8);
    panel(strip,x,2.36,-19,.09,.08,7.7);
  }
  // B is a lit loading shed. The centre and both ends remain passable.
  panel(steel,13,5,-24,12,.32,12);
  for(const x of [8,18]) {
    for(const z of [-28,-20]) {
      if(x===8) {
        panel(teal,x,.5,z,.48,1,3,true);
        panel(teal,x,3.9,z,.48,2,3,true);
      } else panel(teal,x,2.45,z,.48,4.9,3,true);
    }
    panel(teal,x,4.25,-24,.54,1.2,11);
    panel(strip,x,3.6,-24,.55,.08,10);
  }
  for(const z of [-29,-24,-19]) {
    panel(teal,13,4.65,z,11,.43,.32);
    panel(strip,13,4.4,z,7,.08,.23);
  }
  for(const site of sites) {
    const light=new THREE.PointLight(site.code==='A'?0xffad47:0x89fbff,22,9);
    light.position.set(site.x,3.4,site.z);
    root.add(light);
  }
  const glass=new THREE.MeshStandardMaterial({color:0xb8ffff,transparent:true,opacity:.38,roughness:.18,depthWrite:false});
  const panes=[];
  for(const z of [-28,-20]) {
    panel(steel,8,1,z,.58,.09,3);
    for(let i=-1;i<=1;i++){
      const mesh=panel(glass,7.7,1.98,z+i,.05,1.85,.94);
      panes.push({mesh,box:new THREE.Box3().setFromObject(mesh)});
    }
  }
  const hit=new THREE.Vector3();
  return {
    reset(){ for(const {mesh} of panes) mesh.visible=true; },
    shatter(ray,range){
      for(const {mesh,box} of panes) {
        if(mesh.visible && ray.intersectBox(box,hit) && hit.distanceTo(ray.origin)<=range+.01) mesh.visible=false;
      }
    },
  };
}
