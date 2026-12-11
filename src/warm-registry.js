// Register resources by owner; save BOTH flags for every node, including visible
// children of hidden groups. Always restore on failed compilation/draw as well.
export function createWarmRegistry() {
  const entries = new Map(),stages=new Map();
  return {
    register(name, root) { if(root) entries.set(name, root); },
    registerStage(name, draw) {stages.set(name,draw);},
    run(name) {
      if(!stages.has(name))throw Error('Unregistered warm stage '+name);
      return stages.get(name)();
    },
    async draw(draw) {
      const saved=new Map();
      for(const root of entries.values()) root.traverse(object=>{
        if(saved.has(object))return;
        saved.set(object,{visible:object.visible,frustumCulled:object.frustumCulled,layerMask:object.layers?.mask});
      });
      for(const [object] of saved) {
        let visible=true;
        if(object.isLight)for(let node=object;node;node=node.parent) {
          if(!(saved.get(node)?.visible ?? node.visible)){visible=false;break;}
        }
        object.visible=visible;
        if(object.isMesh || object.isSprite || object.isLine) object.frustumCulled=false;
      }
      try {await draw();}
      finally {for(const [object,{layerMask,...flags}] of saved){Object.assign(object,flags);if(object.layers)object.layers.mask=layerMask;}}
    },
    get names(){return [...entries.keys(),...stages.keys()];},
  };
}
