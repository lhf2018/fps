import { buildInteriors } from './dock-interiors.js';
import {createDockDetailAtlas} from './dock-detail-atlas.js';

// Static harbor dressing uses the dock's shared primitive/material batches.
// No animated props, extra lights or per-frame scene work.
export function dressDock({renderer,isDay,scene, box, tube, group, block, materials, steel, blueFrame, hardware, rubber, warning, cyan, buildings, containerDoors, fixtures}) {
  const {wall, castConcrete, galvanized, wood} = materials;
  const details=createDockDetailAtlas(renderer,isDay);
  function panel(root,kind,x,y,z,w,h,angle=0){
    if(kind==='brick'){
      box(root,materials.masonry,x,y,z,w,h,.018).rotation.y=angle;
      return;
    }
    details.panel(root,kind,x,y,z,w,h,angle);
  }
  // Register individual solids after their parent transforms are set.
  // Group-wide bounds would also fill the open space below each canopy.
  function solidBox(...args) {
    const part=box(...args);
    block(part,part.material===castConcrete ? 'concrete' : 'metal');
    return part;
  }
  function facade(root, width, height, depth) {
    const face=depth/2;
    box(root,castConcrete,0,.22,face+.025,width+.06,.44,.11);
    solidBox(root,galvanized,0,height+.09,0,width+.3,.16,depth+.3);
    box(root,blueFrame,0,height-.15,face+.07,width+.12,.18,.16);
    for(const x of [-width/2+.13,width/2-.13]) {
      block(tube(root,galvanized,x,height/2,face+.14,.045,height));
      solidBox(root,steel,x,.14,face+.22,.16,.28,.32);
    }
    // Recessed shutter, horizontal slats and an overhanging rain hood.
    const sill=depth>5 ? 1 : 0;
    solidBox(root,steel,0,1.13+sill,face+.09,1.72,2.26,.16);
    solidBox(root,galvanized,0,1.12+sill,face+.19,1.5,2.12,.05);
    panel(root,'shutter',0,1.12+sill,face+.23,1.5,2.12);
    solidBox(root,steel,0,2.4+sill,face+.38,2.1,.10,.8);
    for(const x of [-.86,.86]) box(root,warning,x,1.04+sill,face+.22,.09,2.08,.08);
    for(const side of [-1,1]) {
      box(root,steel,side*.79,sill+2.17,face+.41,.055,.06,.79).rotation.x=-.60;
      box(root,hardware,side*.78,sill+1.09,face+.242,.044,2.16,.068);
    }
    box(root,steel,0,sill+.048,face+.272,1.53,.085,.076);
    if(height>3.6) {
      for(const x of [-width*.27,width*.27]) {
        panel(root,'window',x,height-.95,face+.16,width*.32,.88);
      }
    }
    // Rooftop extraction unit and louvres, using existing metal materials.
    solidBox(root,steel,width*.22,height+.38,-.32,.95,.58,.8);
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
    block(box(root,wall,0,height/2,0,width,height,depth),'concrete');
    box(root,blueFrame,0,height-.25,0,width+.7,.22,depth+.5);
    for(let dx=-width/2+.5;dx<width/2;dx+=2.4) {
      box(root,galvanized,dx,height/2,depth/2+.045,.085,height,.1);
    }
    for(const dx of [-width*.3,0,width*.3]) {
      const bay=group(0,0,0);bay.removeFromParent();root.add(bay);bay.position.x=dx;
      facade(bay,Math.min(6,width/3),height,depth);
      const face=depth/2;
      solidBox(bay,blueFrame,0,3.91,face+1.06,3.52,.14,2.26);
      box(bay,galvanized,0,4.01,face+1.06,3.6,.07,2.34);
      for (const side of [-1,1]) {
        box(bay,steel,side*1.48,3.3,face+.82,.09,.11,1.89).rotation.x=-.61;
        box(bay,steel,side*1.48,3.77,face+1.04,.10,.13,2.1);
        box(bay,warning,side*1.48,.95,face+1.26,.24,.105,.12);
      }
      panel(bay,'bay',0,4.34,face+.12,1.88,.44);
      solidBox(bay,castConcrete,0,.5,depth/2+.6,3.2,1,1.3);
      for(const side of [-1,1]) box(bay,rubber,side*1.25,.78,depth/2+1.28,.24,.78,.17);
    }
  }
  // Terminal name boards, repeated on the offices with the same opaque atlas.
  for(const [x,y,z,w,kind] of [[7,5.29,-51.76,5.2,'terminal'],[19.65,2.32,5.94,2.0,'office']]) {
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
    block(pipe);
  }
  for(const x of [-9,0,9,17,23]) {
    solidBox(scene,steel,x,1.57,-48.72,.145,3.14,.145);
    box(scene,castConcrete,x,.14,-48.72,.32,.28,.32);
    for(const y of [2.7,3.05]) {
      box(scene,steel,x,y-.11,-48.49,.14,.09,.61);
      tube(scene,hardware,x,y,-48.5,.091,.14).rotation.z=Math.PI/2;
    }
  }
  // Separate the projecting sills and rain hoods from the office walls.
  for(const [x,z,width,depth] of [[-17.2,-13.8,3.7,4.7],[18.6,4,5.2,3.7]]) {
    const hut=group(x,0,z),face=depth/2+.14;
    panel(hut,'door',-width*.24,1.06,face+.006,.88,2.06);
    panel(hut,'window',width*.19,1.64,face+.005,width*.48,.78);
    for(const side of [-1,1]) {
      panel(hut,'window',side*(width/2+.008),1.65,-.18,depth*.55,.9,side*Math.PI/2);
      solidBox(hut,blueFrame,side*(width/2+.06),1.13,-.18,.12,.10,depth*.61);
      box(hut,galvanized,side*(width/2-.09),1.35,-depth/2+.09,.10,2.6,.10);
    }
    panel(hut,'brick',0,.36,face-.015,width,.6);
    panel(hut,'notice',width*.39,1.15,face+.01,.46,.62);
    solidBox(hut,blueFrame,-width*.24,2.43,depth/2+.35,1.45,.09,.9);
    solidBox(hut,steel,width*.25,3.02,-.35,1.14,.43,.81);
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
    for(const dx of [-.6,.6])panel(scene,'cargo',x+dx,.6,z+.566,.48,.38);
  }
  for(let i=0;i<4;i++) {
    const x=-14+i*4.3;
    for(const side of [-1,1]) {
      solidBox(scene,steel,x+side*1.46,1.14,-23.044,.129,2.28,.155);
      box(scene,warning,x+side*1.46,.58,-22.956,.137,1.16,.044);
      solidBox(scene,rubber,x+side*1.11,.38,-23.02,.24,.58,.19);
    }
    solidBox(scene,galvanized,x,.596,-23.02,2.82,.076,.24);
    panel(scene,'bay',x,2.63,-23.04,1.42,.22);
    panel(scene,'shutter',x,1.45,-23.035,2.7,1.61);
  }
  // Recessed service panels along the inspection deck.
  for (const side of [-1,1]) {
    const x=31+side*3.018;
    for (const z of [-15.4,-12,-8.6]) {
      solidBox(scene,steel,x,.98,z,.074,1.04,1.72);
      panel(scene,'vent',x+side*.044,.98,z,1.56,.87,side*Math.PI/2);
      solidBox(scene,galvanized,x,1.55,z,.22,.055,1.88);
    }
    for (const dz of [-4.9,-3.5,0,3.5,4.9]) {
      box(scene,steel,x,.98,-12+dz,.11,1.96,.092);
    }
    for (const dx of [-2.22,2.22]) {
      const face=-12+side*5.04;
      solidBox(scene,steel,31+dx,.96,face,1.18,1.48,.08);
      panel(scene,'power',31+dx,.96,face+side*.045,1.09,1.39,side===1?0:Math.PI);
    }
  }
  // West service shed. Keep the central aisle and both side entrances open.
  const shed=group(-22,0,2);
  solidBox(shed,galvanized,0,3.48,0,6.1,.14,4.86);
  for(const side of [-1,1]) {
    solidBox(shed,blueFrame,0,3.32,side*2.3,6.08,.22,.16);
    box(shed,blueFrame,side*2.98,3.32,0,.12,.22,4.6);
    for(const end of [-1,1]) {
      const x=side*2.68,z=end*2.02;
      solidBox(shed,steel,x,1.65,z,.19,3.3,.19);
      box(shed,warning,x,.53,z,.206,.94,.206);
      for(const y of [.28,.62,.96]) box(shed,rubber,x,y,z,.21,.11,.21);
      box(shed,steel,x-side*.4,2.92,z,1.16,.1,.11).rotation.z=-side*.74;
      box(shed,hardware,x,.075,z,.36,.15,.36);
    }
    box(shed,steel,side*1.36,3.27,0,.13,.24,4.64);
    box(shed,cyan,side*1.36,3.135,0,.096,.035,1.58);
  }
  solidBox(shed,wall,0,1.6,-2.06,5.32,3.2,.16);
  panel(shed,'window',0,2.33,-1.968,4.89,.88);
  panel(shed,'service',0,3.18,2.48,2.64,.52);
  box(shed,steel,0,3.18,2.41,2.74,.61,.12);
  solidBox(shed,blueFrame,-.74,.49,-1.54,3.36,.98,.84);
  solidBox(shed,wood,-.74,1.035,-1.54,3.5,.11,.94);
  for(const x of [-1.86,-.74,.38]) {
    for(const y of [.23,.51,.79]) {
      box(shed,steel,x,y,-1.102,1.04,.24,.04);
      box(shed,hardware,x,y+.045,-1.066,.45,.034,.044);
    }
  }
  solidBox(shed,steel,1.82,1.01,-1.56,1.13,2.02,.76);
  panel(shed,'power',1.82,1.01,-1.17,1.04,1.87);
  for(const x of [-1.95,-1.5,-1.05]) {
    tube(shed,warning,x,1.24,-1.64,.105,.3);
    tube(shed,hardware,x,1.405,-1.64,.11,.035);
  }

  fixtures.push({x:-22,z:1.6,power:isDay ? .12 : .45});
  // Wall-mounted tool board below the clerestory.
  box(shed,blueFrame,-.74,1.52,-1.945,3.42,.64,.06);
  for(let i=0;i<8;i++){
    const x=-.88+i*.19;
    const size=.16+.026*i;
    box(shed,hardware,x,1.73-size/2,-1.89,.028,size,.035);
    box(shed,warning,x,1.7-size,-1.89,.049,.105,.045);
    box(shed,steel,x,1.74,-1.89,.112,.045,.049);
  }
  panel(shed,'notice',-1.94,1.55,-1.90,.64,.52);

  // Northeast pump island. Each vessel has its own concrete plinth.
  const pumps=group(34.3,0,-40);
  for(const side of [-1,1]) {
    const x=side*2.06;
    solidBox(pumps,castConcrete,x,.17,0,2.92,.34,2.92);
    block(tube(pumps,galvanized,x,2.46,0,1.34,4.24));
    for(const y of [.46,1.64,3.04,4.52]) tube(pumps,steel,x,y,0,1.378,.088);
    tube(pumps,blueFrame,x,3.72,0,1.35,.35);
    tube(pumps,hardware,x,4.65,0,.66,.16);
    tube(pumps,steel,x,4.82,0,.44,.23);
    box(pumps,steel,x,2.33,1.34,1.12,.72,.06);
    panel(pumps,'notice',x,2.33,1.38,1.04,.65);
    const port=tube(pumps,blueFrame,x,.91,1.56,.128,.66);
    port.rotation.x=Math.PI/2;
    block(port);
    tube(pumps,steel,x,.91,1.83,.2,.084).rotation.x=Math.PI/2;
    block(tube(pumps,steel,x+side*1.39,2.47,0,.083,4.9));
    tube(pumps,steel,x+side*.75,4.84,0,.083,1.28).rotation.z=Math.PI/2;
  }
  const header=tube(pumps,blueFrame,0,.91,1.91,.132,4.38);
  header.rotation.z=Math.PI/2;
  block(header);
  for(const x of [-1,1]) {
    solidBox(pumps,steel,x,.4,1.91,.12,.8,.18);
    tube(pumps,hardware,x,.91,1.91,.198,.1).rotation.z=Math.PI/2;
    block(tube(pumps,steel,x,1.15,1.91,.047,.45));
    block(tube(pumps,warning,x,1.39,1.91,.21,.05));
  }
  for (const {root,length} of containerDoors) {
    const x=length/2+.111;
    panel(root,'rating',x,1.84,-1.735,.425,.56,Math.PI/2);
    panel(root,'warning',x,.59,-.58,.36,.33,Math.PI/2);
  }
  panel(pumps,'inspection',-.62,.98,2.06,.34,.42);
  // Downpipes sit against the corner posts and feed the eave basins.
  for(const [x,z,h] of [[-14.94,-33.59,5.78],[-25.06,-33.59,5.78],[20,-.24,5.92],[26,-.24,5.92]]){
    tube(scene,galvanized,x,h*.5+.07,z,.064,h-.14);
    for(const y of [.27,h*.49,h-.18])tube(scene,hardware,x,y,z,.081,.071);
    tube(scene,galvanized,x,.14,z+.069,.064,.21).rotation.x=-1.04;
  }
  buildInteriors({group,box,block,materials,steel,blueFrame,hardware,warning,cyan,panel,fixtures});
  details.finish(scene);

}
