import * as THREE from 'three';

// Linear roughness data. Fine brushing is strongest along U, with much
// slower, tileable changes in polish. Mips suppress shimmer at grazing angles.
let satin;
export function satinFinish() {
  if (satin) return satin;
  const n = 512, pixels = new Uint8Array(n*n*4);
  let seed = 3119;
  const random = () => ((seed = (Math.imul(seed,1664525)+1013904223) >>> 0) / 4294967296);
  for (let y=0; y<n; y++) {
    const v = y*2*Math.PI/n;
    const streak = 30*(random()-.5);
    let grain = 0;
    for (let x=0; x<n; x++) {
      const u = x*2*Math.PI/n;
      grain = grain*.84 + (random()-.5)*24;
      const haze = 10*Math.sin(3*u+Math.sin(5*v)) + 6*Math.cos(7*v-u);
      const value = THREE.MathUtils.clamp(211+haze+grain+streak,130,255);
      const i = (y*n+x)*4;
      pixels[i] = pixels[i+1] = pixels[i+2] = value;
      pixels[i+3] = 255;
    }
  }
  satin = new THREE.DataTexture(pixels,n,n);
  satin.wrapS = satin.wrapT = THREE.RepeatWrapping;
  satin.magFilter = THREE.LinearFilter;
  satin.minFilter = THREE.LinearMipmapLinearFilter;
  satin.anisotropy = 4;
  satin.generateMipmaps = true;
  satin.needsUpdate = true;
  return satin;
}
