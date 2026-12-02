import {callSign} from './call-signs.js';
import {createReplay} from './battle-replay.js';
import {world} from './world-scale.js';

export function createMissionReplay(units, drones) {
  const replay = createReplay(158);
  const actors = Array.from({length:1+units.length+drones.length},(_,id)=>({
    id,name:callSign(id),team:id?'red':'blue',weapon:'carbine',hp:0,lastShot:-100,
    pitch:0,yaw:0,x:0,y:0,z:0,alive:false,serial:-1,
  }));
  const match = {time:0,actors};
  let ticks = 0, clip = null, killer = null;
  for(const [i,u] of units.entries()) u.replayId = i+1;
  for(const [i,d] of drones.entries()) d.replayId = i+units.length+1;

  function event(type,actor,target,value,weapon=actors[actor].weapon) {
    if (type === 'shot') actors[actor].lastShot = match.time;
    replay.record({type,time:match.time,actor,target,value,weapon});
  }
  function sync(enemy,root,ground,eye,yaw,pitch) {
    const a = actors[enemy.replayId];
    const alive = enemy.phase !== 'dead';
    if(alive && a.serial !== enemy.serial) {
      a.serial = enemy.serial;
      a.lastShot = -100;
      event('spawn',a.id);
    }
    a.alive = alive;
    a.hp = enemy.hp;
    a.x = root.position.x;
    a.z = root.position.z;
    a.y = eye;
    a.groundY = ground;
    a.pitch = pitch;
    a.yaw = yaw;
    a.kind = enemy.id;
    return a;
  }
  return {
    replay, event,
    get clip(){return clip;},
    reset(){
      ticks=0; clip=killer=null; replay.reset(); match.time=0;
      for(const a of actors){a.serial=-1;a.lastShot=-100;}
    },
    shot(enemy,origin,direction,length){
      event('shot',enemy.replayId);
      event('ray',enemy.replayId,null,[...origin.toArray(),...direction.toArray(),length]);
    },
    damage(source,amount,hp){
      if(!source) return;
      const id=source.replayId;
      event('hit',id,0,'body');
      event('damage',id,0,amount);
      if(hp<=0 && killer===null) {
        killer=id;
        event('kill',id,0,{zone:'body',distance:Math.round(Math.hypot(actors[id].x-actors[0].x,actors[id].z-actors[0].z))});
        event('death',0,id);
      }
    },
    sample(time,player,hp,pose){
      match.time=time;
      if(++ticks%2 && killer===null) return;
      const p=actors[0];
      Object.assign(p,pose,{x:player.x,y:player.y,z:player.z,hp,alive:hp>0});
      for(const u of units) {
        const root=u.model.root,feet=root.position.y, crouch=u.crouch || 0;
        const a=sync(u,root,feet,feet+world.eye-crouch*world.rigCrouch,root.rotation.y-Math.PI,u.aimPitch || 0);
        a.hitZone=u.hitZone; a.hitSide=u.impactSide; a.reactionAt=u.reactionAt;
        a.flinchPower=u.flinchPower; a.flinchDuration=u.flinchDuration;
        a.readyWeight=u.readyWeight; a.reloadProgress=u.reloadProgress; a.gait=u.gait; a.crouch=crouch; a.movingWeight=u.movement; a.travelX=u.travelX; a.travelZ=u.travelZ;
      }
      for(const d of drones) {
        const pos=d.model.position;
        sync(d,d.model,pos.y,pos.y,Math.atan2(pos.x-player.x,pos.z-player.z),
          Math.atan2(player.y-pos.y,Math.hypot(player.x-pos.x,player.z-pos.z)));
      }
      replay.capture(match);
      if(killer!==null && !clip) clip=replay.clip(5.2);
    },
    setTime(t){match.time=t;},
  };
}
