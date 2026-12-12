// Static harbor dressing uses the dock's shared primitive/material batches.
// No animated props, extra lights or per-frame scene work.
export function dressDock({scene, box, tube, group, block, materials, steel, blueFrame, hardware, rubber, warning, buildings}) {
  const {wall, castConcrete, galvanized, wood} = materials;
  function facade(root, width, height, depth) {
    const face=depth/2;
    box(root,castConcrete,0,.22,face+.025,width+.06,.44,.11);
    box(root,galvanized,0,height+.09,0,width+.3,.16,depth+.3);
    box(root,blueFrame,0,height-.15,face+.07,width+.12,.18,.16);
    for(const x of [-width/2+.13,width/2-.13]) {
      tube(root,galvanized,x,height/2,face+.14,.045,height);
      box(root,steel,x,.14,face+.22,.16,.28,.32);
    }
    // Recessed shutter, horizontal slats and an overhanging rain hood.
    box(root,steel,0,1.13,face+.09,1.72,2.26,.16);
    box(root,galvanized,0,1.12,face+.19,1.5,2.12,.05);
    for(let i=0;i<10;i++) box(root,blueFrame,0,.18+i*.205,face+.225,1.5,.024,.035);
    box(root,steel,0,2.4,face+.38,2.1,.10,.8);
    for(const x of [-.86,.86]) box(root,warning,x,1.04,face+.22,.09,2.08,.08);
    if(height>3.6) {
      for(const x of [-width*.27,width*.27]) {
        box(root,steel,x,height-.95,face+.085,width*.32,.88,.08);
        box(root,hardware,x,height-.95,face+.13,width*.28,.66,.025);
        box(root,blueFrame,x,height-.95,face+.16,.045,.72,.04);
        box(root,blueFrame,x,height-.95,face+.16,width*.29,.035,.04);
      }
    }
    // Rooftop extraction unit and louvres, using existing metal materials.
    box(root,steel,width*.22,height+.38,-.32,.95,.58,.8);
    for(let i=0;i<5;i++) box(root,galvanized,width*.22,height+.2+i*.085,.1,.78,.027,.05);
    tube(root,galvanized,-width*.25,height+.48,-.3,.12,.85);
    box(root,steel,-width*.25,height+.93,-.3,.44,.055,.44);
  }
  for(const building of buildings) {
    const root=group(building.x,0,building.z);
    facade(root,3.9,building.height,2.9);
  }
  // Large warehouses sit beyond the perimeter so existing navigation stays open.
  for(const [x,z,width,height,depth,angle] of [[7,-56,25,7.4,8,0],[55,-25,12,8.7,22,-Math.PI/2]]) {
    const root=group(x,0,z,angle);
    box(root,wall,0,height/2,0,width,height,depth);
    box(root,blueFrame,0,height-.25,0,width+.7,.22,depth+.5);
    for(let dx=-width/2+.5;dx<width/2;dx+=2.4) {
      box(root,galvanized,dx,height/2,depth/2+.045,.085,height,.1);
    }
    for(const dx of [-width*.3,0,width*.3]) {
      const bay=group(0,0,0);bay.removeFromParent();root.add(bay);bay.position.x=dx;
      facade(bay,Math.min(6,width/3),height,depth);
      box(bay,castConcrete,0,.5,depth/2+.6,3.2,1,1.3);
      for(const side of [-1,1]) box(bay,rubber,side*1.25,.78,depth/2+1.28,.24,.78,.17);
    }
    block(root,'concrete');
  }
  // Visible signage shares one texture and one instanced primitive batch.
  const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=256;
  const ink=canvas.getContext('2d');ink.fillStyle='#25383c';ink.fillRect(0,0,1024,256);
  ink.fillStyle='#dfaf59';ink.fillRect(12,12,14,232);ink.font='bold 78px sans-serif';
  ink.fillText('NORTH QUAY',58,107);ink.fillStyle='#c6d0c9';ink.font='32px monospace';
  ink.fillText('CARGO TERMINAL / 04',62,169);ink.font='23px monospace';ink.fillText('LOADING BAY   -   AUTHORISED PERSONNEL',62,217);
  // Material/texture creation is supplied by the caller to keep this module simple.
  const signMaterial=materials.harborSign(canvas);
  for(const [x,y,z,w] of [[7,4.5,-51.76,7.5],[-14,2.25,-23.06,2.6],[18.6,2.2,5.94,2.8]]) {
    box(scene,signMaterial,x,y,z,w,w/4,.035).castShadow=false;
  }
  // Cable drums and mooring winches tucked beside the quay fence, with collision.
  for(const [x,z] of [[-24,7.8],[39,8.5],[39,-42]]) {
    const root=group(x,0,z,.12);
    box(root,steel,0,.12,0,1.8,.24,1.15);
    for(const dx of [-.67,.67]) {
      box(root,warning,dx,.52,0,.15,.83,.8);
      const flange=tube(root,wood,dx,.69,0,.47,.10);flange.rotation.z=Math.PI/2;
    }
    const drum=tube(root,rubber,0,.69,0,.32,1.2);drum.rotation.z=Math.PI/2;
    for(let i=0;i<12;i++) {const coil=tube(root,galvanized,-.53+i*.095,.69,0,.335,.025);coil.rotation.z=Math.PI/2;}
    block(root,'metal');
  }
  // Utility pipe rack behind the rear cargo stacks.
  for(const y of [2.7,3.05]) {
    const pipe=tube(scene,galvanized,7,y,-48.5,.065,33);pipe.rotation.z=Math.PI/2;
    for(const x of [-9,0,9,22]) box(scene,steel,x,y-.18,-48.5,.13,.45,.48);
  }
}
