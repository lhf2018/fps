import * as T from 'three';

// East service trench. The same footprint is used for rendering, shots,
// support, projectiles and AI. Stair treads are ordinary collision boxes.
export function inTrench(x,z){return Math.abs(x-38)<1.6 && Math.abs(z+10)<13;}
export function trenchHeight(x,z){
  if(!inTrench(x,z))return 0;
  return -.2*Math.min(16,Math.ceil((13-Math.abs(z+10))/.4));
}

// A continuous ridgeline with steep exposed rock and a broken snow line.
function mountainRange(scene){
  const geo=new T.PlaneGeometry(1,1,360,36);
  const pos=geo.attributes.position,colors=[];
  for(let i=0;i<pos.count;i++){
    const a=pos.getX(i)*Math.PI*2,u=pos.getY(i)+.5;
    const ridge=24+7*Math.sin(a*5)+5*Math.cos(a*13)+3*Math.sin(a*27)+1.3*Math.sin(a*61);
    const crease=Math.sin(a*52+u*3)+.7*Math.cos(a*77-u*6)+.42*Math.cos(a*114+u*14);
    const r=41+u*24+crease*2.3;
    const h=-4+u*ridge+crease*1.6;
    pos.setXYZ(i,7+r*Math.sin(a),h,-17+r*Math.cos(a));
    const cover=T.MathUtils.smoothstep(h+crease*6,5,14);
    colors.push(.15+.68*cover,.19+.69*cover,.23+.73*cover);
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.computeVertexNormals();
  scene.add(new T.Mesh(geo,new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true,roughness:.95})));
}

// The objective coordinates, spawn rows and navigation grid are shared.
// These layouts leave the three capture circles and both spawn rows open.
const layouts={
  factory:[[-9,-4,6,3,3.6],[7,-10,5,7,3.4],[-9,-22,7,4,4],[3,-21,4,3,3],[18,-14,3,8,4]],
  town:[[-5,-12,5,7,4],[8,-4,6,4,5],[-15,-21,7,6,4],[2,-24,7,4,4],[11,-15,4,5,6],[-18,-4,4,5,4]],
  city:[[-9,-6,4,8,8],[7,-15,6,11,10],[-7,-22,8,5,7],[18,-7,6,8,9],[1,-14,2,5,2]],
  alpine:[[-12,-5,5,3,3],[10,-11,5,5,3],[-8,-21,4,4,3],[5,-26,3,2,2],[17,-18,3,2,2]],
};

