// Accessible buildings use the same individual solids for player movement,
// ground navigation and the map. Never register a whole interior as a box.
export function buildInteriors({group,box,block,materials,steel,blueFrame,hardware,warning,cyan,panel,fixtures}) {
  const {wall,castConcrete,wood,galvanized,rubber}=materials;
  function solid(root,mat,...dims) {
    const mesh=box(root,mat,...dims);
    block(mesh,mat===wood?'wood':mat===wall||mat===castConcrete?'concrete':'metal');
    return mesh;
  }
  function ceiling(root,x,z,y,length) {
    box(root,steel,x,y,z,.34,.1,length+.16);
    box(root,cyan,x,y-.061,z,.21,.023,length).castShadow=false;
    fixtures.push({x:x+root.position.x,z:z+root.position.z,y:y-.07,power:root===hall?1.15:1.62, room:true, level:root===hall ? undefined : Number(y>3)});
  }
  function staircase(root,x,front,run,width) {
    const count=16,rise=2.88/count,tread=run/count;
    for(let i=0;i<count;i++){
      const h=(i+1)*rise,z=front-(i+.5)*tread;
      solid(root,steel,x,h/2,z,width,h,tread);
      box(root,warning,x,h+.003,z+tread*.42,width,.009,.04);
    }
    const rail=x-width/2;
    for(let i=0;i<=4;i++){
      const f=i/4;
      solid(root,steel,rail,1.44*f+.56,front-run*f,.07,2.88*f+1.12,.07);
    }
    for(const h of [.6,1.12]) {
      const bar=box(root,warning,rail,1.44+h,front-run/2,.067,.074,Math.hypot(run,2.88));
      bar.rotation.x=Math.atan2(2.88,run);
    }
    // Short blockers stop side entry without sealing the upper landing.
    for(let i=0;i<8;i++){
      const h=1.12+2.88*(i+1)/8;
      solid(root,blueFrame,rail,h/2,front-run*(i+.5)/8,.05,h-.09,run/8);
    }
  }
  function rail(root,x,z,width) {
    for(const h of [3.38,3.91])solid(root,warning,x,h,z,width,.074,.076);
    for(let i=0;i<=4;i++)box(root,steel,x+width*(i/4-.5),3.4,z,.067,1.07,.067);
  }
  function windowRun(root,z,y,w) {
    solid(root,wall,0,y+.5,z,w,1,.17);
    solid(root,blueFrame,0,y+2.49,z,w,.78,.17);
    box(root,hardware,0,y+.99,z,w,.08,.28);
    for(let j=-2;j<=2;j++)solid(root,steel,j*(w-.14)/4,y+1.54,z,.1,1.14,.18);
  }

  const hall=group(-20,0,-37);
  for(const x of [-4.71,4.71]) {
    for(const z of [-2.77,2.77])solid(hall,blueFrame,x,2.74,z,.18,5.48,.17);
    for(const z of [-1.97,1.97])solid(hall,warning,x,1.09,z,.14,.18,1.89);
  }
  for(const x of [-4.86,-2.25,2.25,4.86]){
    solid(hall,blueFrame,x,2.79,3.14,.115,5.58,.12);
  }
  box(hall,steel,0,5.44,3.32,10.2,.16,.8);
  box(hall,cyan,0,3.45,3.17,2.23,.075,.085);
  for(const x of [-3,0,3])box(hall,cyan,x,2.65,-2.14,1.82,.059,.14);
  solid(hall,wall,0,2.84,-3,10,5.68,.2);
  solid(hall,wall,4.9,2.84,0,.2,5.68,6);
  // West pedestrian entrance and a 4.2 m central loading door.
  for(const side of [-1,1]){
    solid(hall,wall,-4.9,1.25,side*1.97,.2,2.5,2.06);
    solid(hall,wall,side*3.55,2.8,3,2.9,5.6,.2);
    solid(hall,blueFrame,side*2.11,1.75,3.11,.18,3.5,.23);
    box(hall,warning,side*2.11,.65,3.13,.19,1.3,.24);
    for(const y of [.24,.62,1])box(hall,rubber,side*2.11,y,3.26,.19,.14,.02);
    panel(hall,'window',side*3.56,4.41,3.115,2.36,.92);
    panel(hall,'vent',side*3.56,1.27,3.115,1.9,.77);
    ceiling(hall,side*1.9,.1,5.23,3.74);
  }
  solid(hall,wall,-4.9,4.06,0,.2,3.12,6);
  solid(hall,blueFrame,0,4.54,3,4.2,2.12,.21);
  panel(hall,'terminal',0,4.68,3.13,3.79,.94);
  panel(hall,'shutter',0,3.86,3.14,4.14,.67);
  solid(hall,galvanized,0,5.73,0,10.48,.2,6.6);
  for(const z of [-2.65,0,2.65]){
    box(hall,steel,0,5.43,z,9.84,.28,.16);
    for(const side of [-1,1])box(hall,steel,side*4.38,4.97,z,1.23,.12,.16).rotation.z=-side*.75;
  }
  // Mezzanine at the back, with a gap in the guard rail for the stair.
  solid(hall,steel,0,2.8,-2.2,9.66,.16,1.46);
  rail(hall,-.86,-1.5,7.85);
  staircase(hall,3.93,1.53,3,1.7);
  panel(hall,'notice',-2.8,4.06,-2.88,.79,1.02);
  for(const x of [-3.65,-2.08]){
    const rack=group(-20+x,0,-39.21);
    for(const dx of [-.74,.74])for(const dz of [-.52,.52])
      box(rack,blueFrame,dx,1.22,dz,.073,2.44,.073);
    for(const h of [.1,1.29,2.45])box(rack,warning,0,h,0,1.55,.095,1.15);
    for(const y of [.67,1.82]) {
      box(rack,wood,0,y,0,1.32,.93,1);
      for(const dx of [-.48,.48])box(rack,steel,dx,y,0,.041,.96,1.02);
      panel(rack,'cargo',0,y,.508,.46,.34);
    }
    block(rack,'wood');
  }
  for(const side of [-1,1]) {
    const stack=group(-20+side*1.86,0,-36.58);
    box(stack,wood,0,.54,0,1.12,1.08,1.28);
    for(const x of [-.41,.41])box(stack,steel,x,.54,0,.045,1.11,1.31);
    panel(stack,'cargo',0,.63,.649,.52,.35);
    block(stack,'wood');
  }

  // Wall services stay within the existing columns, rack and desk footprints.
  panel(hall,'inspection',-.91,1.51,-2.886,.48,.59);
  panel(hall,'power',.02,1.48,-2.883,.61,.86);
  for(const x of [-.15,.15])box(hall,hardware,x,2.33,-2.854,.041,.88,.046);
  for(const y of [.35,.71,2.08])box(hall,hardware,.016,y,-2.842,.43,.023,.057);
  for(const side of [-1,1]){
    const x=side*2.39;
    box(hall,blueFrame,x,1.21,2.856,.39,.94,.076);
    box(hall,steel,x,1.55,2.793,.34,.049,.1);
    box(hall,warning,x,1.31,2.795,.33,.31,.045);
    box(hall,rubber,x,1.32,2.767,.25,.042,.016);
    panel(hall,'warning',x,1.78,2.855,.34,.31,Math.PI);
  }

  const office=group(23,0,-4.2);
  for(const x of [-2.9,2.9]){
    box(office,blueFrame,x,2.88,3.706,.153,5.78,.165);
    solid(office,steel,x,2.88,3.811,.061,5.78,.073);
  }
  box(office,blueFrame,0,3.04,3.714,6.21,.16,.21);
  box(office,blueFrame,0,5.66,3.714,6.21,.18,.21);
  for(const x of [-1.96,1.96]){
    solid(office,steel,x,1.195,3.75,1.87,.105,.22);
    box(office,steel,x,2.12,3.75,1.87,.105,.22);
    panel(office,'brick',x,.465,3.7,1.82,.87);
  }
  // Ground-floor lobby links the two east lanes.
  for(const side of [-1,1]) {
    solid(office,castConcrete,side*1.96,1.42,3.6,2.08,2.84,.18);
    solid(office,wall,-2.94,1.42,side*2.21,.16,2.84,2.78);
    panel(office,'window',side*1.96,1.64,3.705,1.68,.81);
    panel(office,'window',side*1.96,1.64,3.491,1.68,.81,Math.PI);
    solid(office,wall,side*2.94,4.32,0,.16,2.88,7.22);
    for(const z of [-2.38,0,2.38])panel(office,'window',side*3.031,4.46,z,2.04,1.06,side*Math.PI/2);
  }
  solid(office,wall,2.94,1.42,0,.16,2.84,7.2);
  solid(office,wall,0,1.42,-3.6,6,2.84,.18);
  solid(office,blueFrame,0,2.61,3.6,1.94,.43,.2);
  solid(office,steel,0,2.52,3.97,2.51,.11,.98);
  panel(office,'office',0,2.76,3.72,2.08,.34);
  box(office,cyan,0,2.45,3.98,1.12,.03,.12);
  windowRun(office,3.6,2.88,6);
  windowRun(office,-3.6,2.88,6);
  solid(office,blueFrame,0,5.86,0,6.42,.22,7.64);
  solid(office,steel,-.93,2.8,0,4.1,.16,7.2);
  solid(office,steel,2.03,2.8,-2.84,1.84,.16,1.52);
  solid(office,steel,2.03,2.8,2.96,1.84,.16,1.28);
  rail(office,2,2.34,1.72);
  staircase(office,2,2.32,4.4,1.76);
  for(const y of [0,2.88]) {
    ceiling(office,-.82,0,y+2.61,2.55);
    const desk=group(21.63,y,-6.19);
    box(desk,wood,0,.8,0,2.22,.094,.86);
    for(const x of [-.93,.93])box(desk,blueFrame,x,.38,0,.29,.76,.78);
    for(const x of [-.49,.49]) {
      box(desk,steel,x,.99,0,.09,.32,.1);
      box(desk,rubber,x,1.28,0,.88,.54,.08);
      box(desk,blueFrame,x,1.28,.045,.816,.477,.02);
      panel(desk,'display',x,1.28,.061,.816,.477);
      box(desk,rubber,x,.87,.29,.58,.04,.18);
    }
    block(desk,'wood');
    box(desk,rubber,0,.46,.192,.51,.088,.43);
    box(desk,blueFrame,0,.233,.17,.07,.44,.07);
    box(desk,rubber,0,.044,.17,.46,.06,.39);
    for(let i=0;i<4;i++)box(desk,i===3?warning:steel,.91,.862+i*.016,.204,.271,.015,.37).rotation.y=.1*i;
    panel(office,'inspection',.36,y+1.5,-3.489,.52,.61);
    panel(office,'notice',-2.84,y+1.48,1.8,.79,1.06,Math.PI/2);
  }
  solid(office,blueFrame,-2.54,3.82,.12,.52,1.88,1.81);
  panel(office,'vent',-2.268,3.99,.12,1.62,1.21,Math.PI/2);
}
