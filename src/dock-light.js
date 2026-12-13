import * as THREE from 'three';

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
  const data=new Uint8ClampedArray(pixels*4);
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
    let light=0;
    for(const f of fixtures){
      const d2=(x*pitch-32-f.x)**2+(z*pitch-58-f.z)**2;
      light+=f.power/(1+d2*.62);
    }
    data[4*i+3]=255*light;
  }
  const field=new THREE.DataTexture(new Uint8Array(data.buffer),size,size);
  field.magFilter=field.minFilter=THREE.LinearFilter;
  field.needsUpdate=true;
  return field;
}

export function applyQuayLight(shader,field,position) {
  shader.uniforms.quayLight={value:field};
  shader.fragmentShader='uniform sampler2D quayLight;\n'+shader.fragmentShader.replace('#include <aomap_fragment>', `
    #include <aomap_fragment>
    vec4 indirect=texture2D(quayLight,(${position}.xz+vec2(32.,58.))/80.);
    float reach=1.-smoothstep(.05,4.8,${position}.y);
    reflectedLight.indirectDiffuse*=mix(vec3(1.),indirect.rgb,reach);
    reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(.52,.72,.84)*indirect.a*reach;
  `);
}
