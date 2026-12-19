import { radius, sectors } from './hardpoint.js';

const gap = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const styles = [
  // movement speed, pause length, preference for less crowded routes
  ['active',1.1,.28,1], ['careful',.86,1.1,1], ['explorer',1,.52,1.5],
  ['social',.96,.68,.7], ['solo',1.04,.45,2],
];

export function resetMovement(bot, random) {
  const [style,pace,pause,space] = styles[bot.id % styles.length];
  Object.assign(bot, {
    style, pace:pace*(.94+random()*.12), pause:pause*(.8+random()*.4), space,
    vx:0,vz:0, patrol:null, duty:null, slot:null, holdUntil:0,
    detour:null, avoid:null, stalled:0, rerouted:false, progress:null,
    personallyVisible:false, cover:null, shortcutFrom:null,
  });
}

// Keep assignments across planning ticks. A player already inside takes a slot.
export function assignDuties(match) {
  const point = match.hardpoint;
  if (!point || match.time < point.nextAssignment && point.assigned === point.index) return;
  point.nextAssignment = match.time + .45;
  const sector = sectors[point.index];
  for (const team of ['blue','red']) {
    const alive = match.actors.filter(a=>a.alive && a.team===team);
    const bots = alive.filter(a=>a.id);
    const inside = alive.some(a=>!a.id && gap(a,sector)<=radius);
    const score = a => gap(a,sector) - (point.assigned===point.index && a.duty==='capture'?7:0)
      + (a.phase==='retreat'?40:0) - (a.role==='entry'?3:0);
    bots.sort((a,b)=>score(a)-score(b) || a.id-b.id);
    bots.forEach((a,i)=>{
      const slot = i + Number(inside);
      a.slot = slot;
      a.duty = slot<2?'capture':slot<4?'perimeter':slot%2?'roam':'patrol';
    });
  }
  point.assigned = point.index;
}

function crowd(bot,world,p) {
  let cost = 0;
  for(const death of world.deaths ?? []){
    const age=world.match.time-death.time;
    if(age>10 || death.team!==bot.team)continue;
    cost+=Math.max(0,7-gap(p,death))*(1-age/10)*(bot.style==='active'?1:2.5);
  }
  for (const a of world.match.actors) {
    if (!a.alive || a===bot || a.team!==bot.team) continue;
    const d = Math.min(gap(p,a),a.goal?gap(p,a.goal):Infinity);
    cost += Math.max(0,5-d)*bot.space;
    // Penalize routes through a group, even when the endpoint is empty.
    const dx=p.x-bot.x, dz=p.z-bot.z;
    const u=((a.x-bot.x)*dx+(a.z-bot.z)*dz)/(dx*dx+dz*dz || 1);
    if (u>.12 && u<.9 && Math.hypot(bot.x+u*dx-a.x,bot.z+u*dz-a.z)<1.6) cost+=2*bot.space;
    if (bot.style==='social' && d>2 && d<7) cost -= 1.8;
  }
  if (bot.avoid && world.match.time<bot.avoid.until && gap(p,bot.avoid)<4) cost+=30;
  return cost;
}

export function patrolGoal(bot,world) {
  const {match,random,open} = world;
  if (bot.patrol && gap(bot,bot.patrol)<.85) {
    if (!bot.holdUntil) bot.holdUntil=match.time+bot.pause;
    if (match.time<bot.holdUntil) return bot;
    bot.holdUntil=0;
    bot.patrol=null;
  }
  if (bot.patrol) return bot.patrol;
  const lanes = match.actors.length>12?[-15,-10,-5,0,5,10,15,26,37]:[-15,-10,-5,0,5,10,15];
  let best=Infinity;
  for (const lane of lanes) {
    for (const z of [-22,-13,-5]) {
      const p={x:lane+random()*3-1.5,z:z+random()*4-2};
      const d=gap(bot,p);
      if (d<5 || !open(bot,p.x,p.z)) continue;
      if (match.hardpoint && gap(p,sectors[match.hardpoint.index])<6) continue;
      const cost=crowd(bot,world,p)+random()*3 + d*(bot.style==='explorer' ? .04 : .21)
        + Math.abs(lane-bot.x)*.1 + (bot.role==='flank' && Math.abs(lane)<10?3:0)
        + (bot.role==='sniper' && z!==(bot.team==='blue'?-5:-22)?4:0);
      if (cost<best) { best=cost; bot.patrol=p; }
    }
  }
  return bot.patrol ?? bot;
}

