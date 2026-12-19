import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// A single opaque atlas draw replaces individual shutter slats, window bars and
// louvres. All panels are baked to world coordinates once during dock loading.
export function createDockDetailAtlas(renderer,isDay) {
  const canvas=document.createElement('canvas');canvas.width=canvas.height=2048;
  const ctx=canvas.getContext('2d'),tile=512,geometries=[];
  const tiles={shutter:0,window:1,door:2,vent:3,terminal:4,bay:5,power:6,notice:7,inspection:8,cargo:9,coils:10,office:11,service:12,rating:13,warning:14,display:15};
  function text(value,x,y,size=30,color='#d5d3bb') {ctx.fillStyle=color;ctx.font=`bold ${size}px sans-serif`;ctx.fillText(value,x,y);}
  function stripes(x,y,w,h) {
    ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();ctx.fillStyle='#c5a24c';ctx.fillRect(x,y,w,h);
    ctx.fillStyle='#293538';for(let i=-h;i<w;i+=54){ctx.beginPath();ctx.moveTo(x+i,y);ctx.lineTo(x+i+27,y);ctx.lineTo(x+i+h+27,y+h);ctx.lineTo(x+i+h,y+h);ctx.fill();}ctx.restore();
  }
  function border(){ctx.strokeStyle='#263334';ctx.lineWidth=12;ctx.strokeRect(10,10,492,492);}
  for(const [kind,index] of Object.entries(tiles)) {
    ctx.save();ctx.translate(index%4*tile,Math.floor(index/4)*tile);
    ctx.fillStyle='#59635d';ctx.fillRect(0,0,tile,tile);
    if(kind==='shutter') {
      ctx.fillStyle='#333f3e';ctx.fillRect(0,0,512,512);
      for(let y=12;y<495;y+=20){const g=ctx.createLinearGradient(0,y,0,y+20);g.addColorStop(0,'#819087');g.addColorStop(.35,'#65746d');g.addColorStop(.8,'#48564f');g.addColorStop(1,'#273330');ctx.fillStyle=g;ctx.fillRect(22,y,468,20);}
      stripes(20,461,472,28);ctx.fillStyle='#2a302d';ctx.fillRect(218,399,76,15);ctx.fillStyle='#977e56';ctx.fillRect(227,414,59,5);border();
    } else if(kind==='window') {
      ctx.fillStyle='#263a40';ctx.fillRect(0,0,512,512);
      for(let row=0;row<2;row++)for(let col=0;col<4;col++) {
        const x=17+col*121,y=19+row*238,g=ctx.createLinearGradient(x,y,x+90,y+210);
        g.addColorStop(0,'#657d83');g.addColorStop(.45,'#445e68');g.addColorStop(.47,'#6d8589');g.addColorStop(.52,'#516974');g.addColorStop(1,'#1c3038');ctx.fillStyle=g;ctx.fillRect(x,y,111,222);
        ctx.fillStyle='#c2ccbd12';ctx.beginPath();ctx.moveTo(x+14,y);ctx.lineTo(x+38,y);ctx.lineTo(x+103,y+222);ctx.lineTo(x+75,y+222);ctx.fill();
      }
      ctx.strokeStyle='#91a19a';ctx.lineWidth=7;ctx.strokeRect(8,8,496,496);ctx.fillStyle='#172929';ctx.fillRect(8,246,496,12);
    } else if(kind==='door') {
      ctx.fillStyle='#273a3e';ctx.fillRect(0,0,512,512);ctx.fillStyle='#657570';ctx.fillRect(24,17,464,485);
      ctx.fillStyle='#263a41';ctx.fillRect(56,52,397,145);ctx.fillStyle='#8c9f9b';for(let x=70;x<440;x+=48)ctx.fillRect(x,58,6,132);
      ctx.strokeStyle='#3d514c';ctx.lineWidth=6;ctx.strokeRect(54,228,400,204);ctx.fillStyle='#c0b892';ctx.fillRect(409,261,28,12);text('STAFF ONLY',128,473,28);border();
    } else if(kind==='vent') {
      ctx.fillStyle='#263336';ctx.fillRect(0,0,512,512);ctx.fillStyle='#89928a';ctx.fillRect(14,14,484,484);
      for(let y=35;y<474;y+=28){ctx.fillStyle='#273738';ctx.fillRect(33,y,447,15);ctx.fillStyle='#adb4a7';ctx.fillRect(33,y,447,4);}
      for(const x of [20,483])for(const y of [20,483]){ctx.fillStyle='#35413e';ctx.beginPath();ctx.arc(x,y,5,0,7);ctx.fill();}
    } else if(kind==='terminal'||kind==='bay'||kind==='office') {
      // These tiles cover wide boards. Paint in 4:1 coordinates so lettering
      // keeps its proportions after the square atlas cell is mapped to the sign.
      ctx.save();ctx.scale(1,4);
      ctx.fillStyle='#20363a';ctx.fillRect(0,0,512,128);ctx.fillStyle='#deb45c';ctx.fillRect(18,8,9,112);
      text(kind==='office'?'PORT CONTROL':kind==='bay'?'LOADING / 04':'NORTH QUAY',47,42,37);
      text(kind==='office'?'OPERATIONS':kind==='bay'?'KEEP CLEAR':'CARGO TERMINAL',48,73,22);
      text(kind==='office'?'VHF 16 / 24h':kind==='bay'?'FORKLIFT AREA':'NQ / DOCK 04',48,97,18);
      stripes(47,108,418,9);ctx.restore();
    } else if(kind==='service') {
      ctx.fillStyle='#18343c';ctx.fillRect(0,0,512,512);
      stripes(0,0,66,512);stripes(446,0,66,512);
      ctx.save();ctx.scale(1,5);
      text('SERVICE BAY',89,54,45);
      text('WEST QUAY   /   02',91,84,21,'#e4b356');
      ctx.restore();
    } else if(kind==='display') {
      ctx.save();ctx.scale(1,1.77);
      ctx.fillStyle='#09222e';ctx.fillRect(0,0,512,290);
      ctx.fillStyle='#1b4d5d';ctx.fillRect(0,0,512,42);
      text('NORTH QUAY    /    BERTH LOG',12,28,19,'#badde2');
      for(let i=0;i<7;i++){
        const y=71+30*i;
        ctx.fillStyle='#123140';ctx.fillRect(0,y-18,510,24);
        text('0'+(i+1)+'     NQ '+(917+i*29)+'      '+(10+i)+':30',14,y,16,'#98b9c7');
        text(i%3?'DOCKED':'INBOUND',380,y,15,i%3?'#7cdcc5':'#efbc65');
      }
      ctx.restore();
    } else if(kind==='rating') {
      ctx.fillStyle='#263236';ctx.fillRect(0,0,512,512);
      ctx.strokeStyle='#abae9b';ctx.lineWidth=5;ctx.strokeRect(7,7,498,498);
      text('22G1   /   ISO',28,62,48);
      for(const [i,line] of ['MAX GROSS    30 480 KG','TARE          2 230 KG','PAYLOAD      28 250 KG','CAPACITY       33.2 M³'].entries()){
        ctx.font='bold 33px monospace';ctx.fillText(line,27,133+i*63);
      }
      stripes(25,366,462,29);text('CSC  /  APPROVED',29,473,41);
    } else if(kind==='warning') {
      ctx.fillStyle='#d6ab46';ctx.fillRect(0,0,512,512);border();
      text('CAUTION',44,129,86,'#282924');text('2.6 m',64,302,134,'#282924');
      stripes(22,362,468,119);
    } else if(kind==='power') {
      ctx.fillStyle='#6b7972';ctx.fillRect(0,0,512,512);ctx.strokeStyle='#384a43';ctx.lineWidth=6;ctx.strokeRect(20,20,472,472);
      ctx.fillStyle='#d8bb56';ctx.beginPath();ctx.moveTo(256,80);ctx.lineTo(383,297);ctx.lineTo(129,297);ctx.closePath();ctx.fill();
      ctx.fillStyle='#293435';ctx.beginPath();ctx.moveTo(275,110);ctx.lineTo(213,219);ctx.lineTo(262,219);ctx.lineTo(230,283);ctx.lineTo(306,184);ctx.lineTo(260,184);ctx.fill();text('HIGH VOLTAGE',73,365,35);text('400V / KEEP CLOSED',66,424,25);
    } else if(kind==='notice') {
      ctx.fillStyle='#d1c9ab';ctx.fillRect(0,0,512,512);stripes(0,0,512,45);text('SAFETY FIRST',48,133,46,'#26383a');
      for(const [i,label] of ['HARD HAT AREA','NO SMOKING','REPORT TO OFFICE','EMERGENCY / 112'].entries()){text(label,35,217+i*69,27,'#334548');}
    } else if(kind==='inspection') {
      ctx.fillStyle='#d0c7a8';ctx.fillRect(0,0,512,512);
      ctx.fillStyle='#385452';ctx.fillRect(0,0,512,88);
      text('SERVICE RECORD',30,60,45);
      text('QUAY 04    /    PUMP 17',32,138,28,'#384343');
      for(let i=0;i<6;i++){
        ctx.fillStyle='#64716c';ctx.fillRect(23,158+i*54,460,2);
        text('2026-'+String(2*i+1).padStart(2,'0')+'-09    Q-'+(54+i*3),29,197+i*54,23,'#303b39');
        text('PASS',378,197+i*54,25,'#8a3921');
      }
      border();
    } else if(kind==='cargo') {
      ctx.fillStyle='#c6c1a8';ctx.fillRect(0,0,512,512);text('NQ 0481',35,114,57,'#283a3b');text('HANDLE WITH CARE',35,200,28,'#283a3b');text('THIS SIDE UP',35,269,31,'#283a3b');
      ctx.fillStyle='#283a3b';for(let x=35;x<480;x+=9)ctx.fillRect(x,333,2+(x%5),119);
    } else if(kind==='coils') {
      ctx.fillStyle='#3c4744';ctx.fillRect(0,0,512,512);for(let y=0;y<512;y+=20){ctx.fillStyle='#827b62';ctx.fillRect(0,y,512,12);ctx.fillStyle='#b1a387';ctx.fillRect(0,y,512,3);}
    }
    // Baked salt, wear and rain streaks; deterministic and generated only once.
    for(let i=0;i<900;i++){const x=(i*73+index*31)%512,y=(i*137+index*57)%512;ctx.fillStyle=i%3?'#182a2810':'#d3cfaf14';ctx.fillRect(x,y,1+i%3,2+i%9);}
    ctx.restore();
  }
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  const material=new THREE.MeshStandardMaterial({map,roughness:.86,metalness:.12});
  // The first two atlas cells contain shutters and glazing. Keep the frame
  // matte and only light the panes, with a different occupancy per window.
  material.onBeforeCompile = shader => {
    shader.uniforms.nightShift={value:isDay ? 0 : 1};
    shader.vertexShader='attribute float room; varying float roomId;\n'+shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nroomId=room;');
    shader.fragmentShader='varying float roomId; uniform float nightShift;\n'+shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        vec2 tileUV=vMapUv*4.;
        float displayMask=step(3.,tileUV.x)*(1.-step(1.,tileUV.y));
        totalEmissiveRadiance+=diffuseColor.rgb*displayMask*1.16;
        float glassMask=step(3.,tileUV.y)*step(1.,tileUV.x)*(1.-step(2.,tileUV.x))
          *smoothstep(.043,.095,diffuseColor.g);
        float shutterMask=step(3.,tileUV.y)*(1.-step(1.,tileUV.x));
        vec2 pane=fract(tileUV*vec2(4.,2.));
        float salt=.5+.5*sin(pane.x*63.+roomId+sin(pane.x*138.+pane.y));
        float grime=(.1+.55*salt)*(1.-smoothstep(.01,.38,pane.y));
        roughnessFactor=mix(roughnessFactor-.32*shutterMask,.13+.35*grime,glassMask);
        diffuseColor.rgb+=vec3(.049,.042,.035)*glassMask*grime;
        float occupied=step(.48,fract(sin(roomId+floor(tileUV.x*4.)*13.73)*412.3));
        totalEmissiveRadiance+=vec3(1.,.69,.38)*nightShift*occupied*glassMask*.38;
      `);
  };
  const pose=new THREE.Matrix4(),local=new THREE.Matrix4(),rotation=new THREE.Quaternion(),scale=new THREE.Vector3(),position=new THREE.Vector3();
  return {
    panel(root,kind,x,y,z,w,h,angle=0) {
      root.updateWorldMatrix(true,false);
      const g=new THREE.PlaneGeometry(w,h),uv=g.getAttribute('uv'),index=tiles[kind];
      if(index===undefined)throw Error('Unknown dock detail tile: '+kind);
      g.setAttribute('room',new THREE.Float32BufferAttribute(new Float32Array(4).fill(geometries.length),1));
      const col=index%4,row=Math.floor(index/4),inset=2/2048;
      for(let i=0;i<uv.count;i++)uv.setXY(i,col/4+inset+uv.getX(i)*(.25-2*inset),1-(row+1)/4+inset+uv.getY(i)*(.25-2*inset));
      rotation.setFromAxisAngle(THREE.Object3D.DEFAULT_UP,angle);position.set(x,y,z);scale.set(1,1,1);
      local.compose(position,rotation,scale);pose.multiplyMatrices(root.matrixWorld,local);g.applyMatrix4(pose);geometries.push(g);
    },
    finish(scene) {
      if(!geometries.length){map.dispose();material.dispose();return;}
      const geometry=mergeGeometries(geometries);for(const g of geometries)g.dispose();
      const mesh=new THREE.Mesh(geometry,material);mesh.name='dock-baked-facade-details';mesh.receiveShadow=true;mesh.userData.surface='metal';scene.add(mesh);
      return mesh;
    },
  };
}
