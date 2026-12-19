import * as THREE from 'three';

// Four low-frequency directional probes share the texture with the two light
// floors. Trace the actual box shell once at load, including open doors.
// Each 80 x 40 equirectangular cell stores reflected radiance, in linear RGB.
function bakeRooms(data,boxes,fixtures){
  const eye=new THREE.Vector3(),hit=new THREE.Vector3(),ray=new THREE.Ray(eye);
  const rooms=[[-20,1.64,-36.7],[22.54,1.53,-3.72],[22.54,4.42,-3.72],[-22,1.59,2]];
  rooms.forEach(([x,y,z],room)=>{
    eye.set(x,y,z);
    const near=boxes.filter(b=>b.isBox3 && b.distanceToPoint(eye)<9);
    const local=fixtures.filter(f=>f.room && (f.level===undefined || f.level===Number(y>3)) && Math.hypot(f.x-x,f.z-z)<6);
    for(let v=0;v<40;v++)for(let u=0;u<80;u++){
      const yaw=(u/79-.5)*Math.PI*2, pitch=(v/39-.5)*Math.PI;
      const dir=ray.direction.set(Math.cos(pitch)*Math.cos(yaw),Math.sin(pitch),Math.cos(pitch)*Math.sin(yaw));
      let d=10,material='open';
      for(const b of near){
        if(!ray.intersectBox(b,hit))continue;
        const dist=eye.distanceTo(hit);
        if(dist<d){d=dist;material=b.surface;}
      }
      if(dir.y<0 && -(y-(room===2?2.88:0))/dir.y<d)material='concrete';
      const rgb=material==='open'?[104,132,151]:material==='wood'?[42,28,19]:
        material==='metal'?[20,26,28]:[39,37,35];
      let lamps=0;
      for(const f of local){
        const delta=(f.y-y)/dir.y;
        if(delta>0 && delta<d+.12){
          const dx=x+dir.x*delta-f.x,dz=z+dir.z*delta-f.z;
          lamps+=Math.exp(-dx*dx*8-dz*dz*.46)*158;
        }
      }
      const i=4*((640+v)*320+80*room+u);
      for(let c=0;c<3;c++)data[i+c]=rgb[c]+lamps*(.84+.08*c);
      data[i+3]=255;
    }
  });
}

// Bake a horizontal irradiance field at load time. Eight sky rays measure
// nearby occlusion and the first coloured surface contributes diffuse bounce.
export function bakeQuayLight(obstacles, containers, fixtures) {
  const size=320, pitch=.25, pixels=size*size;
  const heights=new Float32Array(pixels), roofs=new Uint8Array(pixels);
  const tint=new Int8Array(pixels);
  const cells=(bounds,visit)=>{
    const {min,max}=bounds;
    const x0=Math.max(0,Math.floor((min.x+32)/pitch));
    const z0=Math.max(0,Math.floor((min.z+58)/pitch));
    const x1=Math.min(size,Math.ceil((max.x+32)/pitch));
    const z1=Math.min(size,Math.ceil((max.z+58)/pitch));
    for(let z=z0;z<z1;z++) for(let x=x0;x<x1;x++) visit(z*size+x);
  };
  for(const box of obstacles){
    if(box.min.y>1.9){
      if(box.min.y<7 && box.max.y-box.min.y<.5) cells(box,i=>{roofs[i]=1;});
    } else if(box.max.y>.25) cells(box,i=>{heights[i]=Math.max(heights[i],box.max.y);});
  }
  for(const {bounds,warm} of containers) cells(bounds,i=>{tint[i]=warm?1:-1;});
  const data=new Uint8ClampedArray(pixels*8+320*40*4);
  bakeRooms(data,obstacles,fixtures);
  for(let z=0;z<size;z++) for(let x=0;x<size;x++){
    const i=z*size+x;
    let shade=0,bounce=0;
    for(let dz=-1;dz<=1;dz++) for(let dx=-1;dx<=1;dx++){
      if(!dx && !dz) continue;
      for(let step=1;step<=18;step+=step<5?1:3){
        const u=x+step*dx,v=z+step*dz;
        if(u<0||v<0||u>=size||v>=size) break;
        const j=v*size+u;
        if(heights[j]<=.25) continue;
        const distance=step*pitch*(dx&&dz?1.414:1);
        const weight=heights[j]/(heights[j]+distance)*Math.max(0,1-distance/5);
        shade+=weight;
        bounce+=weight*tint[j];
        break;
      }
    }
    const ambient=(1-shade*.061)*(roofs[i] ? .54 : 1);
    data[4*i]=255*ambient+9*bounce;
    data[4*i+1]=255*ambient;
    data[4*i+2]=255*ambient-8*bounce;
    const px=(x+.5)*pitch-32,pz=(z+.5)*pitch-58;
    for(let level=0;level<2;level++){
      let light=0;
      for(const f of fixtures){
        if(f.level!==undefined && f.level!==level)continue;
        const d2=(px-f.x)**2+(pz-f.z)**2;
        if(d2>36 || (f.room && !roofs[i]))continue;
        light+=f.power/(1+d2*.74);
      }
      const j=4*(i+level*pixels);
      if(level){
        for(let k=0;k<3;k++)data[j+k]=roofs[i]?data[4*i+k]*1.12:233;
      }
      data[j+3]=255*light;
    }
  }
  const field=new THREE.DataTexture(new Uint8Array(data.buffer),size,size*2+40);
  field.magFilter=field.minFilter=THREE.LinearFilter;
  field.needsUpdate=true;
  return field;
}

export function applyQuayLight(shader,field,position) {
  shader.uniforms.quayLight={value:field};
  shader.uniforms.quayCover=field.userData.weather.cover;
  shader.fragmentShader='uniform sampler2D quayCover;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
    vec2 quayUV=clamp((${position}.xz+vec2(32.,58.))/80.,.002,.998);
    vec4 cover=texture2D(quayCover,quayUV);
    float indoor=cover.a*step(${position}.y+.04,cover.r*15.9375);
    #include <map_fragment>
  `);
  shader.fragmentShader='uniform sampler2D quayLight;\n'+shader.fragmentShader.replace('#include <aomap_fragment>', `
    #include <aomap_fragment>
    vec4 indirect=texture2D(quayLight,vec2(quayUV.x,(quayUV.y+step(2.87,${position}.y))*(320./680.)));
    float reach=1.-smoothstep(.05,4.8,${position}.y);
    reach=mix(reach,1.,indoor);
    if(indoor>.01){
      vec3 R=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
      float room=${position}.x>0.?1.+step(2.87,${position}.y):3.*step(-12.,${position}.z);
      vec2 angles=vec2(atan(R.z,R.x)*.159155+.5,asin(clamp(R.y,-1.,1.))*.31831+.5);
      vec2 address=(vec2(room*80.+.5,640.5)+angles*vec2(79.,39.))/vec2(320.,680.);
      vec3 local=texture2D(quayLight,address).rgb;
      vec3 spec=mix(vec3(.04),diffuseColor.rgb,metalnessFactor);
      reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,
        spec*mix(local,indirect.rgb*.22,roughnessFactor*roughnessFactor),indoor);
    }
    reflectedLight.indirectDiffuse*=mix(vec3(1.),indirect.rgb,reach);
    reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(.52,.72,.84)*indirect.a*reach;
  `);
}