export function buildArena(id,{scene,block,box,tube,steel,lineMaterial,materials,isDay,solid}){
  const factory=id==='factory',town=id==='town',city=id==='city',snow=id==='alpine';
  const {wood,rubber,galvanized,castConcrete:concrete}=materials;
  const face=(town?materials.masonry:city?concrete:galvanized).clone();
  face.color.set(town?0xffd198:city?0x546480:snow?0xacc5db:0x74898a);
  materials.floor.color.set(town?0xffce92:city?0x59616a:snow?0xf3f9ff:0x968f81);
  if(snow)materials.floor.color.multiplyScalar(2.3);
  const accent=solid(town?0x246e75:snow?0xd84c21:city?0x29263f:0xe49b25,.64,.28);
  const trim=snow?solid(0xe8f5ff,.93):town?solid(0xf6daaa,.92):steel;
  const glass=solid(0x172e39,.24,.6);
  const strip=new T.MeshStandardMaterial({emissive:city?0x55e9ff:0xffdc89,emissiveIntensity:isDay?.7:2.6});
  const pink=new T.MeshStandardMaterial({emissive:0xff4886,emissiveIntensity:isDay?.7:2.6});
  strip.userData.bloom=pink.userData.bloom=true;
  const slab=(m,x,y,z,w,h,d)=>box(scene,m,x,y,z,w,h,d);
  function wall(m,x,y,z,w,h,d,surface='metal'){
    const mesh=slab(m,x,y,z,w,h,d);
    block(mesh,surface);
    return mesh;
  }
  function building(x,z,w,d,h,playable=true){
    if(playable)wall(face,x,h/2,z,w,h,d,town||city?'concrete':'metal');
    else slab(face,x,h/2,z,w,h,d);
    slab(trim,x,h+.09,z,w+.38,.18,d+.38);
    for(const s of [-1,1]){
      const front=z+s*(d/2+.055);
      slab(accent,x,.35,front,w,.42,.1);
      if(factory||snow){
        slab(steel,x,1.25,front,Math.min(w*.68,3),2.5,.12);
        for(let y=.2;y<2.48;y+=.28)slab(rubber,x,y,front+s*.07,Math.min(w*.68,3),.026,.03);
        slab(strip,x,2.62,front+s*.12,1.35,.09,.14);
        for(let k=-w/2+.1;k<w/2;k+=.42)slab(trim,x+k,h/2,z+s*(d/2+.02),.035,h,.04);
      }else{
        for(let y=1.6;y<h-.4;y+=2.8)for(let k=-w/2+.9;k<w/2-.3;k+=1.65){
          slab(glass,x+k,y,front,1,1.24,.13);
          slab(trim,x+k,y-.64,front,.99,.09,.34);
          slab(city && Math.cos(x+k+y)>.15?strip:accent,x+k,y,front+s*.08,.08,1.2,.05);
        }
        slab(city?(x>0?pink:strip):accent,x,2.75,front,w,.14,.38);
        if(town)for(let k=-w/2+.25;k<w/2;k+=.5)slab(wood,x+k,h-.25,front,.14,.17,.54);
      }
    }
  }
  for(const b of layouts[id])building(...b);
  for(const s of [-1,1]){
    const z=s>0?12:-47;
    wall(concrete,7,2,z,70,4,.6,'concrete');
    wall(concrete,s>0?41:-26,2,-17,.6,4,60,'concrete');
    for(let i=0;i<8;i++){
      const h=city?11+(7*i%13):town?5+i%4:6+i%3;
      building(-23+i*8.6,z+s*4,8,6,h,false);
      building(s>0?45:-30,-43+i*7.3,6,7,h,false);
    }
  }
  // Interrupt the long eastern lane for large teams.
  for(const [x,z] of [[29,0],[33,-20],[25,-30],[factory?-23:-21,-15],[0,-36]]){
    building(x,z,6,4,3.5);
  }
  if(factory||city){
    // Covered lower passage under a raised production floor. Two flights,
    // each step below the player's 24 cm maximum step height.
    const x=factory?-19:22;
    wall(steel,x,2.9,-13,4,.2,14);
    for(const s of [-1,1]){
      for(let i=0;i<15;i++){
        const h=(i+1)*.2;
        wall(steel,x,h/2,-13+s*(7+(14.5-i)*.36),3,h,.36);
        slab(lineMaterial,x,h+.004,-13+s*(7+(14.9-i)*.36),3,.008,.06);
      }
      const side=x+1.87*s;
      for(let i=0;i<7;i++){
        const z=-19+i*2;
        if(i%3===0)wall(steel,side,1.45,z,.24,2.9,.24);
        slab(accent,side,3.48,z,.07,.96,.07);
      }
      for(const y of [3.42,3.92])wall(accent,side,y,-13,.075,.065,14);
      wall(concrete,side,1.37,-13,.18,2.74,6,'concrete');
      slab(strip,x,2.77,-13+s*4,1.8,.055,.16);
    }
    if(factory){
      wall(concrete,38,-3.3,-10,3.2,.2,26,'concrete');
      wall(concrete,38,-.16,-10,3.2,.32,12,'concrete');
      for(const s of [-1,1]){
        wall(concrete,38+s*1.7,-1.05,-10,.2,4.5,26,'concrete');
        slab(accent,38+s*1.7,1.22,-10,.23,.06,26);
        for(let n=0;n<15;n++){
          const h=3-.2*n,z=-10+s*(12.8-n*.4);
          wall(steel,38,-3.2+h/2,z,3.2,h,.4);
          slab(accent,38,-3.2+h+.003,z+s*.15,3.16,.006,.06);
        }
        slab(accent,38+s*1.57,-2.2,-10,.05,.14,12);
        for(const z of [-15,-10,-5])slab(strip,38+s*1.48,-.4,z,.12,.08,1.85);
        for(const x of [36.32,39.68])wall(steel,x,1.8,-10+s*12.8,.18,3.6,.22);
        wall(steel,38,3.57,-10+s*12.8,3.5,.35,.22);
        slab(strip,38,3.57,-10+s*12.93,2.6,.08,.05);
      }
      for(const x of [-3.6,3.6]){
        slab(lineMaterial,x,.001,-12,.085,.01,38);
        for(let z=-29;z<=6;z+=.75)slab(rubber,x+.16,.002,z,.12,.01,.38).rotation.y=-.61;
        for(const y of [6.7,7.1]){
          tube(scene,y<7?accent:steel,x,y,-12,.16,37).rotation.x=Math.PI/2;
          for(let z=-29;z<7;z+=2)tube(scene,rubber,x,y,z,.2,.07).rotation.x=Math.PI/2;
        }
      }
      for(const z of [-27,-17,-7,3]){
        for(const side of [-1,1])wall(steel,side*15,4,z,.32,8,.32);
        slab(accent,0,7.65,z,31,.62,.32);
        slab(steel,0,5.9,z,30,.18,.26);
        for(let i=-14;i<=14;i+=2)slab(steel,i,6.7,z,.12,2.54,.18).rotation.z=i%4?.9:-.9;
        slab(strip,0,7.26,z,4,.08,.3);
      }
      for(const side of [-1,1])wall(galvanized,side*10,8.2,-12,11,.16,33);
      for(const x of [-4,5]){
        wall(steel,x,.47,-16,1.35,.94,5);
        for(let i=0;i<20;i++)tube(scene,i%4?rubber:accent,x,1,-18.38+i*.25,.113,1.38).rotation.z=Math.PI/2;
      }
    }else{
      for(const x of [-2.8,2.8])for(let z=-32;z<7;z+=3)slab(lineMaterial,x,.005,z,.11,.01,1.4);
      for(const z of [-26,-2])for(let i=-3;i<=3;i++)slab(trim,i,.006,z,.56,.012,3.1);
    }
  }
  if(town){
    for(const [x,z,,,top] of layouts.town.slice(0,4)){
      for(let k=0;k<4;k++)slab(wood,x-1.8+k*1.2,top+.82,z,.12,1.6,.12);
      for(let k=0;k<11;k++)slab(k%2?accent:trim,x-2+k*.4,top+1.65,z,.402,.045,3).rotation.x=.11;
    }
    for(const [x,z] of [[-14,-17],[1,-18],[14,-8]]){
      for(const s of [-1,1])wall(face,x+s*2.8,1.8,z,.65,3.6,.86,'concrete');
      wall(trim,x,3.6,z,6.7,.62,.94,'concrete');
      for(let i=-4;i<=4;i++)slab(i%2?accent:trim,x+i*.58,3.22,z+.7,.58,.05,2).rotation.x=.15;
    }
  }
  if(snow){
    mountainRange(scene);
    for(let i=0;i<18;i++){
      const x=i%2?-17:17,z=6-2*i;
      slab(accent,x,.82,z,.075,1.64,.075);
      for(let j=0;j<3;j++)slab(trim,x,1.52-.32*j,z,.079,.14,.079);
    }
    for(const x of [-18,21]){
      wall(steel,x,3.8,-25,.6,7.6,.6);
      const dome=new T.Mesh(new T.IcosahedronGeometry(2.8,1),trim);
      dome.position.set(x,7,-25);scene.add(dome);
      for(let j=0;j<6;j++)slab(accent,x,1+j,-25,.66,.25,.66);
    }
  }
  return buildProps(scene,wall,wood,rubber,steel,strip,isDay,id);
}

