import {createDockDetailAtlas} from './dock-detail-atlas.js';

// Static harbor dressing uses the dock's shared primitive/material batches.
// No animated props, extra lights or per-frame scene work.
export function dressDock({renderer,scene, box, tube, group, block, materials, steel, blueFrame, hardware, rubber, warning, buildings}) {
  const {wall, castConcrete, galvanized, wood} = materials;
  const details=createDockDetailAtlas(renderer);
  const panel=(root,kind,x,y,z,w,h,angle=0)=>details.panel(root,kind,x,y,z,w,h,angle);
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
    panel(root,'shutter',0,1.12,face+.23,1.5,2.12);
    box(root,steel,0,2.4,face+.38,2.1,.10,.8);
    for(const x of [-.86,.86]) box(root,warning,x,1.04,face+.22,.09,2.08,.08);
    if(height>3.6) {
      for(const x of [-width*.27,width*.27]) {
        panel(root,'window',x,height-.95,face+.16,width*.32,.88);
      }
    }
    // Rooftop extraction unit and louvres, using existing metal materials.
    box(root,steel,width*.22,height+.38,-.32,.95,.58,.8);
    panel(root,'vent',width*.22,height+.38,.086,.78,.43);
    // Narrow roof stacks use a box section; no extra round-pipe vertices.
    box(root,galvanized,-width*.25,height+.48,-.3,.18,.85,.18);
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
  // Terminal name boards, repeated on the offices with the same opaque atlas.
  for(const [x,y,z,w,kind] of [[7,4.5,-51.76,7.5,'terminal'],[-14,2.25,-23.06,2.6,'bay'],[19.65,2.32,5.94,2.0,'office']]) {
    panel(scene,kind,x,y,z,w,w/4);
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
    panel(root,'coils',0,.69,.326,1.15,.48);
    panel(root,'coils',0,.69,-.326,1.15,.48,Math.PI);
    block(root,'metal');
  }
  // Utility pipe rack behind the rear cargo stacks.
  for(const y of [2.7,3.05]) {
    const pipe=tube(scene,galvanized,7,y,-48.5,.065,33);pipe.rotation.z=Math.PI/2;
    for(const x of [-9,0,9,22]) box(scene,steel,x,y-.18,-48.5,.13,.45,.48);
  }
  // Give the two player-height offices full side elevations, service doors and
  // maintenance fittings. Everything stays within the existing hut footprints.
  for(const [x,z,width,depth] of [[-17.2,-13.8,3.7,4.7],[18.6,4,5.2,3.7]]) {
    const hut=group(x,0,z),face=depth/2+.14;
    panel(hut,'door',-width*.24,1.06,face,.88,2.06);
    panel(hut,'window',width*.19,1.64,face+.005,width*.48,.78);
    for(const side of [-1,1]) {
      panel(hut,'window',side*(width/2+.008),1.65,-.18,depth*.55,.9,side*Math.PI/2);
      box(hut,blueFrame,side*(width/2+.06),1.13,-.18,.12,.10,depth*.61);
      box(hut,galvanized,side*(width/2-.09),1.35,-depth/2+.09,.10,2.6,.10);
    }
    panel(hut,'brick',0,.36,face-.015,width,.6);
    panel(hut,'notice',width*.39,1.15,face+.01,.46,.62);
    box(hut,blueFrame,-width*.24,2.43,depth/2+.35,1.45,.09,.9);
    box(hut,steel,width*.25,3.02,-.35,1.14,.43,.81);
    panel(hut,'vent',width*.25,3.02,.061,1.0,.33);
    box(hut,steel,-width*.32,2.89,-.4,.08,.32,.08);
  }
  // A raised customs control cabin beyond the west fence adds a recognisable
  // silhouette, with a screened equipment plinth and a steel access stair.
  const tower=group(-32,0,-14,.14);
  box(tower,castConcrete,0,.28,0,5.2,.56,5.1);
  for(const dx of [-1.9,1.9])for(const dz of [-1.8,1.8])box(tower,steel,dx,-.4,dz,.21,5.6,.21);
  box(tower,wall,0,3.65,0,4.8,2.5,4.5);
  box(tower,blueFrame,0,5.0,0,5.3,.18,5);
  box(tower,steel,0,2.47,0,5.3,.18,5);
  for(const side of [-1,1]) {
    panel(tower,'window',0,4.05,side*2.26,4.3,1.2,side===1?0:Math.PI);
    panel(tower,'window',side*2.41,4.05,0,3.9,1.2,side*Math.PI/2);
    box(tower,blueFrame,0,3.29,side*2.31,4.8,.11,.15);
  }
  panel(tower,'office',0,2.85,2.27,2.6,.38);
  for(let i=0;i<9;i++)box(tower,steel,3.15,(i+.5)*.26,3.0-i*.37,1.2,.10,.39);
  block(tower,'concrete');
  // East-side transformer house sits behind the boundary: no new corridor
  // obstacles, AI paths or dynamic lights.
  const power=group(46.2,0,-14,-Math.PI/2);
  box(power,castConcrete,0,1.35,0,5,2.7,3.3);
  box(power,blueFrame,0,2.79,0,5.5,.18,3.8);
  for(const x of [-1.55,0,1.55]) {
    panel(power,'power',x,1.43,1.66,1.36,2.1);
    box(power,steel,x,.18,1.8,1.41,.22,.43);
  }
  panel(power,'vent',-2.51,1.6,0,2.5,1.3,-Math.PI/2);
  box(power,galvanized,0,3.04,0,2.1,.36,1.1);
  panel(power,'vent',0,3.04,.56,1.95,.29);
  block(power,'concrete');
  // Roof monitors on the rear warehouse make the mass read as industrial bays.
  const roof=group(7,0,-56);
  for(const x of [-8,0,8]) {
    box(roof,blueFrame,x,7.9,0,4.8,.8,2.6);
    panel(roof,'window',x,7.9,1.31,4.48,.55);
    box(roof,galvanized,x,8.37,0,5.05,.12,2.8);
  }
  // Labels and inspection markings enrich existing cargo without new geometry
  // for every stencil letter or strap buckle.
  for(const [x,z] of [[38,-16],[25,-24],[15,-37],[-12,-40],[35,-32]]) {
    for(const dx of [-.6,.6])panel(scene,'cargo',x+dx,.6,z+.492,.48,.38);
  }
  for(let i=0;i<4;i++) {
    const x=-14+i*4.3;
    panel(scene,'bay',x,2.4,-23.04,1.6,.33);
    panel(scene,'shutter',x,1.45,-23.035,2.7,1.61);
  }
  details.finish(scene);

}
