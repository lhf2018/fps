import {weapons} from './weapons.js';
import {identity} from './call-signs.js';
export const sites = [{code:'A',x:-14,z:-12},{code:'B',x:13,z:-24}];
export const orders = ['自由行动','前往 A','前往 B','跟随我','原地防守','请求支援'];
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const position = ({x,z}) => ({x,z});

export function beginRound(m,size,random) {
  const round = m.scores.blue + m.scores.red + 1;
  const classic=m.goal===7;
  m.history ??= [];
  const attack = round < m.goal ? 'blue' : 'red';
  m.demolition = {
    round, attack, classic, plan:Math.floor(random()*3), started:m.time,
    clutch:{}, contacts:{}, shop:false, choice:0,
    defense:attack==='blue'?'red':'blue',
    carrier:attack==='blue'?0:size, target:sites[Math.floor(random()*2)],
    remaining:120, action:null, planted:null, dropped:null,
    order:0, menu:false, watch:0, winner:null, pause:4,
  };
  m.reconUntil = {blue:0,red:0};
  for (const a of m.actors) {
    a.stats.streak=0;
    a.routeDone=false;
    a.feintUntil=null;
    a.roundScore=a.stats.score;
    a.roundKills=a.stats.kills;
  }
}

export function issueOrder(m,order) {
  const d=m.demolition;
  d.menu=false;
  d.order=order;
  d.ping=null;
  const mates=m.actors.filter(a=>a.id&&a.team==='blue'&&a.alive);
  d.assigned=mates.map(a=>a.id);
  d.command=mates.length?'执行中':'无法执行';
  radio(m,mates.length?mates[0].name+' · '+identity(mates[0].id).ack+orders[order]:'无人可响应');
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
  const elapsed=m.time-d.started;
  if (d.ping && a.team==='blue' && m.time<d.ping.until && a.id!==d.carrier) return d.ping;
  const carrier=m.actors[d.carrier];
  const role=[1,2,1,0][(a.id+3)%4];
  if (!order && !d.planted && !d.dropped) {
    if (!attacking) {
      const contact=d.contacts[a.team];
      if (contact && m.time-contact.time<5 && (role===1 || m.difficulty==='expert' && role===2))
        return contact;
    } else if (a.id!==d.carrier && elapsed<13 && !a.routeDone) {
      const other=carrier?.id===0 ? sites[Number(carrier.x<=0)] : sites.find(s=>s!==d.target);
      const via=d.plan===1 && role===1 ? {x:0,z:-11}
        : d.plan===2 && role===2 ? other : null;
      if (via && distance(a,via)>3) return via;
      if(via && d.plan===2 && !d.clutch[a.team] && !d.rotated){
        // Draw attention to the opposite site, then rejoin the carrier.
        a.feintUntil ??= m.time+2.2;
        if(m.time<a.feintUntil)return a;
      }
      a.routeDone=true;
    }
  }
  const center=d.planted || sites[order-1] || (attacking
    ? (carrier?.id===0 && distance(carrier,d.target)>8 ? carrier : d.target)
    : sites[a.id%2]);
  if (a.id===d.carrier) return center;
  const angle=a.id*2.4;
  const radius=d.planted ? [4,6,8][role] : [3.6,5,2.6][role];
  return {x:center.x+radius*Math.cos(angle),z:center.z+radius*Math.sin(angle)};
}

