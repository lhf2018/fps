import {locoFamSel} from './riposte/locomotion.js';
const directionFamily=Array.from({length:8},(_,i)=>{const a=-Math.PI+i*Math.PI/4;return {a,ux:Math.sin(a),uz:Math.cos(a),c:{v:1,cyc:Math.cos(a)<-.25?.75:Math.abs(Math.sin(a))>.7?.88:1,ty:0}};});
const directionSelection={};
// Riposte: Frontline (BenDBSS, MIT), vmKick and poseSoldier, adapted to the dock rigs.
// The initial displacement and velocity are sampled at shot age so replay uses the same impulse.
export function shotMotion(out, weapon, age, aim, shotTime) {
  const heavy = weapon === 'shotgun' || weapon === 'doublebarrel' || weapon === 'rpg';
  const kick = heavy ? .115 : .065, rot = heavy ? .22 : .13;
  const ads = 1 - .45 * aim;
  const phase = (heavy ? 21 : 28) * age;
  const decay = Math.exp(-(heavy ? 12 : 16) * age);
  const velocity = decay * Math.sin(phase) / (heavy ? 21 : 28);
  const position = decay * Math.cos(phase);
  const seed = Math.sin(shotTime * 193.7) * 43758.5453;
  const side = seed - Math.floor(seed) - .5;
  out.z = kick * ads * (.35 * position + 22 * velocity);
  out.y = kick * 4 * velocity;
  out.pitch = rot * ads * (.25 * position + 18 * velocity);
  out.yaw = side * rot * 10 * ads * velocity;
  out.roll = side * rot * 14 * velocity;
}

export function strideLength(speed, forward, crouch) {
  const t = Math.min(1, speed / 4.5);
  const amplitude = (.17 + .16 * t) * (1 - .3 * crouch) * locoFamSel(directionFamily,Math.acos(Math.max(-1,Math.min(1,forward))),directionSelection).cyc;
  const support = .62 - .18 * Math.min(1, speed / 5);
  return 2 * amplitude / support;
}

export function readySpring(actor, aiming, dt) {
  const stiffness = aiming ? 120 : 34, damping = aiming ? 17 : 11;
  actor.readyVelocity += ((Number(aiming) - actor.readyWeight) * stiffness - actor.readyVelocity * damping) * dt;
  actor.readyWeight = Math.max(0, Math.min(1, actor.readyWeight + actor.readyVelocity * dt));
}
