import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { directViewLayer } from './dock-reflection.js';
import { world } from './world-scale.js';

function stencil(paint) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.filter = 'blur(2px)';
  paint(ctx);
  return new T.CanvasTexture(canvas);
}

export function createPresence(scene, lamps, day, gait) {
  const root = new T.Group();
  scene.add(root);
  const normalMap = new T.TextureLoader().load('/materials/field-ripstop-normal.webp');
  normalMap.wrapS = normalMap.wrapT = T.RepeatWrapping;
  normalMap.repeat.set(1.6,1.6);
  const map=new T.TextureLoader().load('/materials/field-ripstop.webp');
  map.colorSpace=T.SRGBColorSpace;
  map.wrapS=map.wrapT=T.RepeatWrapping;
  const cloth = new T.MeshStandardMaterial({vertexColors:true,roughness:.82,map,normalMap,normalScale:new T.Vector2(.46,.46)});
  cloth.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      vec3 dye=texture2D(map,vMapUv).rgb;
      diffuseColor.rgb*=mix(vec3(.85),dye*2.4,.53);
    `);
  };
  // Elliptical trouser sections, tapered at knee and ankle. Folds are in the mesh.
  function trouser(w,h,d){
    const profile=[new T.Vector2(0,-h*.5-.01),new T.Vector2(.31*w,-h*.5-.008)];
    for(let row=0;row<=24;row++){
      const t=row/24;
      const fullness=.77+.21*Math.sin(.72*Math.PI*t)+.034*Math.sin(29*t)+.022*Math.cos(41*t);
      profile.push(new T.Vector2(fullness*w*.56,(t-.5)*h));
    }
    profile.push(new T.Vector2(.34*w,h*.5+.008),new T.Vector2(0,h*.5+.013));
    const g=new T.LatheGeometry(profile,24);
    const pos=g.attributes.position;
    for(let i=0;i<pos.count;i++){
      const fold=.004*Math.sin(pos.getY(i)*72+pos.getX(i)*28+pos.getZ(i)*12);
      pos.setZ(i,pos.getZ(i)*d/w+fold);
    }
    g.computeVertexNormals();
    const triangles=g.toNonIndexed();
    g.dispose();
    return triangles;
  }
  const fabric = 0x485048, trim = 0x242b2b, rubber = 0x171b1d, web = 0x636953;
  function part(rows) {
    const pieces = rows.map(([color,x,y,z,w,h,d,angle=0]) => {
      const g = color===fabric && w<.22 && h>.3 ? trouser(w,h,d)
        : new RoundedBoxGeometry(w,h,d,h>.08?2:1,Math.min(w,h,d)*.4);
      if(d>.27 && w<.18){
        const pos=g.attributes.position;
        for(let i=0;i<pos.count;i++){
          const u=pos.getX(i)/(w*.5),v=pos.getZ(i)/(d*.5);
          pos.setX(i,pos.getX(i)*(.92-.092*Math.tanh(v*5)));
          pos.setZ(i,pos.getZ(i)+.025*u*u*Math.max(0,-v));
        }
        g.computeVertexNormals();
      }
      g.rotateY(angle);
      g.translate(x,y,z);
      const rgb = new T.Color(color);
      const a = new T.Float32BufferAttribute(new Float32Array(g.attributes.position.count*3),3);
      for(let i=0;i<a.count;i++) a.setXYZ(i,rgb.r,rgb.g,rgb.b);
      return g.setAttribute('color',a);
    });
    const mesh = new T.Mesh(mergeGeometries(pieces),cloth);
    pieces.forEach(g=>g.dispose());
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  }
  const vest = part([
    [fabric,0,.17,.03,.42,.45,.25],[trim,0,.018,0,.45,.083,.27],
    [web,0,.018,-.137,.095,.058,.02],
    ...[-1,0,1].flatMap(i=>[
      [trim,i*.125,.19,-.12,.117,.19,.085],
      [fabric,i*.125,.24,-.157,.115,.08,.032],
      [web,i*.125,.19,-.171,.027,.105,.012]])
  ]);
  const legs = [-1,1].map(side=>({
    side,
    thigh:part([[fabric,0,-.22,0,.19,.48,.216],[trim,0,-.28,0,.199,.046,.222], [web,0,-.28,-.106,.072,.033,.017],
      [fabric,side*.085,-.18,0,.066,.16,.17],[web,side*.092,-.124,0,.071,.042,.18]]),
    shin:part([[fabric,0,-.17,0,.155,.412,.17],[trim,0,0,-.068,.16,.17,.098],
      [web,0,0,-.115,.126,.132,.028],
      ...[-1,0,1].map(i=>[trim,0,i*.032,-.13,.089,.009,.006]),
      [trim,0,-.105,0,.169,.031,.182],[rubber,0,-.29,0,.16,.12,.18]]),
    boot:part([[rubber,0,.027,-.062,.164,.054,.315],[trim,0,.088,-.065,.155,.106,.297],
      [rubber,0,.082,-.166,.151,.086,.112],
      [trim,0,.053,-.071,.166,.009,.294],
      ...Array.from({length:7},(_,i)=>[trim,0,.011,-.19+i*.041,.169,.021,.025]),[trim,0,.15,0,.15,.17,.17],
      ...[0,1,2,3,4].flatMap(i=>[
        [web,0,.145+i*.009,-.127+i*.016,.094,.006,.007,i%2?.22:-.22],
        ...[-1,1].map(sign=>[rubber,sign*.047,.142+i*.009,-.127+i*.016,.015,.011,.012])])])
  }));
  function decal(map,w,h) {
    const m = new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({
      map,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2
    }));
    m.rotation.order='YXZ';
    m.rotation.x=-Math.PI/2;
    m.visible=false;
    m.layers.set(directViewLayer);
    scene.add(m);
    return m;
  }
  const shadow = decal(stencil(c=>{
    c.filter='blur(5px)';
    c.beginPath(); c.arc(128,29,20,0,Math.PI*2); c.fill();
    c.lineWidth=58; c.lineCap='round';
    c.beginPath(); c.moveTo(128,70); c.lineTo(128,139); c.stroke();
    for(const s of [-1,1]){
      c.lineWidth=25; c.beginPath(); c.moveTo(128+s*23,66); c.lineTo(128+s*43,108);
      c.lineTo(128+s*21,105); c.stroke();
      c.beginPath(); c.moveTo(128+s*13,140); c.lineTo(128+s*26,239); c.stroke();
    }
  }),1.19,2);
  const tread = stencil(c=>{
    c.filter='blur(1px)';
    c.beginPath(); c.roundRect(28,6,200,240,68); c.clip();
    for(let i=0;i<12;i++) if(i!==7 && i!==8) {
      c.beginPath(); c.moveTo(20,i*21); c.lineTo(128,i*21+11); c.lineTo(236,i*21);
      c.lineWidth=14; c.stroke();
    }
  });
  const marks = Array.from({length:18},()=>decal(tread,.17,.31));
  root.traverse(o=>o.layers.set(directViewLayer));
  let wet=0,index=0;
  function reset(){
    wet=index=0;
    gait.reset();
    marks.forEach(m=>m.visible=false);
    root.visible=shadow.visible=false;
  }
  function step(surface,x,z,y,yaw,time){
    if(surface==='water')wet=6;
    else if(wet>0){
      const mark=marks[index++%marks.length];
      mark.position.set(x,y+.004,z);
      mark.rotation.y=yaw-gait.side*.08;
      mark.userData.time=time;
      mark.userData.strength=.125*wet--;
      mark.visible=true;
    }
    if(surface==='concrete-wet')wet=Math.max(2,wet);
  }
  function render(camera,feet,eye,grounded,weight,landing,aim,time,visible,inside,intensity){
    const {phase:pace,stop,forward,lateral,rebound,turn}=gait;
    for(const m of marks) if(m.visible){
      m.material.opacity=m.userData.strength*Math.max(0,1-(time-m.userData.time)/9000);
      m.visible=m.material.opacity>0;
    }
    const {x,z}=camera.position, yaw=camera.rotation.y;
    root.visible=visible && camera.rotation.x<-.29 && aim<.8;
    shadow.visible=visible && grounded && !inside;
    if(shadow.visible){
      let angle=.72, strength=.31;
      if(!day){
        let nearest=Infinity;
        for(const l of lamps){
          const dx=x-l.x,dz=z-l.z-1.14,d=dx*dx+dz*dz;
          if(d<nearest){nearest=d;angle=Math.atan2(-dx,-dz);}
        }
        strength=.32/(1+nearest/36);
      }
      const len=eye*1.16;
      shadow.rotation.y=angle;
      shadow.position.set(x-Math.sin(angle)*len*.44,feet+.002,z-Math.cos(angle)*len*.44);
      shadow.scale.y=len/2;
      shadow.material.opacity=strength;
    }
    cloth.roughness=.79-.31*Math.min(1,wet/4);
    const bob=(Math.sin(pace*2)*.012*weight-landing*.044-stop-rebound)*(1-aim)*intensity;
    if(!root.visible) return bob;
    root.position.set(x,feet,z);
    root.rotation.y=yaw-turn*.022;
    const crouch=T.MathUtils.clamp((world.eye-eye)/.62,0,1);
    const hip=.99-.46*crouch+Math.min(0,bob);
    vest.position.set(0,hip-.065,.262+.055*crouch-stop);
    vest.rotation.x=-.035-.09*crouch;
    vest.rotation.z=-.014*turn+.022*weight*Math.sin(pace);
    vest.position.x=.019*weight*Math.sin(pace);
    vest.scale.y=1-.32*crouch;
    for(const {side:s,thigh,shin,boot} of legs){
      const swing=s*Math.sin(pace+Math.PI/2)*weight;
      const lift=Math.max(0,s*Math.cos(pace+Math.PI/2))*weight*.13+(grounded?0:.09);
      const ankle=.12+lift, hx=s*.116,hz=.135+crouch*.1;
      const ax=s*.138+swing*lateral*.18, az=-.119-swing*forward*.25+s*.035;
      const dy=hip-ankle, dz=hz-az, dist=Math.hypot(dy,dz);
      const bend=Math.sqrt(Math.max(0,.448**2-dist**2/4));
      const ky=(hip+ankle)/2+bend*dz/dist,kz=(hz+az)/2-bend*dy/dist;
      const kx=(hx+ax)/2+s*crouch*.06;
      thigh.position.set(hx,hip,hz);
      shin.position.set(kx,ky,kz);
      boot.position.set(ax,lift,az);
      boot.rotation.y=-s*.1;
      for(const [bone,endX,endY,endZ] of [[thigh,kx,ky,kz],[shin,ax,ankle,az]]){
        const p=bone.position;
        bone.rotation.set(Math.atan2(p.z-endZ,p.y-endY),0,Math.atan2(endX-p.x,Math.hypot(p.y-endY,p.z-endZ)));
        bone.scale.y=Math.hypot(p.y-endY,p.z-endZ,p.x-endX)/.448;
      }
    }
    return bob;
  }
  return {step,render,reset,get wet(){return wet/6;},stats:()=>({steps:gait.count,side:gait.side,phase:gait.phase,wet,body:root.visible,shadow:shadow.visible,prints:marks.filter(m=>m.visible).length,stop:gait.stop})};
}
