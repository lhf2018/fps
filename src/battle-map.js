import * as THREE from 'three';
import { createMissionProps } from './mission-visuals.js';
export function createBattleMap(root, concrete) {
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
  const covers = [
    [-5, 3, 1.8],
    [4, 2, 1.8],
    [-6, -28, 1.8],
    [5, -26, 1.8],
    [0, -12, 1],
    [-9, -9, 1],
    [8, -17, 1],
    [-3, -19, 1.4],
  ].map(([x, z, height]) => {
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
