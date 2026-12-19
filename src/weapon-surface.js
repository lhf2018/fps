import * as THREE from 'three';

// One linear, repeatable finish shared by the whole armoury. A tile covers
// 18 cm. Mipmaps average the fine machining marks as the gun moves away.
let finish;
export function weaponSurface() {
  if (finish) return finish;
  const n = 1024, pixels = new Uint8ClampedArray(n*n*4);
  let seed = 721;
  const rand = () => (seed = (Math.imul(seed,1664525) + 1013904223) >>> 0) / 4294967296;
  function field(size) {
    const values = Float32Array.from({length:size*size}, rand);
    const mask = size-1;
    return (x,y) => {
      const u=x*size/n, v=y*size/n;
      const ix=u|0, iy=v|0, j=(ix+1)&mask, k=((iy+1)&mask)*size, row=iy*size;
      const a=u-ix, b=v-iy;
      return (values[row+ix]*(1-a)+values[row+j]*a)*(1-b)+(values[k+ix]*(1-a)+values[k+j]*a)*b;
    };
  }
  const broad=field(8), patches=field(32), grain=field(128);
  // R is mottled oxide, G is tool grain, B is abrasion, A is stippling.
  for (let y=0;y<n;y++) {
    const line = rand()-.5;
    let brush=0;
    for (let x=0;x<n;x++) {
      const i=4*(y*n+x), grit=rand()-.5, pore=grain(x,y)-.5;
      brush=.92*brush+.08*(rand()-.5);
      pixels[i]=128+132*(broad(x,y)-.5)+108*(patches(x,y)-.5)+66*pore+55*grit;
      pixels[i+1]=128+88*line+295*brush+60*grit;
      pixels[i+3]=128+151*grit+110*pore;
    }
  }
  // Short, tapered scuffs with broken edges, mostly parallel to the bore.
  for (let j=0;j<1380;j++) {
    const x=rand()*n,y=rand()*n,a=(rand()-.5)*(j%2 ? .55 : Math.PI);
    const dx=Math.cos(a),dy=Math.sin(a),length=5+rand()**4*75;
    const width=.46+rand()**3*1.9, contrast=65+rand()*186;
    for(let t=0;t<length;t+=.65) {
      const amount=contrast*(.4+rand()*.6)*Math.sin(Math.PI*t/length);
      for(let r=-2;r<=2;r++) {
        const u=Math.round(x+dx*t-dy*r)&(n-1),v=Math.round(y+dy*t+dx*r)&(n-1);
        const i=4*(v*n+u)+2;
        pixels[i]=Math.max(pixels[i],amount*(1-Math.abs(r)/width));
      }
    }
  }
  finish=new THREE.DataTexture(new Uint8Array(pixels.buffer),n,n);
  finish.name='Weapon finish';
  finish.wrapS=finish.wrapT=THREE.RepeatWrapping;
  finish.magFilter=THREE.LinearFilter;
  finish.minFilter=THREE.LinearMipmapLinearFilter;
  finish.generateMipmaps=true;
  finish.anisotropy=4;
  finish.needsUpdate=true;
  return finish;
}

// The baked coordinates stay attached to moving parts. Blend three planar
// projections to avoid streaks on end caps and across UV seams.
export function applyWeaponSurface(material) {
  // Expose the shared texture to the scene's resource disposal traversal.
  material.weaponFinish = weaponSurface();
  material.customProgramCacheKey=()=>'weapon-surface-v1';
  material.onBeforeCompile=shader=>{
    shader.uniforms.weaponFinish={value:material.weaponFinish};
    shader.vertexShader='attribute vec4 finishCoord; varying vec4 vFinish;\n'+
      shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vFinish = finishCoord;
      `);
    shader.fragmentShader='uniform sampler2D weaponFinish; varying vec4 vFinish;\n'+
      shader.fragmentShader.replace('#include <normal_fragment_maps>',`
        vec3 wp = vFinish.xyz / .18;
        vec3 face = abs(cross(dFdx(wp),dFdy(wp)));
        face /= max(max(face.x,face.y),max(face.z,1e-12));
        face *= face;
        face /= max(.001,face.x+face.y+face.z);
        vec4 film = texture2D(weaponFinish,wp.zy)*face.x
                  + texture2D(weaponFinish,wp.zx+vec2(.29,.48))*face.y
                  + texture2D(weaponFinish,wp.xy+vec2(.72,.15))*face.z;
        float metal = smoothstep(.18,.63,metalness);
        float patchiness = film.r - .5;
        float stipple = film.a-.5;
        float brush = film.g-.5;
        float scratch = film.b;
        float curve = length(fwidth(normal));
        float rim = smoothstep(.04,.44,curve) * smoothstep(.34,.72,film.r);
        float wear = clamp((scratch*.94 + rim*.49)*metal*vFinish.w,0.,1.);
        float grain = mix(stipple, brush + stipple*.32, metal);
        diffuseColor.rgb *= 1.04 + patchiness*.51 + grain*.36;
        diffuseColor.rgb += vec3(.0055,.0059,.0061) * (1.0 + patchiness) * vFinish.w;
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.29,.287,.272),wear*.63);
        metalnessFactor = mix(metalnessFactor,.91,wear);
        roughnessFactor = clamp(max(roughnessFactor,mix(.58,.335,metal))
          + patchiness*.235 + grain*.18 - wear*.14, .21,.97);
        #include <normal_fragment_maps>
        float surfaceHeight = (grain*.42 + patchiness*.24 - scratch*.84)*mix(.00016,.000069,metal);
        vec3 dpX = dFdx(-vViewPosition), dpY = dFdy(-vViewPosition);
        vec3 rx = cross(dpY,normal), ry = cross(normal,dpX);
        float det = dot(dpX,rx);
        vec3 slope = (rx*dFdx(surfaceHeight) + ry*dFdy(surfaceHeight))*sign(det)/max(abs(det),1e-9);
        normal = normalize(normal - clamp(slope,vec3(-.14),vec3(.14)));
      `).replace('#include <opaque_fragment>',`
        outgoingLight *= vFinish.w;
        #include <opaque_fragment>
      `);
  };
}
