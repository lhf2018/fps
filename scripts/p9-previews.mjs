import {chromium} from 'playwright-core';
import {writeFile} from 'node:fs/promises';
const b=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']});
const p=await b.newPage({viewport:{width:720,height:480}});
p.on('pageerror',e=>console.error(e));
await p.route('**/preview.html',r=>r.fulfill({contentType:'text/html',body:'<html><body></body></html>'}));
await p.goto('http://127.0.0.1:5173/preview.html');
for(const variant of ['standard','tactical']){
 for(const angle of ['side','rear','aim','ground']){
 await p.evaluate(async({variant,angle})=>{
 const T=await import('/node_modules/three/build/three.module.js'),{createP9}=await import('/src/riposte/p9.js');
 window.preview?.dispose(); document.body.replaceChildren();
 const renderer=new T.WebGLRenderer({antialias:true});window.preview=renderer;renderer.setSize(720,480);document.body.append(renderer.domElement);
 const scene=new T.Scene();scene.background=new T.Color('#202831');scene.add(new T.HemisphereLight(0xc9e3ff,0x443329,3));
 const light=new T.DirectionalLight(0xffe6c6,4);light.position.set(1,2,1);scene.add(light);
 const gun=createP9(variant==='tactical');scene.add(gun);
 const camera=new T.PerspectiveCamera(78,1.5,.001,10);
 const positions={side:[.30,.025,-.06],rear:[.13,.14,.24],aim:[0,.058,.30],ground:[.25,.25,.16]};
 camera.position.fromArray(positions[angle]);camera.lookAt(0,-.025,-.055);renderer.render(scene,camera);
 },{variant,angle});
 await p.screenshot({path:`artifacts/grip-route/p9-${variant}-${angle}.png`});
 if(angle==='side')await p.locator('canvas').screenshot({path:`public/weapons/pistol-${variant}.png`,type:'png'});
 }
}
await b.close();
