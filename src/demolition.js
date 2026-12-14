export const sites = [{code:'A',x:-14,z:-12},{code:'B',x:13,z:-24}];
export const orders = ['自由行动','前往 A','前往 B','跟随我','原地防守','请求支援'];
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const position = ({x,z}) => ({x,z});

export function beginRound(m,size,random) {
  const round = m.scores.blue + m.scores.red + 1;
  const attack = round <= 3 ? 'blue' : 'red';
  m.demolition = {
    round, attack, defense:attack==='blue'?'red':'blue',
    carrier:attack==='blue'?0:size, target:sites[Math.floor(random()*2)],
    remaining:120, action:null, planted:null, dropped:null,
    order:0, menu:false, watch:0, winner:null, pause:4,
  };
  m.reconUntil = {blue:0,red:0};
  for (const a of m.actors) {
    a.stats.streak=0;
    a.roundScore=a.stats.score;
    a.roundKills=a.stats.kills;
  }
}

export function issueOrder(m,order) {
  const d=m.demolition;
  d.menu=false;
  d.order=order;
  d.rally=position(m.actors[0]);
  for (const a of m.actors) a.hold=position(a);
}

export function objective(m,a) {
  const d=m.demolition;
  if (!a.alive || d.winner || m.countdown>0) return null;
  if (d.planted) return a.team===d.defense && distance(a,d.planted)<1.9 ? d.planted : null;
  return a.id===d.carrier ? sites.find(s=>distance(a,s)<=3.2) : null;
}

export function roundGoal(m,a) {
  const d=m.demolition, player=m.actors[0];
  if (d.action?.id===a.id) return a;
  const attacking=a.team===d.attack;
  if (d.planted && !attacking && a.id===d.responder) return d.planted;
  if (attacking && d.dropped && d.responder===a.id) return d.dropped;
  const order=a.team==='blue'?d.order:0;
  if (!d.planted && order===4 && a.hold) return a.hold;
  if (!d.planted && order===3 && player.alive) return player;
  if (!d.planted && order===5) return d.rally;
  const carrier=m.actors[d.carrier];
  const center=d.planted || sites[order-1] || (attacking
    ? (carrier?.id===0 && distance(carrier,d.target)>8 ? carrier : d.target)
    : sites[a.id%2]);
  if (a.id===d.carrier) return center;
  const angle=a.id*2.4;
  return {x:center.x+3.8*Math.cos(angle),z:center.z+3.8*Math.sin(angle)};
}

export function tickRound(m,dt,held) {
  const d=m.demolition;
  if (d.winner) return;
  if (!m.actors[0].alive) {
    d.menu=false;
    d.order=0;
  }
  const alive=m.actors.filter(a=>a.alive);
  const attackers=alive.filter(a=>a.team===d.attack);
  const defenders=alive.filter(a=>a.team===d.defense);
  function win(team,reason) {
    d.winner=team;
    d.reason=reason;
    d.action=null;
    d.menu=false;
    m.scores[team]++;
    const teamActors=m.actors.filter(a=>a.team===team);
    const delta=a=>a.stats.score-(a.roundScore??0);
    const star=teamActors.sort((a,b)=>delta(b)-delta(a))[0];
    d.mvp=star.name;
    if (star.stats.kills-(star.roundKills??0)===teamActors.length) d.mvp+=' · ACE';
    star.stats.mvps=(star.stats.mvps??0)+1;
  }
  if (!defenders.length) return win(d.attack,'防守方全灭');
  if (!attackers.length && !d.planted) return win(d.defense,'进攻方全灭');
  d.remaining=Math.max(0,d.remaining-dt);
  if (d.remaining<1e-8) return d.planted ? win(d.attack,'爆破成功') : win(d.defense,'进攻超时');
  const carrier=m.actors[d.carrier];
  if (carrier && !carrier.alive) {
    d.dropped=position(carrier);
    d.carrier=null;
  }
  if (d.dropped) {
    const next=attackers.find(a=>distance(a,d.dropped)<1.8);
    if (next) { d.carrier=next.id; d.dropped=null; }
  }
  const point=d.planted||d.dropped;
  if (point) {
    const bots=(d.planted?defenders:attackers).filter(a=>a.id);
    d.responder=bots.find(a=>a.id===d.action?.id)?.id ?? bots.sort((a,b)=>distance(a,point)-distance(b,point))[0]?.id;
  }
  const actor=alive.find(a=>(a.id ? a.id===(d.planted?d.responder:d.carrier) : held) && objective(m,a));
  if (!actor) { d.action=null; return; }
  const site=objective(m,actor);
  if (d.action?.id!==actor.id || d.action.code!==site.code)
    d.action={id:actor.id,code:site.code,elapsed:0,total:d.planted?5:3};
  d.action.elapsed+=dt;
  if (d.action.elapsed+1e-8<d.action.total) return;
  actor.stats.score+=200;
  d.action=null;
  if (d.planted) {
    actor.stats.defuses=(actor.stats.defuses??0)+1;
    return win(d.defense,'拆除成功');
  }
  actor.stats.plants=(actor.stats.plants??0)+1;
  d.planted={...position(actor),code:site.code};
  d.carrier=null;
  d.remaining=40;
}

export function spectator(m) {
  if (m.actors[0].alive) return null;
  const mates=m.actors.filter(a=>a.team==='blue' && a.alive);
  const n=mates.length;
  return n ? mates[((m.demolition.watch%n)+n)%n] : null;
}