function buildProps(scene,wall,wood,rubber,steel,strip,isDay,id){
  const items=[],point=new T.Vector3();
  function prop(kind,mesh,x,y,z,light){
    mesh.position.set(x,y,z);
    scene.add(mesh);
    const bounds=new T.Box3().setFromObject(mesh);
    items.push({kind,mesh,bounds,light});
  }
  const pane=new T.MeshStandardMaterial({color:0x9dd9eb,roughness:.16,transparent:true,opacity:.32,depthWrite:false});
  const red=new T.MeshStandardMaterial({color:0xbc2d16,roughness:.46});
  const displays={
    factory:[[-3,-2],[3,-28],[-12,-16],[21,-10]],
    town:[[-8,1],[-3,-28],[10,-20],[20,-5]],
    alpine:[[-10,-1],[3,-30],[-14,-17],[23,-9]],
    city:[[-4,-4],[5,-29],[-10,-14],[16,-16]],
  };
  for(const [index,[x,z]] of displays[id].entries()){
    // Only the permanent base blocks movement. The pane and boards above
    // it are penetrable, so breaking them cannot invalidate the nav grid.
    wall(steel,x,.45,z,2.8,.9,.68);
    prop('glass',new T.Mesh(new T.BoxGeometry(1.36,1.15,.05),pane),x-.7,1.48,z);
    if(index%2){
      const crate=new T.Mesh(new T.BoxGeometry(1.3,1.1,.6),wood);
      for(const side of [-1,1]){
        const brace=new T.Mesh(new T.BoxGeometry(1.51,.09,.04),wood);
        brace.position.z=side*.32;brace.rotation.z=side*.66;crate.add(brace);
      }
      prop('wood',crate,x+.7,1.45,z);
    }else{
      for(let i=0;i<3;i++)prop('wood',new T.Mesh(new T.BoxGeometry(1.35,.35,.09),wood),x+.7,1.1+i*.38,z);
    }
    for(const side of [-1,1])wall(steel,x+side*1.39,1.5,z,.06,1.2,.08);
    const can=new T.Mesh(new T.CylinderGeometry(.13,.13,.58,12),red);
    const nozzle=new T.Mesh(new T.BoxGeometry(.26,.085,.08),steel);
    nozzle.position.y=.33;can.add(nozzle);
    prop('can',can,x-.91,.41,z+.49);
    prop('tire',new T.Mesh(new T.TorusGeometry(.29,.105,8,24),rubber),x+.78,.39,z+.42);
    const light=new T.PointLight(0xffc384,isDay?3:13,5);
    light.position.set(x,2.07,z+.23);scene.add(light);
    prop('lamp',new T.Mesh(new T.BoxGeometry(2.85,.09,.12),strip),x,2.1,z,light);
  }
  function restore(item){
    item.active=true;item.mesh.visible=true;
    if(item.light)item.light.intensity=isDay?3:13;
    if(item.kind==='tire'){item.mesh.scale.y=1;item.mesh.position.y=.39;item.mesh.updateMatrix();item.mesh.matrixWorld.copy(item.mesh.matrix);}
  }
  function breakItem(item,effect,direction){
    item.active=false;
    if(item.kind==='tire'){
      item.mesh.scale.y=.46;item.mesh.position.y=.18;
      item.mesh.updateMatrix();item.mesh.matrixWorld.copy(item.mesh.matrix);
    }else item.mesh.visible=false;
    if(item.light)item.light.intensity=0;
    effect(item.kind,point,direction);
  }
  const direction=new T.Vector3();
  return {
    reset(){items.forEach(restore);},
    blocksSight(ray,limit){
      return items.some(item=>item.active&&item.kind==='wood'&&ray.intersectBox(item.bounds,point)&&point.distanceTo(ray.origin)<limit);
    },
    hit(ray,limit,effect){
      for(const item of items){
        if(!item.active||!ray.intersectBox(item.bounds,point)||point.distanceTo(ray.origin)>limit)continue;
        breakItem(item,effect,ray.direction);
      }
    },
    blast(center,radius,effect){
      for(const item of items){
        if(!item.active || item.bounds.distanceToPoint(center)>radius)continue;
        item.bounds.getCenter(point);
        breakItem(item,effect,direction.subVectors(point,center).normalize());
      }
    },
    get intact(){return items.filter(i=>i.active).length;},
  };
}
