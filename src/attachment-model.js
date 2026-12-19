import * as T from 'three';

// Mount in the same model space as the muzzle, grip and sight anchors.
export function buildAttachments(model,guns){
  const rigs=new Map();
  const steel=new T.MeshStandardMaterial({color:0x242a30,metalness:.72,roughness:.43});
  const polymer=new T.MeshStandardMaterial({color:0x303331,roughness:.76});
  for(const [id,gun] of Object.entries(guns)){
    if(!gun.mods?.length && !gun.mastery)continue;
    const root=new T.Group(), mounts=[];
    root.name='attachments-'+id;
    model.add(root);
    rigs.set(id,{root,mounts});
    function mount(anchor,geo,material,x,y,z){
      const mesh=new T.Mesh(geo,material);
      root.add(mesh);
      mounts.push({mesh,anchor,offset:new T.Vector3(x,y,z)});
      return mesh;
    }
    const has=k=>gun.mods?.includes(k);
    if(gun.lengthAdded){
      const len=gun.lengthAdded;
      const radius=has('brake')?.019:.025;
      mount('muzzle',new T.CylinderGeometry(radius,radius,len,18),steel,0,0,-len/2).rotation.x=Math.PI/2;
      for(let i=0;i<4;i++)mount('muzzle',new T.TorusGeometry(radius,.0015,6,18),polymer,0,0,-len*(.12+i*.14));
    }
    if(has('optic')){
      for(const z of [-.052,.015,.064]){
        mount('sight',new T.TorusGeometry(.031,.006,8,24),steel,0,0,z);
      }
      mount('sight',new T.CylinderGeometry(.031,.031,.116,24,1,true),steel,0,0,.006).rotation.x=Math.PI/2;
    }
    if(has('grip'))mount('supportGrip',new T.CylinderGeometry(.016,.019,.099,14),polymer,.018,-.045,0).rotation.x=-.12;
    if(has('magazine'))mount('magazine',new T.BoxGeometry(.044,.07,.078),polymer,.03,-.055,0);
    if(has('stock'))mount('triggerGrip',new T.BoxGeometry(.034,.048,.16),polymer,0,.045,.125);
    if(gun.mastery){
      const finish=new T.MeshStandardMaterial({color:gun.mastery>1?0xffb53b:0x58c8b5,metalness:.65,roughness:.32});
      mount('magazine',new T.BoxGeometry(.046,.014,.079),finish,.03,0,0);
      if(gun.mastery>1){
        mount('triggerGrip',new T.TorusGeometry(.015,.002,6,14),finish,-.032,.01,-.07).rotation.y=Math.PI/2;
        mount('triggerGrip',new T.OctahedronGeometry(.013),finish,-.032,-.014,-.07);
      }
    }
  }
  return (id,anchors,sight)=>{
    for(const [key,{root,mounts}] of rigs){
      root.visible=id===key;
      if(!root.visible)continue;
      for(const {mesh,anchor,offset} of mounts)mesh.position.copy(anchor==='sight'?sight:anchors[anchor]).add(offset);
    }
  };
}