export function objectiveGoal(bot,world,goal,sight) {
  const sector=sectors[world.match.hardpoint.index];
  const capture=bot.duty==='capture';
  const d=gap(bot,sector);
  if (bot.duty==='patrol') return d<radius+1 ? patrolGoal(bot,world) : goal;
  if (sight && bot.phase==='engage' && (capture ? d<radius && gap(goal,sector)<radius : gap(goal,sector)>radius+1)) return goal;
  if (!sight) bot.phase='objective';
  const r=capture?2:bot.duty==='perimeter'?6.4:9;
  const base=(bot.team==='blue'?0:Math.PI) + (bot.slot%2?1:-1)*.96
    + (bot.duty==='roam'?world.match.time*.22+bot.slot:0);
  let best=Infinity, spot=null;
  for (let i=0;i<12;i++) {
    const turn=Math.ceil(i/2)*(i%2?1:-1)*Math.PI/6;
    const p={x:sector.x+r*Math.sin(base+turn),z:sector.z+r*Math.cos(base+turn)};
    if (!world.open(bot,p.x,p.z)) continue;
    const cost=crowd(bot,world,p)+Math.abs(turn)*2;
    if (cost<best) { best=cost; spot=p; }
  }
  if (!spot) return capture?sector:patrolGoal(bot,world);
  return gap(bot,spot)<.8?bot:spot;
}

// Predict the nearest approach, passing on the right in a head-on meeting.
export function advance(bot,world,dt,next,speed) {
  const dx=next[0]-bot.x, dz=next[1]-bot.z;
  const d=Math.hypot(dx,dz);
  if (d<.09) {
    bot.path.shift();
    bot.progress=null;
    bot.stalled=bot.blockedFor=0;
    bot.rerouted=false;
    return;
  }
  const ux=dx/d, uz=dz/d;
  let side=0, forward=1;
  for (const a of world.match.actors) {
    if (!a.alive || a===bot) continue;
    const x=a.x-bot.x,z=a.z-bot.z;
    if (x*x+z*z>2.5**2) continue;
    const ahead=x*ux+z*uz;
    if (ahead<0) continue;
    const vx=(a.vx||0)-ux*speed,vz=(a.vz||0)-uz*speed;
    const t=Math.min(.4,Math.max(0,-(x*vx+z*vz)/(vx*vx+vz*vz+.001)));
    const near=Math.hypot(x+t*vx,z+t*vz);
    if (near>=1.5) continue;
    const offset=(z+t*vz)*ux-(x+t*vx)*uz;
    const weight=(1.5-near)/1.5;
    side+=(offset>.16?-1:1)*weight*1.4;
    if (ahead<1.5 && Math.abs(offset)<.8) forward=Math.min(forward,Math.max(.12,(ahead-.55)*1.1));
  }
  const step=Math.min(d,speed*dt);
  function move(f,s) {
    const k=step/Math.max(1,Math.hypot(f,s));
    const x=bot.x+k*(ux*f-uz*s),z=bot.z+k*(uz*f+ux*s);
    if (!world.open(bot,x,z)) return false;
    bot.x=x; bot.z=z;
    return true;
  }
  const wait=bot.blockedFor, sign=side<0?-1:1;
  if (wait>=.6 && wait<.95) move(-.6,sign) || move(-.6,-sign) || move(-1,0);
  else if (!move(forward,side) && !move(forward,0) && wait>=.3) move(0,sign) || move(0,-sign);

  // Sideways shuffling doesn't count. Keep the stall timer through a replan.
  const left=Math.hypot(next[0]-bot.x,next[1]-bot.z);
  if (!bot.progress || bot.progress.node!==next) bot.progress={node:next,best:d};
  if (left<bot.progress.best-.12) {
    bot.progress.best=left;
    bot.blockedFor=bot.stalled=0;
    bot.rerouted=false;
  } else {
    bot.blockedFor+=dt;
    bot.stalled+=dt;
  }
  if (bot.stalled>=1 && !bot.rerouted) {
    bot.rerouted=true;
    bot.nextPlan=0;
  }
  if (bot.stalled>=2) {
    bot.avoid={x:next[0],z:next[1],until:world.match.time+5};
    bot.patrol=null;
    bot.holdUntil=0;
    const goal=patrolGoal(bot,world);
    bot.detour=goal===bot?null:{goal,until:world.match.time+2.5};
    bot.path=[];
    bot.nextPlan=bot.blockedFor=bot.stalled=0;
    bot.rerouted=false;
  }
}
