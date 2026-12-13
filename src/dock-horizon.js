import * as THREE from 'three';
import { fbm } from './dock-materials.js';

// Distant detail uses one batch for opaque structures and one for practicals.
// Each terminal is laid out in quay-local metres, facing the playable island.
export function buildHorizon(scene, daylight, quality) {
  const structure=[], lamps=[];
  const steel='#445059', oxide='#934a35', trim='#c2c4bb';
  const freight=['#67463e','#364f5f','#6e7975','#825434','#435b57'];
  const up=new THREE.Vector3(0,1,0);
  const frame=new THREE.Matrix4();
  function piece(x,y,z,w,h,d,color,lit=false,rotation=new THREE.Quaternion()) {
    const pose=new THREE.Matrix4().compose(new THREE.Vector3(x,y,z),rotation,new THREE.Vector3(w,h,d));
    (lit ? lamps : structure).push([pose.premultiply(frame),new THREE.Color(color)]);
  }
  function brace(a,b,t,color=steel) {
    const start=new THREE.Vector3(...a),delta=new THREE.Vector3(...b).sub(start);
    const middle=start.addScaledVector(delta,.5);
    piece(...middle.toArray(),t,delta.length(),t,color,false,new THREE.Quaternion().setFromUnitVectors(up,delta.normalize()));
  }
  function crane(x,h,angle) {
    const base=frame.clone();
    frame.multiply(new THREE.Matrix4().makeTranslation(x,0,3))
      .multiply(new THREE.Matrix4().makeRotationY(angle));
    for(const side of [-1,1]) {
      const z=side*2.1;
      for(const foot of [-1,1]) {
        brace([foot*5.4,0,z],[foot*3.3,h,z],.68,oxide);
        piece(foot*5.4,.58,z,3.4,1.16,1.4,steel);
      }
      for (const dy of [0,2]) piece(5,h+dy,z,34,.34,.28,oxide);
      for(let i=0;i<17;i++) {
        const a=-12+2*i;
        brace([a,h+2*(i%2),z],[a+2,h+2*(1-i%2),z],.145,oxide);
      }
      brace([-3.3,h,z],[-2,h+8,z],.48,oxide);
      for(const anchor of [-11,9,21]) brace([-2,h+8,z],[anchor,h+2,z],.106);
      brace([13,h,z*.65],[13,h*.42,z*.65],.073);
      piece(5,h-.58,z,34,.14,.2,trim);
    }
    piece(-8,h+3.21,0,6.6,2.4,4.86,trim);
    piece(-8,h+4.54,0,7,.24,5.2,steel);
    piece(13,h-.34,0,3.3,.89,4.8,steel);
    piece(11.5,h-1.74,1.42,2.3,2.3,2.4,'#b98639');
    piece(11.5,h-1.54,2.65,2.06,1.1,.08,'#87b9c5',true);
    piece(13,h*.42,0,5.3,.54,3.18,'#be8334');
    piece(-2,h+8.16,0,.43,.5,4.61,steel);
    piece(-2,h+8.58,0,.45,.45,.45,'#ff552a',true);
    frame.copy(base);
  }
  const sites=[
    [-63,-103,0,24],[78,-117,-.38,21],[115,-6,-Math.PI/2,24],
    [-110,-7,Math.PI/2,19],[-65,109,Math.PI,18],[74,123,Math.PI,22],
  ];
  for(const [n,[x,z,angle,h]] of sites.entries()) {
    frame.makeRotationY(angle).setPosition(x,0,z);
    piece(0,-2,-14,82,4,46,'#474c49');
    piece(0,.1,8.85,82,.26,.48,trim);
    // Floodlight poles at the two ends of the berth.
    for(const dx of [-34,34]) {
      piece(dx,6,5,.19,12,.19,steel);
      piece(dx,12,5,2.7,.74,.44,steel);
      for(const offset of [-.84,0,.84]) piece(dx+offset,12,5.26,.69,.46,.11,'#ffe0a3',true);
    }
    for(let j=-9;j<=9;j++) {
      piece(j*4.2,-1.43,9.13,.63,2.82,.42,'#20262a');
      if(j%3===0) piece(j*4.2,.45,9,.32,.46,.32,'#ffd485',true);
    }
    for(let k=0;k<6;k++) {
      const dx=k*13-32, height=6+(k*7+n*3)%9;
      piece(dx,height/2,-20,12.7,height,16,k%2?'#727a7a':'#a9a69b');
      piece(dx,height,-20,13,.44,16.6,steel);
      piece(dx+2,height+.9,-20,4,1.4,5,'#68665f');
      for(const side of [-1,1]) {
        piece(dx+side*6.15,height*.5,-11.88,.24,height,.36,steel);
        piece(dx+side*3,4.62,-11.42,5.64,.24,1.44,steel);
      }
      piece(dx,height-2.55,-11.83,12.6,.16,.39,steel);
      for(let i=-2;i<=2;i++) {
        piece(dx+i*2.4,height-1.9,-11.94,2,1,.18,'#283b46');
        if((i+k+n)%3===0) piece(dx+i*2.4,height-1.92,-11.82,1.78,.76,.06,'#ffd392',true);
      }
      for(const offset of [-3,3]) piece(dx+offset,2.2,-11.88,4.9,4.4,.28,'#3b464b');
    }
    for(let k=0;k<11;k++) {
      const count=1+((k*7+n*13)%3);
      for(let row=0;row<count;row++)
        piece(-32+6.4*k,1.27+row*2.56,-5,6.24,2.49,3,freight[(k+2*row+n)%5]);
    }
    crane(-14,h,.42);
    if(n<4) crane(19,h*.77,1.05);
    if(n%2===0) for(const dx of [23,27]) {
      const height=h+dx*.41;
      piece(dx,height/2,-31,1.83,height,1.83,'#7b746a');
      for(let j=0;j<3;j++) piece(dx,height-1.6-j*3,-31,1.88,1.56,1.88,j===1?trim:oxide);
      piece(dx,height+.22,-31,.5,.49,.5,'#ff5631',true);
    }
  }
  const cube=new THREE.BoxGeometry();
  for (const batch of [structure,lamps]) {
    const lit=batch===lamps && !daylight.value && quality.lighting;
    const mat=lit ? new THREE.MeshBasicMaterial({color:new THREE.Color(3.1,3.1,3.1)}) :
      new THREE.MeshStandardMaterial({roughness:.72,metalness:.18,color:batch===lamps?'#859398':'#ffffff'});
    const mesh=new THREE.InstancedMesh(cube,mat,batch.length);
    batch.forEach(([matrix,color],i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color);});
    scene.add(mesh);
  }

  // A jagged canopy interrupts the smooth ridge silhouette.
  const count=quality.name==='PERFORMANCE'?650:2300;
  const trees=new THREE.InstancedMesh(new THREE.ConeGeometry(1,1,5),
    new THREE.MeshLambertMaterial({color:'#293e38'}),count);
  const tree=new THREE.Object3D();
  for(let i=0;i<count;i++){
    const a=i*2.39996323,x=Math.cos(a),z=Math.sin(a);
    const r=181+Math.sin(i*71)*6;
    const mass=fbm(x*3.3,z*3.3+7);
    const y=6+mass*mass*40+fbm(x*21,z*21)*4;
    const h=3+2*Math.sin(i*31.7);
    tree.position.set(x*r,y-4.3,z*r);
    tree.scale.set(h*.34,h*1.7,h*.34);
    tree.updateMatrix();
    trees.setMatrixAt(i,tree.matrix);
  }
  scene.add(trees);
  // Two continuous relief bands, sampled on a circle to avoid a visible seam.
  for(const [layer,radius] of [157,225].entries()) {
    const points=[],colors=[],indices=[];
    const slices=quality.name==="PERFORMANCE" ? 440 : 1152,steps=9;
    for(let i=0;i<=slices;i++) {
      const a=i/slices*Math.PI*2, x=Math.cos(a),z=Math.sin(a);
      const mass=fbm(x*3.3+layer*9,z*3.3+7);
      const peak=6+layer*8+mass*mass*(layer?74:40)+fbm(x*21,z*21)*4;
      for(let j=0;j<=steps;j++) {
        const t=j/steps,r=radius+t*56;
        const forest=fbm(x*116+t*9,z*116+t*13);
        const h=-5+Math.sin(t*Math.PI)*(peak*(.91+.17*fbm(x*11+t*3,z*11+t*3))+forest*2.8);
        points.push(r*x,h,r*z);
        const color=new THREE.Color(layer?'#424f5b':'#22342e').multiplyScalar(.38+forest*1.2);
        color.lerp(new THREE.Color('#65757b'),.32*Math.max(0,1-h/12));
        colors.push(color.r,color.g,color.b);
        if(i && j) {
          const b=i*(steps+1)+j;
          indices.push(b-steps-2,b-1,b,b-steps-2,b,b-steps-1);
        }
      }
    }
    const land=new THREE.BufferGeometry();
    land.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
    land.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    land.setIndex(indices);
    land.computeVertexNormals();
    scene.add(new THREE.Mesh(land,new THREE.MeshLambertMaterial({vertexColors:true})));
  }
}