export function tickRound(m,dt,held) {
  const d=m.demolition;
  if (d.winner) return;
  if (!m.actors[0].alive) {
    d.menu=false;
    d.order=0;
  }
  const alive=m.actors.filter(a=>a.alive);
  if(d.command==='执行中'){
    const mates=alive.filter(a=>d.assigned.includes(a.id));
    const target=sites[d.order-1]||(d.order===3?m.actors[0]:d.rally);
    if(!mates.length||d.planted||!m.actors[0].alive)d.command='无法执行';
    else if(!d.order||mates.some(a=>distance(a,d.order===4?a.hold:target)<4))d.command='已到位';
    if(d.command==='已到位'&&d.order)squadLine(m,'done',mates.find(a=>distance(a,d.order===4?a.hold:target)<4));
    else if(d.command!=='执行中')radio(m,orders[d.order]+' · '+d.command);
  }
  const attackers=alive.filter(a=>a.team===d.attack);
  const defenders=alive.filter(a=>a.team===d.defense);
  for (const [team,own,others] of [[d.attack,attackers,defenders],[d.defense,defenders,attackers]]) {
    if (own.length===1 && others.length>=2 && !d.clutch[team]) {
      d.clutch[team]={id:own[0].id,count:others.length};
      if (own[0].id===0) squadLine(m,'clutch',own[0]);
    }
  }
  if (!d.planted && !d.action && !d.rotated && attackers.length && attackers.length<=m.actors.length*.3 &&
      d.carrier>0 && d.remaining>35 && distance(m.actors[d.carrier],d.target)>9 && m.difficulty!=='easy') {
    d.target=sites.find(s=>s!==d.target);
    d.rotated=true;
    if(d.attack==='blue') radio(m,'转到 '+d.target.code+' 点');
  }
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
    const survivors=teamActors.filter(a=>a.alive);
    const clutch=d.clutch[team];
    d.award=clutch && survivors.some(a=>a.id===clutch.id) ? 'CLUTCH · 1 VS '+clutch.count
      : survivors.length===teamActors.length && teamActors.length>1?'FLAWLESS · 全员存活':'';
    d.contribution=(star.stats.kills-(star.roundKills??0))+' 击杀 · '+delta(star)+' 分';
    const me=m.actors[0];
    m.history.push({team,reason,mvp:d.mvp,award:d.award,ace:me.stats.kills-me.roundKills===teamActors.length,clutch:clutch?.id===0&&me.alive});
    for (const a of m.actors) {
      a.losses=a.team===team?0:(a.losses||0)+1;
      a.cash=Math.min(16000,(a.cash??800)+(a.losses?Math.min(3400,900+500*a.losses):3250));
      if (!a.alive) {
        if(!d.classic&&a.owned)a.cash=Math.min(16000,a.cash+Math.round((market.find(([key])=>key===a.owned)?.[1]||0)*.25));
        a.owned='';
      }
    }
    star.stats.mvps=(star.stats.mvps??0)+1;
  }
  if (!defenders.length) return win(d.attack,'防守方全灭');
  if (!attackers.length && !d.planted) return win(d.defense,'进攻方全灭');
  d.remaining=Math.max(0,d.remaining-dt);
  if (d.remaining<1e-8) return d.planted ? win(d.attack,'爆破成功') : win(d.defense,'进攻超时');
  const carrier=m.actors[d.carrier];
  if (carrier && !carrier.alive) {
    d.dropped=position(carrier);
    if(d.attack==='blue') radio(m,'任务包掉落');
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
  if (d.action?.id!==actor.id || d.action.code!==site.code) {
    d.action={id:actor.id,code:site.code,elapsed:0,total:d.planted?5:3};
    if (actor.id && actor.team==='blue') radio(m,d.planted?'我来拆除，掩护我':'我来安装，掩护我');
  }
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
  radio(m,site.code+' 点已安装');
}

export function spectator(m) {
  if (m.actors[0].alive) return null;
  const mates=m.actors.filter(a=>a.team==='blue' && a.alive);
  const n=mates.length;
  return n ? mates[((m.demolition.watch%n)+n)%n] : null;
}

const lines={
  contact:['发现敌人。','目视接触。','看见对方了。'],
  help:['我需要支援。','我受伤了，请求支援。','状态不佳，谁能过来？'],
  down:['阵亡。','已倒下。','退出本回合。'],
  clutch:['只剩你了，稳住。','最后一人，注意时间。','就靠你了。'],
  done:['已经到位。','抵达指定位置。','我到位置了。']
};
export function squadLine(m,kind,a){
  const d=m.demolition;
  if(!d||d.winner||!a||a.team!=='blue')return;
  const urgent=kind==='clutch'||kind==='done';
  if(!urgent&&d.message?.until>m.time)return;
  const text=lines[kind][(a.id+d.round+(d.lineIndex||0))%lines[kind].length];
  d.lineIndex=(d.lineIndex||0)+1;
  radio(m,(kind==='clutch'?'指挥部':a.name)+' · '+text);
}

export function radio(m,text) {
  m.demolition.message={text,until:m.time+2.6};
}

export const market=[
  ['smg',800],['shotgun',1200],['doublebarrel',1450],['carbine',2300],
  ['m4a1',2900],['dmr',3300],['lmg',3900],['l96',4700],['gatling',5600],['rpg',6500],
];

export function buy(m,buyer,index,gift=false) {
  if (!m.demolition || m.demolition.winner || !buyer.alive || !m.countdown || !market[index]) return false;
  const recipient=typeof gift==='number'&&gift>0 ? m.actors.find(a=>a.id===gift&&a!==buyer&&a.team===buyer.team&&a.alive) : gift ? m.actors.find(a=>a!==buyer && a.team===buyer.team && a.alive && !a.owned) : buyer;
  const [id,price]=market[index];
  if (!recipient || buyer.cash<price || recipient.owned===id) return false;
  buyer.cash-=price;
  recipient.weapon=recipient.owned=id;
  recipient.request=null;
  if(recipient.id){
    recipient.rounds=weapons[id].capacity;
    recipient.reserve=weapons[id].reserve;
  }
  return true;
}

export function equipRound(m,a) {
  if (!m.demolition) return;
  a.cash??=800;
  a.weapon=a.owned || 'pistol';
  a.request=null;
  if(!a.id||a.owned)return;
  if(m.demolition.round===1||a.cash<market[0][1]){
    if(a.team==='blue'&&(a.cash<market[0][1]||a.id===1))a.request='smg';
    return;
  }
  const index=market.findLastIndex(([,price])=>price<=a.cash && price<=2900+(a.id%4)*600);
  if (index>=0) buy(m,a,index);
}
