import * as THREE from 'three';

// A fall kicks up a low cloud at the shoulder's point of contact with the deck.
export function createFallDust(parent) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  for (let i = 0; i < 13; i++) {
    const angle = i * 2.4;
    const radius = 7 + i % 4 * 2;
    const x = 32 + Math.cos(angle) * Math.sqrt(i) * 4;
    const y = 32 + Math.sin(angle) * Math.sqrt(i) * 4;
    const puff = ctx.createRadialGradient(x,y,0,x,y,radius);
    puff.addColorStop(0,'rgba(255,255,255,.72)');
    puff.addColorStop(1,'rgba(255,255,255,0)');
    ctx.fillStyle = puff;
    ctx.fillRect(x-radius,y-radius,2*radius,2*radius);
  }
  const map = new THREE.CanvasTexture(canvas);
  const slots = Array.from({length: 8}, () => {
    const material = new THREE.SpriteMaterial({map, color:0xb9ada0, transparent:true, depthWrite:false});
    const group = new THREE.Group();
    for (let i=0;i<5;i++) group.add(new THREE.Sprite(material));
    group.visible=false;
    parent.add(group);
    return {group,material,started:0};
  });
  let cursor=0;
  return {
    emit(x,z,heading,time) {
      const slot=slots[cursor++ % slots.length];
      slot.started=time;
      slot.group.position.set(x-Math.sin(heading)*.9,.09,z-Math.cos(heading)*.9);
      slot.group.rotation.y=heading;
      slot.group.visible=true;
    },
    tick(time) {
      for (const {group,material,started} of slots) {
        if(!group.visible) continue;
        const t=(time-started)/.82;
        if(t>=1){group.visible=false;continue;}
        const spread=Math.sqrt(t);
        material.opacity=.7*(1-t)*(1-t);
        group.children.forEach((sprite,i)=>{
          const angle=i*2.4;
          sprite.position.set(Math.cos(angle)*spread*.68,.03+spread*(.12+i*.025),Math.sin(angle)*spread*.48);
          sprite.scale.setScalar(.23+spread*(.6+i*.06));
        });
      }
    },
    clear(){for(const {group} of slots)group.visible=false;}
  };
}
