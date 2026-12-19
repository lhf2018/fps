export const compatible=['carbine','m4a1','smg','dmr'];
export const options={
  suppressor:['消音器','听觉半径 −45% · 枪身 +16 cm'],
  brake:['补偿器','后坐力 −18% · 声音 +15%'],
  grip:['垂直握把','后坐力 −10% · 开镜速度 −10%'],
  magazine:['扩容弹匣','弹量 +30% · 换弹时间 +15%'],
  stock:['轻量枪托','转向惯性 −22% · 后坐力 +10%'],
  optic:['四倍镜','放大 4 倍 · 开镜速度 −18%'],
};
export function validMods(id,list) {
  if(!compatible.includes(id)||!Array.isArray(list))return [];
  return Object.keys(options).filter(key=>list.includes(key) && !(key==='brake'&&list.includes('suppressor')));
}
export function equipped(id,base,list){
  const mods=validMods(id,list);
  if(!mods.length)return base;
  const has=k=>mods.includes(k);
  return {...base,mods,
    capacity:Math.round(base.capacity*(has('magazine')?1.3:1)),
    reload:Math.round(base.reload*(has('magazine')?1.15:1)),
    recoil:base.recoil*(has('brake')?.82:1)*(has('grip')?.9:1)*(has('stock')?1.1:1),
    adsRate:base.adsRate*(has('optic')?.82:1)*(has('grip')?.9:1),
    report:has('suppressor')?.55:has('brake')?1.15:1,
    lengthAdded:has('suppressor')?.16:has('brake')?.04:0,
    inertia:has('stock')?.78:1,optic:has('optic'),
  };
}
