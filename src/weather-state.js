import * as T from 'three';

export const forecasts = {
  clear:     {cloud:.04, rain:0, wind:.23, water:0},
  overcast:  {cloud:.78, rain:0, wind:.54, water:0},
  storm:     {cloud:1, rain:1, wind:1, water:1},
  afterrain: {cloud:.42, rain:0, wind:.37, water:.81},
};
export const drains = [[-9.3,-11.47],[11.7,-21.47],[31,-1.6],[-21.4,-29.47]];
export const basins = [[-.8,-1.9,3.3,2.65], [-2.8,-3.5,3.05,3.10], [2.25,-8.55,3.65,2.10], [.7,-12.55,4.2,2.23],
  [4.6,-.7,2.35,1.4], [-6.5,-8.3,1.65,2.32], [-2.5,2.2,2.1,1.15], [13,-17.5,4.1,2.15], [-13.2,-27.3,3.1,2.45],
  [-15.5,-8.4,3.7,1.65], [17.4,2,3.75,1.9], ...drains.map(([x,z])=>[x,z,2.24,.93])];

const size=640, pitch=80/size;
const cell=v=>T.MathUtils.clamp(Math.floor(v/pitch),0,size-1);
const index=(x,z)=>4*(cell(x+32)+cell(z+58)*size);

// R = first rain interception height, G = local shade, B = basin retention,
// A = sheltered slab. One lookup replaces the per-fragment basin loop.
export class WeatherState {
  constructor(name,day=true){
    this.name=Object.hasOwn(forecasts,name)?name:'clear';
    const preset=forecasts[this.name];
    this.cloud={value:preset.cloud};
    this.rain={value:preset.rain};
    this.wind={value:preset.wind};
    this.water={value:new T.Vector2(preset.water,preset.water)};
    this.sun=day?1:.34;
    this.flash=0;
    this.time=0;
    this.windTime={value:0};
    this.data=new Uint8Array(size*size*4);
    this.cover={value:new T.DataTexture(this.data,size,size)};
    this.cover.value.magFilter=this.cover.value.minFilter=T.LinearFilter;
    this.eaves=[];
    this.supports=new Map();
  }
  bake(boxes,light){
    const a=this.data;
    for(const {min,max} of boxes){
      // Store only reachable tops in metre bins for the two foot IK queries.
      if(max.y>.015 && max.y<6 && max.x-min.x>.12 && max.z-min.z>.12){
        for(let x=Math.floor(min.x);x<=max.x;x++)for(let z=Math.floor(min.z);z<=max.z;z++){
          const key=z*128+x;
          if(!this.supports.has(key))this.supports.set(key,[]);
          this.supports.get(key).push({min,max});
        }
      }
      if(max.y<.28)continue;
      const roof=min.y>1.85 && max.x-min.x>1 && max.z-min.z>.78;
      for(let z=cell(min.z+58);z<=cell(max.z+58);z++){
        for(let x=cell(min.x+32);x<=cell(max.x+32);x++){
          const i=4*(z*size+x);
          a[i]=Math.max(a[i],Math.min(255,Math.ceil(max.y*16)));
          if(roof)a[i+3]=255;
        }
      }
      if(roof && max.y>3 && max.x-min.x>4 && max.z-min.z>3){
        for(const x of [min.x+.18,max.x-.18])this.eaves.push([x,max.y,max.z+.17]);
      }
    }
    for(let z=0;z<size;z++)for(let x=0;x<size;x++){
      const g=light.image.data[4*((z>>1)*320+(x>>1))+1];
      a[4*(z*size+x)+1]=Math.min(255,3*(255-g));
    }
    for(const [cx,cz,w,h] of [...basins,...this.eaves.map(([x,,z])=>[x,z+.22,.74,.57])]){
      for(let z=cz-h*1.23;z<=cz+h*1.23;z+=pitch)for(let x=cx-w*1.23;x<=cx+w*1.23;x+=pitch){
        const i=index(x,z);
        const edge=Math.hypot((x-cx)/w,(z-cz)/h)+.08*Math.sin(x*7.8+z*4.9)+.06*Math.cos(z*13.5-x*6.2)+.09*Math.cos(2*x-z*3);
        const inlet=drains.some(([u,v])=>Math.abs(x-u)<.98 && Math.abs(z-v)<.33);
        if(!inlet&&!a[i+3])a[i+2]=Math.max(a[i+2],Math.min(255,255*(1.08-edge)));
      }
    }
    this.cover.value.needsUpdate=true;
  }
  set(name){
    if(!Object.hasOwn(forecasts,name))return;
    this.name=name;
    if(name==='afterrain' && this.water.value.y<.01)this.water.value.set(.81,.81);
  }
  tick(dt){
    const goal=forecasts[this.name];
    for(const key of ['cloud','rain','wind']){
      const u=this[key];
      u.value=T.MathUtils.damp(u.value,goal[key],.55,dt);
      if(Math.abs(goal[key]-u.value)<.002)u.value=goal[key];
    }
    const warmth=this.sun*(1-.72*this.cloud.value);
    const wet=this.water.value;
    const rain=this.rain.value;
    wet.x=T.MathUtils.clamp(wet.x+dt*(rain*.08-(1-rain)*(.001+.004*warmth)),0,1);
    wet.y=T.MathUtils.clamp(wet.y+dt*(rain*.08-(1-rain)*(.0006+.0012*warmth)),0,1);
    this.flash*=Math.exp(-dt*8);
    this.time+=dt;
    this.windTime.value+=dt*(.65+this.wind.value);
  }
  support(x,z,y){
    const boxes=this.supports.get(Math.floor(z)*128+Math.floor(x));
    let top=Math.max(0,y-.19);
    if(boxes)for(const {min,max} of boxes){
      if(max.y<=y+.235 && max.y>top && x>=min.x && x<=max.x && z>=min.z && z<=max.z)top=max.y;
    }
    return top;
  }
  inside(x,y,z){
    const i=index(x,z);
    return !!this.data[i+3] && this.data[i]/16>y+.06;
  }
  wetness(x,z,y=0){
    if(this.inside(x,y,z))return 0;
    const wet=this.water.value;
    return T.MathUtils.lerp(wet.x,wet.y,this.data[index(x,z)+1]/255);
  }
  depth(x,z){
    return Math.max(0,this.data[index(x,z)+2]/255+this.wetness(x,z)-1.17);
  }
  dispose(){this.cover.value.dispose();}
}
