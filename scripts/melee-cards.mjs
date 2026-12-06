
import {chromium} from 'playwright-core';
import {writeFile} from 'node:fs/promises';
const b=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']});
const p=await b.newPage({viewport:{width:700,height:200}});
p.on('pageerror',e=>console.log('PAGEERROR',e.message));
await p.route('**/preview.html',r=>r.fulfill({contentType:'text/html',body:'<html><body style="margin:0;background:transparent"></body></html>'}));
await p.goto('http://127.0.0.1:5173/preview.html');
for(const id of ['knife','stiletto','bowie']){
 await p.evaluate(async(id)=>{
  const T=await import('/node_modules/three/build/three.module.js');
  const {createMeleeWeapon}=await import('/src/melee.js');
  const {RoomEnvironment}=await import('/node_modules/three/examples/jsm/environments/RoomEnvironment.js');
  const renderer=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});window.preview?.dispose();window.preview=renderer;document.body.replaceChildren();
  renderer.setPixelRatio(2);renderer.setSize(700,200);renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.45;renderer.setClearColor(0x000000,0);
  document.body.append(renderer.domElement);
  const scene=new T.Scene();
  const pmrem=new T.PMREMGenerator(renderer);
  scene.environment=pmrem.fromScene(new RoomEnvironment(),.04).texture;
  scene.environmentIntensity=1.35;
  scene.add(new T.HemisphereLight(0xd9e9ff,0x3d3329,2.4));
  const key=new T.DirectionalLight(0xffe8c6,4.8);key.position.set(1.4,2,1.4);scene.add(key);
  const rim=new T.DirectionalLight(0x93c4ff,2.5);rim.position.set(-1.2,1.2,-1.2);scene.add(rim);
  const weapon=createMeleeWeapon(id);weapon.rotation.z=.04;scene.add(weapon);
  const camera=new T.PerspectiveCamera(22,3.5,.001,10);camera.position.set(.31,.060,.015);camera.lookAt(0,-.005,-.105);scene.add(camera);
  renderer.render(scene,camera);
  pmrem.dispose();
 },id);
 const data=await p.evaluate(()=>window.preview.domElement.toDataURL('image/png'));
 await writeFile('public/weapons/melee-'+id+'.png',Buffer.from(data.split(',')[1],'base64'));
}
await b.close();
