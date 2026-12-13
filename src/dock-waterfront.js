import * as THREE from 'three';

// All the small fittings use the yard's existing instance batches.
export function dressWaterfront({scene, box, tube, group, steel, hardware, rubber, blueFrame,
  redFrame, warning, stripe, glass, isDay, quality}) {
  const cabin = new THREE.MeshStandardMaterial({
    color: '#35494e', metalness: .23, roughness: .16,
    emissive: '#ffbc72', emissiveIntensity: isDay || !quality.lighting ? 0 : .52,
  });
  const ship = group(18,0,34,-.09);
  const hull = new THREE.Shape();
  hull.moveTo(-17,-3.1);
  hull.quadraticCurveTo(-17,-4, -14,-4);
  hull.lineTo(9,-4);
  hull.quadraticCurveTo(15,-3.8,19,0);
  hull.quadraticCurveTo(15,3.8,9,4);
  hull.lineTo(-14,4);
  hull.quadraticCurveTo(-17,4,-17,3.1);
  hull.closePath();
  // Waterline, hull and rubbing strake share a curved bow profile.
  for (const [y,depth,scale,mat] of [[-4.3,2,1,redFrame],[-2.31,3.72,1,blueFrame],[1.4,.22,1.012,rubber]]) {
    const shell = new THREE.Mesh(new THREE.ExtrudeGeometry(hull,{
      depth,bevelEnabled:false,curveSegments:10,
    }),mat);
    shell.rotation.x=-Math.PI/2;
    shell.position.y=y;
    shell.scale.set(scale,scale,1);
    shell.castShadow=shell.receiveShadow=true;
    ship.add(shell);
  }

  // Deckhouse, projecting bridge wings and navigation mast.
  box(ship,stripe,-10,3.04,0,7,2.84,6);
  box(ship,steel,-10,4.48,0,8,.22,7.7);
  box(ship,stripe,-10,5.63,0,6.8,2.1,6.8);
  box(ship,stripe,-10,6.8,0,7.48,.26,7.5);
  for (const side of [-1,1]) {
    for (let i=-3;i<=3;i++) {
      box(ship,i===-2 || i===1 ? cabin : glass,-10+i*.91,5.83,side*3.41,.81,1.19,.08);
      box(ship,glass,-10+side*3.42,5.83,i*.91,.08,1.19,.81);
    }
    for(let i=0;i<5;i++) tube(ship,glass,-12.4+i*1.18,3.37,side*3.02,.28,.08).rotation.x=Math.PI/2;
    for(let x=-16;x<=10;x+=2) box(ship,stripe,x,2.11,side*3.89,.048,1,.048);
    for(const y of [2.08,2.6]) box(ship,stripe,-3,y,side*3.89,26,.047,.047);
    tube(ship,redFrame,-14.35,4,side*1.7,.71,4.8);
    tube(ship,steel,-14.35,6.48,side*1.7,.75,.48);
    tube(ship,stripe,-14.35,5.93,side*1.7,.72,.31);
    for(const x of [-14,-7,1,8]) tube(ship,rubber,x,.31,side*4.11,.25,2.42);
  }
  tube(ship,stripe,-10,9,0,.098,4.2);
  for(const y of [8,9.6,10.5]) box(ship,stripe,-10,y,0,.1,.09,11.9-y);
  box(ship,hardware,-8.6,7.44,0,.2,1.02,.2);
  box(ship,stripe,-8.6,8,0,.47,.25,2.5);
  for(const x of [-2.7,3.6,9.9]) {
    box(ship,steel,x,1.84,0,6.18,.46,6.28);
    for(const side of [-1,1]) {
      const mat=x===3.6 ? blueFrame : redFrame;
      box(ship,mat,x,3.29,side*1.36,6.02,2.44,2.46);
      for(let i=-10;i<=10;i++) box(ship,mat,x+i*.28,3.3,side*2.63,.092,2.27,.108);
      for(const h of [2.13,4.46]) box(ship,steel,x,h,side*2.62,6.06,.105,.14);
    }
  }
  // Mooring lines run out to the seaward face of the quay, outside the fence.
  ship.updateMatrixWorld(true);
  for (const [x,anchorX] of [[-15,-4],[9,35]]) {
    const anchor = new THREE.Vector3(anchorX,.54,15.1);
    const fairlead = ship.localToWorld(new THREE.Vector3(x,1.76,-3.91));
    const mid = anchor.clone().lerp(fairlead,.5);
    mid.y -= .82;
    const line = new THREE.CatmullRomCurve3([anchor,mid,fairlead]);
    const rope = new THREE.Mesh(new THREE.TubeGeometry(line,18,.052,7,false),rubber);
    scene.add(rope);
    const post = group(anchorX,0,15.1);
    tube(post,steel,0,.34,0,.20,.68);
    tube(post,warning,0,.69,0,.27,.09);
    tube(ship,hardware,x,1.78,-3.89,.17,.36);
  }
  for(const side of [-1,1]) {
    box(ship,hardware,-10,4.26,side*3.12,6.94,.11,.23);
    box(ship,steel,-10,5.15,side*3.44,6.86,.11,.13);
    for(let i=0;i<5;i++) {
      const x=-12.4+i*1.18;
      tube(ship,hardware,x,3.37,side*3.01,.348,.045).rotation.x=Math.PI/2;
      box(ship,steel,x,2.52,side*3.02,.54,.08,.054);
    }
    for(const x of [-13.27,-6.73]) tube(ship,hardware,x,3.04,side*3.08,.065,2.76);
    for(let i=0;i<10;i++) box(ship,stripe,7.5,.98-i*.28,side*4.018,i%2 ? .20 : .38,.07,.048);
    box(ship,hardware,-3,.93,side*4.02,26,.083,.062);
    for(const x of [-11,-4,3]) box(ship,stripe,x,1.27,side*4.018,.86,.13,.055);
  }
  // Opposite pier and silo farm break up the south horizon.
  const pier=group(0,0,113);
  box(pier,steel,0,-1.8,0,224,4.2,13);
  for(const x of [-61,-49,-37,56,68,80]) {
    tube(pier,hardware,x,7,0,5.7,14);
    for(const h of [1,11,13.86]) tube(pier,steel,x,h,0,5.76,.27);
    box(pier,steel,x,14.6,0,12,1,1.6);
  }
  for(const x of [-24,0,24]) {
    box(pier,blueFrame,x,3,0,23,6,11);
    box(pier,steel,x,6,0,23.6,.43,11.8);
    for(let i=-5;i<=5;i++) box(pier,i%3 ? glass : cabin,x+i*2,4.42,-5.55,1.72,.86,.13);
  }

  const crane=group(-9.5,0,-32,-.23);
  // Paired bogie rails, cross ties and a suspended operator cab.
  for(let x=-8;x<=13;x+=1.5) box(crane,steel,x,13.8,0,.15,.15,2.18);
  for(const side of [-1,1]) {
    box(crane,warning,2.5,12.49,side,21,.13,.38);
    box(crane,steel,side*4,12.02,0,.49,.47,2.55);
    box(crane,warning,6,6.42,side*.83,2.6,.33,.13);
    for(const dx of [-1,1]) tube(crane,hardware,6+dx,6.16,side*.63,.125,.38);
  }
  box(crane,steel,-6.05,14.06,0,4.44,.3,3.8);
  box(crane,warning,-6.15,15.02,0,3.54,1.7,2.86);
  box(crane,steel,-6.15,15.96,0,3.8,.21,3.12);
  for(let i=0;i<11;i++) box(crane,steel,-7.55+i*.155,15,1.45,.079,1.06,.08);
  box(crane,steel,4.7,11.93,1.38,2.51,.36,2.99);
  box(crane,warning,4.7,10.72,1.85,2.13,2.14,1.77);
  for(let i=-1;i<=1;i++) box(crane,i ? glass : cabin,4.7+i*.65,10.88,2.76,.58,1.45,.07);
  for(const side of [-1,1]) box(crane,glass,4.7+side*1.084,10.88,1.85,.07,1.45,1.54);
  box(crane,steel,4.7,9.61,1.85,2.27,.16,1.96);
  box(crane,steel,2.5,12.18,1.55,21,.1,1.05);
  for(let x=-8;x<=13;x+=1.5) box(crane,warning,x,12.71,2,.056,1.08,.056);
  for(const y of [12.73,13.25]) box(crane,warning,2.5,y,2,21,.05,.05);
}
