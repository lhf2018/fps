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
  root.add(token);
  token.visible=false;
  return (d,t)=>{
    const point=d.planted || (d.attack==='blue' && d.dropped);
    token.visible=!!point && !d.winner;
    if (!point) return;
    token.position.set(point.x,.28+.06*Math.sin(4*t),point.z);
    token.material.color.set(d.planted?0xff4535:0xffc458);
  };
}
export function createBattleMap(root, concrete, demolition) {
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
  return {
    covers,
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
