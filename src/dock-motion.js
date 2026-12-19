import * as THREE from 'three';

// A common time uniform keeps wing beats and wind continuous across mirror passes.
export function coastalMotion(scene, weather) {
  const clock={value:0};
  const wings=[],phase=[];
  const panel=(a,b,c,id)=>{
    wings.push(...a,...b,...c);
    phase.push(id,id,id);
  };
  for(let i=0;i<11;i++) for(const side of [-1,1]) {
    const root=[0,0,.14], back=[0,0,-.22], elbow=[side*.45,.18,.08];
    panel(root,back,elbow,i);
    panel(back,elbow,[side*.88,.06,-.21],i);
    panel([0,0,.27],[side*.105,0,-.32],[0,.03,-.38],i);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(wings,3));
  geometry.setAttribute('bird',new THREE.Float32BufferAttribute(phase,1));
  const flock=new THREE.Mesh(geometry,new THREE.ShaderMaterial({
    side:THREE.DoubleSide,uniforms:{clock},
    vertexShader:`
      uniform float clock;
      attribute float bird;
      void main(){
        float t=clock*.093+bird*.046;
        vec3 p=position;
        float flap=sin(14.*clock+bird*6.7)*smoothstep(.1,.9,sin(clock*.83+bird*2.));
        p.y+=abs(p.x)*(.41*flap-.15);
        vec2 dir=normalize(vec2(-sin(t),cos(t)*.71));
        p.xz=vec2(dir.y,-dir.x)*p.x+dir*p.z;
        p.xz+=vec2(53.*cos(t),37.*sin(t)-17.)+vec2(sin(7.*bird),cos(3.*bird))*4.;
        p.y+=10.+3.*sin(t+bird*.53)+1.8*cos(t*3.);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      void main(){
        gl_FragColor=vec4(.115,.134,.15,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  flock.frustumCulled=false;
  flock.visible=weather.rain.value<.5;
  scene.add(flock);

  const pennant=new THREE.PlaneGeometry(1.32,.55,22,4);
  pennant.translate(.66,-.275,0);
  const fabric=new THREE.MeshStandardMaterial({side:THREE.DoubleSide,color:'#c05130',roughness:.92});
  fabric.onBeforeCompile=shader=>{
    shader.uniforms.windTime=clock;
    shader.vertexShader='uniform float windTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      float t=windTime*5.1;
      transformed.z+=uv.x*(.16*sin(7.*uv.x-t)+.055*cos(15.*uv.x+uv.y*2.-1.7*t));
      transformed.y+=uv.x*(.06*sin(t-4.*uv.x)-.13);
    `);
  };
  const flag=new THREE.Mesh(pennant,fabric);
  flag.position.set(18-10*Math.cos(.09),10.98,34-10*Math.sin(.09));
  scene.add(flag);
  return time=>{clock.value=weather.windTime.value;flock.visible=weather.rain.value<.5;};
}
