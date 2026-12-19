import { MathUtils } from 'three';

// One half-cycle per contact. Only displacement resolved by collision can advance it.
export class Gait {
  constructor(){this.reset();}
  reset(){
    this.phase=Math.PI*.5;
    this.count=this.speed=this.weight=this.stop=this.rebound=this.turn=0;
    this.side=1;
    this.yaw=null;
    this.lateral=0;
    this.forward=1;
  }
  update(dx,dz,yaw,dt,grounded,crouch,sprint){
    const distance=grounded?Math.hypot(dx,dz):0;
    const v=distance/dt;
    const delta=yaw-(this.yaw??yaw);
    this.yaw=yaw;
    this.turn=MathUtils.damp(this.turn,MathUtils.clamp(Math.atan2(Math.sin(delta),Math.cos(delta))/dt,-4,4),10,dt);
    this.stop=MathUtils.clamp(this.stop*Math.exp(-10*dt)+(grounded?this.speed-v:0)*.004,-.018,.032);
    this.speed=v;
    this.rebound*=Math.exp(-17*dt);
    this.weight=MathUtils.damp(this.weight,Math.min(1,v/2),14,dt);
    if(distance<1e-5)return false;
    const sin=Math.sin(yaw),cos=Math.cos(yaw);
    this.lateral=MathUtils.damp(this.lateral,(dx*cos-dz*sin)/distance,16,dt);
    this.forward=MathUtils.damp(this.forward,(-dx*sin-dz*cos)/distance,16,dt);
    const length=(crouch?.98:MathUtils.lerp(.75,1.65,MathUtils.smoothstep(v,.3,5))+.39*sprint)
      *(1-.095*Math.abs(this.lateral)+.115*Math.min(0,this.forward));
    const previous=Math.floor(this.phase/Math.PI);
    this.phase+=Math.PI*Math.min(distance/length,4.6*dt);
    if(Math.floor(this.phase/Math.PI)===previous)return false;
    this.side=-this.side;
    this.count++;
    this.rebound=(crouch?.003:.007+.004*sprint);
    return true;
  }
  footX(){return this.side*.138+this.lateral*.18;}
  footZ(){return -.119-this.forward*.25+this.side*.035;}
}
