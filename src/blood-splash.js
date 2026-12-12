import * as THREE from 'three';

// All flesh hits share one GPU-driven draw. No particle objects or CPU integration.
export function createBloodSplashes(scene) {
  const capacity=100, perHit=5, life=.34;
  const geometry=new THREE.InstancedBufferGeometry();
  geometry.setIndex([0,1,2,0,2,3]);
  geometry.setAttribute('position',new THREE.Float32BufferAttribute([-.5,-.5,0,.5,-.5,0,.5,.5,0,-.5,.5,0],3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,1,0,1,1,0,1],2));
  const origin=new THREE.InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(THREE.DynamicDrawUsage);
  const velocity=new THREE.InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(THREE.DynamicDrawUsage);
  const birth=new THREE.InstancedBufferAttribute(new Float32Array(capacity).fill(-10),1).setUsage(THREE.DynamicDrawUsage);
  const size=new THREE.InstancedBufferAttribute(new Float32Array(capacity*2),2).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('aOrigin',origin);geometry.setAttribute('aVelocity',velocity);
  geometry.setAttribute('aBirth',birth);geometry.setAttribute('aSize',size);geometry.instanceCount=capacity;
  const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
  const ink=canvas.getContext('2d');
  const gradient=ink.createRadialGradient(32,32,3,32,32,25);
  gradient.addColorStop(0,'#ffffffff');gradient.addColorStop(.48,'#ffffffee');gradient.addColorStop(1,'#ffffff00');
  ink.fillStyle=gradient;ink.beginPath();ink.ellipse(32,32,25,19,-.35,0,Math.PI*2);ink.fill();
  ink.fillStyle='#ffffffd0';
  for(const [x,y,r] of [[8,20,3],[53,12,3],[58,37,2],[19,56,3],[44,53,2]]) {
    ink.beginPath();ink.arc(x,y,r,0,Math.PI*2);ink.fill();
  }
  const map=new THREE.CanvasTexture(canvas),clock={value:0};
  const material=new THREE.ShaderMaterial({
    uniforms:{...THREE.UniformsLib.fog,uTime:clock,uMap:{value:map}},
    transparent:true,depthWrite:false,fog:true,toneMapped:false,
    vertexShader:`
      attribute vec3 aOrigin,aVelocity;
      attribute float aBirth;
      attribute vec2 aSize;
      uniform float uTime;
      varying vec2 vUv;
      varying float vFade;
      #include <fog_pars_vertex>
      void main(){
        float age=uTime-aBirth;
        float aliveMask=step(0.0,age)*(1.0-step(.34,age));
        vec3 p=aOrigin+aVelocity*max(age,0.0)+vec3(0.0,-2.1*age*age,0.0);
        vec4 mvPosition=modelViewMatrix*vec4(p,1.0);
        mvPosition.xy+=position.xy*aSize*(1.0+max(age,0.0)*.8);
        gl_Position=aliveMask>0.0?projectionMatrix*mvPosition:vec4(2.0,2.0,2.0,1.0);
        vUv=uv;vFade=(1.0-smoothstep(.09,.34,age))*aliveMask;
        #include <fog_vertex>
      }`,
    fragmentShader:`
      uniform sampler2D uMap;
      varying vec2 vUv;
      varying float vFade;
      #include <fog_pars_fragment>
      void main(){
        float alpha=texture2D(uMap,vUv).a*vFade*.92;
        if(alpha<.015)discard;
        gl_FragColor=vec4(.48,.006,.009,alpha);
        #include <fog_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh=new THREE.Mesh(geometry,material);mesh.name='blood-splash-pool';
  mesh.visible=false;mesh.frustumCulled=false;scene.add(mesh);
  const outward=new THREE.Vector3(),side=new THREE.Vector3(),up=new THREE.Vector3(0,1,0);
  let next=0,time=0,until=-1;
  return {
    emit(point,normal,direction) {
      // Pull the spray towards the shooter, clear of the opaque soldier model.
      outward.copy(direction).negate();
      if(outward.lengthSq()<.01)outward.copy(normal);
      outward.normalize();side.crossVectors(outward,up);
      if(side.lengthSq()<.01)side.set(1,0,0);else side.normalize();
      for(let i=0;i<perHit;i++) {
        const index=next+i,spread=(i-2)*.40+(Math.random()-.5)*.22;
        origin.setXYZ(index,point.x+outward.x*.18,point.y+outward.y*.18,point.z+outward.z*.18);
        const speed=i===0?.25:.65+Math.random()*.55;
        velocity.setXYZ(index,outward.x*speed+side.x*spread,outward.y*speed+.20+Math.random()*.65,outward.z*speed+side.z*spread);
        birth.setX(index,time);
        size.setXY(index,i===0?.48:.09,i===0?.32:.18);
      }
      next=(next+perHit)%capacity;
      origin.needsUpdate=velocity.needsUpdate=birth.needsUpdate=size.needsUpdate=true;
      until=time+life;mesh.visible=true;
    },
    update(dt){time+=dt;clock.value=time;mesh.visible=time<until;},
    clear(){birth.array.fill(-10);birth.needsUpdate=true;until=-1;mesh.visible=false;},
    get active(){return mesh.visible;},
    get capacity(){return capacity;},
  };
}
