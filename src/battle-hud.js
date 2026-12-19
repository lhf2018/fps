import {keyLabel,keybindDefaults} from './keybinds.js';
import {eventDirector} from './match-events.js';
import {operationText,chapterTarget,stages} from './operations.js';
import {operations} from './battle-rules.js';
import {card,gearName,portrait,prefs,icon,cue,rememberGear,lockerData} from './field-ui.js';
import {sites, spectator, objective as nearby, orders} from './demolition.js';
import {sectors,radius,rotationSeconds} from './hardpoint.js';
import { dockBounds } from './dock-scene.js';
import {callSign} from './call-signs.js';
import {ratingChange,rankName} from './career-review.js';
import { weapons, shotSound, primaryWeapons } from './weapons.js';
import { saveLastReplay, readLastReplay } from './battle-archive.js';
import { validReplay } from './battle-replay.js';
import { saveBattleRecord,career } from './local-records.js';
import {createKillFeedback} from './kill-feedback.js';

const clock = (t) => Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
const throwableNames = { frag: '高爆手雷', smoke: '烟雾弹', flash: '闪光弹' };
const weaponName = id => weapons[id]?.label ?? throwableNames[id] ?? id ?? '未知武器';
export function createBattleHud(obstacles, playSound, clearInput, feedback = null, binds=keybindDefaults,speak=()=>{}) {
  const range = document.querySelector('#range');
  const hud = document.createElement('section');
  hud.id = 'battle-hud';
  hud.hidden = true;
  hud.innerHTML =
    '<div class="battle-score"><span class="team blue"><small>蓝队</small><b>0</b></span><span class="match-clock"><small>团队竞技</small><time>8:00</time></span><span class="team red"><strong>0</strong><small>红队</small></span></div><div class="battle-compass" aria-hidden="true"><div class="compass-strip"></div><span class="compass-mark"></span></div><div class="battle-status"><span>击杀 <b></b></span><span>死亡 <b></b></span><span>助攻 <b></b></span><em></em></div><div class="battle-feed"></div><div class="battle-callout" hidden></div><div class="battle-countdown" hidden></div><section class="battle-board" hidden><h2>团队计分板</h2><div class="board-columns"></div></section><div class="battle-pickup" hidden></div>';
  const director=eventDirector(hud);
  const strip=document.createElement('aside');strip.className='operation-strip';strip.hidden=true;hud.append(strip);
  hud.querySelectorAll('.battle-score .team small').forEach((el,i)=>el.innerHTML=icon(9+i));
  const briefing=document.createElement('div');
  briefing.className='demolition-info';
  briefing.hidden=true;
  briefing.innerHTML='<div class="round-line"></div><span></span><progress max="1" hidden></progress>';
  hud.append(briefing);
  const [status,hint,taskProgress]=briefing.children;
  // Key labels can come from saved bindings.
  const keyText=document.createElement('span');
  function keycap(code) {
    keyText.textContent=keyLabel(code);
    return '<kbd>'+keyText.innerHTML+'</kbd>';
  }
  let lineMarkup;
  function roundLine(markup) {
    if (lineMarkup === markup) return;
    lineMarkup = markup;
    status.innerHTML = markup;
  }
  const roster=document.createElement('div');
  roster.className='round-roster';
  const ring=document.createElement('div');
  ring.className='round-ring';
  hud.append(roster,ring);
  roster.hidden=ring.hidden=true;
  let lastBeep, lastMessage, rosterKey;
  function updateRoster(m,d) {
    const key=[d.round,d.carrier,...m.actors.map(a=>+a.alive)].join('/');
    if (rosterKey===key) return;
    rosterKey=key;
    roster.replaceChildren();
    for(const team of ['blue','red']) {
      const row=document.createElement('div');
      row.className=team;
      for(const a of m.actors.filter(a=>a.team===team)){
        const badge=document.createElement('i');
        badge.title=a.name;badge.style.backgroundImage='url('+portrait(a.id,team)+')';
        badge.classList.toggle('dead',!a.alive);
        badge.classList.toggle('self',!a.id);
        badge.classList.toggle('carrying',team==='blue' && a.id===d.carrier);
        row.append(badge);
      }
      roster.append(row);
    }
  }
  function updateRound(m) {
    const d=m.demolition;
    briefing.hidden=!d;
    hud.classList.toggle('rounds',!!d);
    roster.hidden=!!d?.winner;
    range.classList.toggle('in-field-menu',!!(d?.shop||d?.menu));
    ring.hidden=d?.action?.id!==0;
    if (!d) return;
    updateRoster(m,d);
    const me=m.actors[0], watch=spectator(m);
    const living=team=>m.actors.filter(a=>a.team===team && a.alive).length;
    const side=d.attack==='blue'?'进攻':'防守';
    const left=Math.ceil(d.remaining);
    const action=d.action?.id===0?d.action:null;
    const task=d.planted?'拆除':'安装';
    const carrier=m.actors[d.carrier];
    const blue=living('blue'),red=living('red');
    const matchPoint=Math.max(m.scores.blue,m.scores.red)===m.goal-1;
    const prep=m.countdown>0;
    const active=me.alive && !d.winner;
    const point=nearby(m,me);
    const distance=site=>Math.round(Math.hypot(me.x-site.x,me.z-site.z))+'m';
    const siteLabel=site=>`<i class="site${site.code==='B'?' site-b':''}">${site.code}</i>`;
    const siteBadge=site=>siteLabel(site)+distance(site);
    const orderState={'执行中':'…','已到位':'✓','无法执行':'×'};
    const numbers=`<b class="allies">${blue}</b> / <b class="foes">${red}</b>`;
    const team=`${icon(side==='进攻'?3:9)}${side}`;
    let line='', subtitle='';
    briefing.dataset.state=d.winner?(d.winner==='blue'?'win':'loss'):d.planted?'alert':'';
    taskProgress.hidden=!active || !(action || prep || d.planted);
    if(action) {
      taskProgress.value=action.elapsed/action.total;
      ring.style.setProperty('--done',360*taskProgress.value+'deg');
    } else if(prep) taskProgress.value=m.countdown/(d.classic?18:12);
    else if(d.planted) taskProgress.value=d.remaining/40;
    if (d.winner) {
      const timeline=m.history.map(r=>`<i class="outcome ${r.team}" title="${r.reason}">${r.team==='blue'?'✓':'×'}</i>`).join('');
      line=`<b>${d.winner==='blue'?'回合胜利':'回合失败'}</b>${d.reason}<small>${Math.ceil(d.pause)}s</small>`;
      subtitle=(d.award?d.award+'\n':'')+'MVP　'+d.mvp+'　·　'+d.contribution;
      line+='<div class="outcomes">'+timeline+'</div>';
    } else if (!me.alive) {
      line='<kbd>左键</kbd> ◀　▶ <kbd>右键</kbd> <kbd>空格</kbd>加速';
      subtitle=watch?'观战 '+watch.name+' · '+Math.ceil(watch.hp)+' HP':'等待回合结束';
    } else {
      line=(matchPoint?'<b>赛点</b>':'')+team;
      if (prep) {
        if (d.round===m.goal) line+=' · 换边';
        line+=`<b class="funds">$${me.cash}</b><kbd>B</kbd>采购`;
      } else {
        line+=numbers;
        if (point) {
          line+=siteLabel(point)+keycap(binds.interact)+
            (action?task+' '+(action.total-action.elapsed).toFixed(1)+'s':'按住'+task);
        } else if (d.planted) {
          line+=(side==='进攻'?'守住':'拆除')+siteBadge(d.planted);
        } else if (side==='进攻' && d.dropped) {
          line+=icon(13)+'拾取 '+distance(d.dropped);
        } else {
          if (side==='进攻') line+=icon(13)+(carrier===me?'携包':carrier?.name??'');
          line+=sites.map(siteBadge).join('');
        }
      }
      if (!action) line+='<kbd>Z</kbd>'+(d.order?orders[d.order]+(orderState[d.command]??''):'指挥');
    }
    if (!d.winner && d.message?.until>m.time && !d.menu && !action) {
      if(prefs.subtitles && !d.message.text.startsWith('已装备 ') && d.message.text!==d.planted?.code+' 点已安装')
        subtitle+=(subtitle?'\n':'')+'◈  '+d.message.text;
      if (lastMessage!==d.message) { lastMessage=d.message; speak(d.message.text); }
    }
    roundLine(line);
    if (hint.textContent!==subtitle) hint.textContent=subtitle;
    const beat=Math.ceil(d.remaining*(left<=5?4:left<=10?2:1));
    if (d.planted && !d.winner && lastBeep!==beat) playSound('ui-tab',left<=10?.72:.34,0,left<=5?1.6:1);
    lastBeep=beat;
  }
  let objectiveMarkup;
  function updateOperation(m, player) {
    let markup='', description=operationText(m,keyLabel(binds.interact));
    if (m.zones) {
      markup=m.zones.map(z=>{
        const side=z.contested?'contested':z.owner||'neutral';
        const mark=z.contested?'⚔':z.owner==='blue'?'✓':z.owner==='red'?'×':'·';
        return `<b class="zone ${side}">${z.code} ${mark}</b>`;
      }).join('');
    } else if (m.chapter) {
      const c=m.chapter, stage=stages[c.index], site=chapterTarget(m);
      if (!stage) markup='✓ 货单已送达';
      else {
        const distance=Math.round(Math.hypot(site.x-player.x,site.z-player.z));
        const task=c.contested?'争夺中':(c.index===1?keycap(binds.interact)+'按住 ':'')+stage.name;
        markup=`${c.index+1}/${stages.length}　${site.name} ${distance}m　${c.lost?'货单丢失 · ':''}${task}
          <progress max="${stage.seconds}" value="${c.seconds.toFixed(1)}"></progress>`;
      }
    } else if (m.wave) {
      const {number,rest}=m.wave;
      const left=m.actors.filter(a=>a.team==='red'&&a.alive).length;
      markup=`${icon(5)} ${number}/${m.goal}　${rest?'整备 '+Math.ceil(rest)+'s':icon(4)+' × '+left}`;
    } else if (m.type==='tdm' && m.time>0 && player.stats.kills<5) {
      const kills=player.stats.kills;
      markup=`${icon(4)} ${kills}/5 <progress max="5" value="${kills}"></progress>`;
      description='个人挑战 '+kills+' / 5';
    }
    if (markup===objectiveMarkup) return;
    objectiveMarkup=markup;
    strip.hidden=!markup;
    strip.setAttribute('aria-label',description);
    strip.innerHTML=markup;
  }
  let boardSignature;
  const tables = {};
  for (const team of ['blue','red']) {
    const table = document.createElement('table');
    table.dataset.team = team;
    table.setAttribute('aria-label', team === 'blue' ? '蓝队' : '红队');
    table.innerHTML = '<thead><tr><th>名称</th><th>得分</th><th>击杀</th><th>死亡</th><th>助攻</th><th>K/D</th><th>命中率</th><th>状态</th></tr></thead>';
    tables[team] = table.createTBody();
    hud.querySelector('.board-columns').append(table);
  }
  const objective = document.createElement('aside');
  objective.className = 'battle-objective';
  objective.hidden = true;
  objective.innerHTML = '<b></b><div><strong></strong><small></small></div><time></time><i></i>';
  hud.append(objective);
  const [sectorCode, sectorName, sectorStatus, sectorTimer, sectorProgress] =
    objective.querySelectorAll('b,strong,small,time,i');
  const controlLabels = {neutral:'等待占领',blue:'我方控制',red:'敌方控制',contested:'双方争夺中'};
  function updateObjective(match, player) {
    const point = match.hardpoint;
    objective.hidden = !point;
    if (!point) return;
    const sector = sectors[point.index];
    const left = Math.max(0,point.rotatesAt-match.time);
    const distance = Math.hypot(player.x-sector.x,player.z-sector.z);
    objective.dataset.control = point.control;
    sectorCode.textContent = sector.code;
    sectorName.textContent = sector.name+(left<=10?' → '+sectors[(point.index+1)%sectors.length].name:'');
    sectorStatus.textContent = controlLabels[point.control]+' · '+(distance<=radius?'据点内':Math.round(distance)+' 米');
    sectorTimer.textContent = Math.ceil(left)+' 秒';
    sectorTimer.title = '距下次热点轮换';
    sectorProgress.style.transform = 'scaleX('+left/rotationSeconds+')';
  }
  const help = document.createElement('aside');
  help.className = 'battle-keys';
  help.innerHTML = '<p><kbd>H</kbd> 操作提示</p><dl hidden></dl>';
  function renderHelp(){
    const keys=(...ids)=>ids.map(id=>keyLabel(binds[id])).join(' / ');
    const lines=[
      [keys('forward','left','back','right'),'移动'],[keys('walk','sprint'),'慢走 / 冲刺'],
      [keys('crouch','jump'),'蹲下 / 跳跃'],['鼠标左键 / 右键','射击 / 瞄准'],
      [keys('primary','secondary','melee'),'切换装备'],[keys('reload','drop'),'换弹 / 拾取'],
      [keys('interact'),'互动'],['Tab','按住查看计分板'],['F / 空格','跳过阵亡回放'],
      ['Esc','暂停 / 退出确认']
    ];
    if(hud.classList.contains('rounds'))lines.push(['B / Z','采购 / 指挥']);
    help.lastElementChild.replaceChildren();
    for(const [key,action] of lines){
      const dt=document.createElement('dt'),dd=document.createElement('dd');
      dt.textContent=key;dd.textContent=action;help.lastElementChild.append(dt,dd);
    }
  }
  hud.append(help);
  range.append(hud);
  const radar = document.createElement('figure');
  radar.className = 'battle-radar';
  radar.innerHTML = '<canvas width="200" height="200" aria-label="战术雷达"></canvas><i class="battle-radar-sweep" aria-hidden="true"></i>';
  const squad = document.createElement('div');
  squad.className = 'battle-squad';
  hud.append(radar, squad);
  // Shared with the mission/training modes so the kill language is identical.
  feedback ??= createKillFeedback(hud);
  const map = radar.querySelector('canvas').getContext('2d');
  const compass = hud.querySelector('.battle-compass');
  const compassStrip = compass.querySelector('.compass-strip');
  for (let cycle = 0; cycle < 2; cycle++) {
    for (let degree = 0; degree < 360; degree += 10) {
      const item = document.createElement('span');
      const cardinal = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[degree];
      item.textContent = cardinal ?? (degree % 30 === 0 ? String(degree) : '·');
      if (cardinal) item.className = 'cardinal';
      if (degree % 30 === 0) item.classList.add('major');
      compassStrip.append(item);
    }
  }
  const feed = hud.querySelector('.battle-feed');
  let previousFeed = [];
  let calloutTimer = 0;
  const callout = hud.querySelector('.battle-callout');
  function showCallout(text) {
    callout.textContent = text;
    callout.hidden = false;
    callout.classList.remove('show');
    void callout.offsetWidth;
    callout.classList.add('show');
    clearTimeout(calloutTimer);
    calloutTimer = setTimeout(() => { callout.hidden = true; }, 2400);
  }
  function updateRadar(b) {
    radar.hidden=b.match.challenge==='blind';
    if(radar.hidden)return;
    const p = (b.match.demolition && spectator(b.match)) || b.player, t = b.match.time;
    const recon = b.match.reconUntil[p.team] > t;

    radar.classList.toggle('scanning', recon);
    const area=p.z<-21?'后场装卸区':p.x<-8?'西侧货道':p.x>8?'东侧堆场':p.z>0?'南侧入口':'中央通道';
    const d=b.match.demolition;
    const source=recon?'侦察 '+Math.ceil(b.match.reconUntil[p.team]-t)+'s'
      :d?.contacts.blue&&t-d.contacts.blue.time<3?'队友目视'
      :!d?.classic&&b.match.actors.some(a=>a.alive&&a.team!==p.team&&t-a.lastShot<1.2)?'声源':'';
    const caption=area+(source?' · '+source:'');
    if(radar.dataset.zone!==caption)radar.dataset.zone=caption;
    map.clearRect(0, 0, 200, 200);
    map.save();
    map.translate(100, 114);
    map.rotate(p.yaw);
    map.scale(4, 4);
    map.translate(-p.x, -p.z);
    map.fillStyle = '#7e9498';
    for (const {min, max} of obstacles) if (min.y < 1.8) map.fillRect(min.x, min.z, max.x-min.x, max.z-min.z);
    if (b.match.demolition) {
      const d=b.match.demolition;
      const seen=d.contacts.blue;
      const extra=[];
      if (seen && t-seen.time<3) extra.push({...seen,code:'?'});
      if (d.ping?.until>t) extra.push({...d.ping,code:'◎'});
      for (const s of [...sites,...extra,...(d.attack==='blue' && d.dropped?[d.dropped]:[])]) {
        map.save();
        const dx=s.x-p.x,dz=s.z-p.z;
        const factor=Math.min(1,19/Math.max(.1,Math.hypot(dx,dz)));
        map.translate(p.x+factor*dx,p.z+factor*dz);
        map.rotate(-p.yaw);
        map.fillStyle=s.code==='?'?'#ff7660':s.code==='B'?'#56e3df':'#ffae48';
        map.font='bold 4px Arial';
        if(s.code==='?')map.globalAlpha=Math.max(0,1-(t-s.time)/3);
        if(s.until){map.strokeStyle='#ffc252';map.lineWidth=.35;map.beginPath();map.arc(0,0,1+(t%1)*3,0,2*Math.PI);map.stroke()}
        map.fillText(s.code||'◆',-1.5,1.5);
        if(sites.includes(s)) {
          map.font='bold 2.7px Arial';
          map.fillText(Math.round(Math.hypot(dx,dz))+'m',-2.5,4.3);
        }
        map.restore();
      }
    }
    for(const zone of b.match.zones||(b.match.chapter&&chapterTarget(b.match)?[chapterTarget(b.match)]:[])){
      const dx=zone.x-p.x,dz=zone.z-p.z,scale=Math.min(1,17/Math.max(1,Math.hypot(dx,dz)));
      map.save();map.translate(p.x+dx*scale,p.z+dz*scale);map.rotate(-p.yaw);
      map.strokeStyle=map.fillStyle=zone.owner==='blue'?'#98ddff':zone.owner==='red'?'#ff917a':'#ffdc70';
      map.lineWidth=.4;map.beginPath();map.arc(0,0,radius,0,Math.PI*2);map.stroke();
      map.font='bold 4px Arial';map.fillText(zone.code,-1.4,1.4);map.restore();
    }
    if (b.match.hardpoint) {
      const point=b.match.hardpoint;
      const sector=sectors[point.index];
      if(point.rotatesAt-t<10){
        const next=sectors[(point.index+1)%sectors.length];
        const x=next.x-p.x,z=next.z-p.z,k=Math.min(1,18/Math.max(1,Math.hypot(x,z)));
        map.save();map.translate(p.x+x*k,p.z+z*k);map.rotate(-p.yaw);
        map.setLineDash([1,1]);map.strokeStyle=map.fillStyle='#b0eaff';map.lineWidth=.4;
        map.beginPath();map.arc(0,0,3,0,Math.PI*2);map.stroke();map.font='3px Arial';map.fillText(next.code,-1,1);map.restore();
      }
      map.strokeStyle = '#ffd881';
      const dx = sector.x-p.x, dz = sector.z-p.z;
      const rx = 4*(dx*Math.cos(p.yaw)-dz*Math.sin(p.yaw));
      const ry = 4*(dx*Math.sin(p.yaw)+dz*Math.cos(p.yaw));
      if (Math.abs(rx)>90 || ry < -104 || ry>76) {
        const scale = Math.min(90/Math.abs(rx), (ry<0?104:76)/Math.abs(ry));
        map.save();
        map.setTransform(1,0,0,1,100+rx*scale,114+ry*scale);
        map.rotate(Math.atan2(ry,rx));
        map.fillStyle = '#ffd881';
        map.beginPath(); map.moveTo(6,0); map.lineTo(-4,4); map.lineTo(-4,-4); map.fill();
        map.restore();
      }
      map.lineWidth = .45;
      map.beginPath(); map.arc(sector.x,sector.z,radius,0,Math.PI*2); map.stroke();
    }
    for (const a of b.match.actors) {
      if (!a.alive || a === p) continue;
      const friendly = a.team === p.team, ping = !friendly && !recon;
      if (ping && (b.match.demolition?.classic || t - a.lastShot >= 1.2)) continue;
      map.fillStyle = friendly ? '#a6ecff' : '#ff8f78';
      map.globalAlpha = ping ? 1 - (t - a.lastShot) / 1.2 : 1;
      map.beginPath();
      if (friendly && b.match.demolition) {
        map.moveTo(a.x-1.8*Math.sin(a.yaw),a.z-1.8*Math.cos(a.yaw));
        map.lineTo(a.x+.64*Math.cos(a.yaw),a.z-.64*Math.sin(a.yaw));
        map.lineTo(a.x-.64*Math.cos(a.yaw),a.z+.64*Math.sin(a.yaw));
        map.fill();
        map.beginPath();
      }
      map.arc(ping ? a.shotX : a.x, ping ? a.shotZ : a.z, friendly ? .76 : 1, 0, Math.PI*2);
      map.fill();
      if(friendly){
        map.save();map.translate(a.x,a.z);map.rotate(-p.yaw);map.fillStyle='#fff';map.font='bold 2.7px Arial';map.fillText(String(a.id),1,-.5);
        if(a.id===b.match.demolition?.carrier){map.strokeStyle='#ffc456';map.lineWidth=.45;map.beginPath();map.arc(0,0,1.45,0,Math.PI*2);map.stroke()}
        map.restore();
      }
    }
    map.restore();
    map.fillStyle = '#fff8d8';
    map.beginPath(); map.moveTo(100,106); map.lineTo(105,120); map.lineTo(100,117); map.lineTo(95,120); map.fill();
  }
  let cachedCompassWidth = 360;
  const compassResize = new ResizeObserver(entries => {
    const width = entries[0]?.contentRect.width;
    if (width > 0) cachedCompassWidth = width;
  });
  compassResize.observe(compass);
  let squadSignature = '';
  const squadRows = new Map();
  function updateSquad(b) {
    const mates = b.match.actors.filter(a => a.id !== 0 && a.team === b.player.team);
    const signature = mates.map(a => a.id + ':' + Math.ceil(a.hp) + ':' + Math.ceil(a.armor) + ':' + Number(a.alive)).join('|');
    if (signature === squadSignature) return;
    squadSignature = signature;
    const ids = new Set(mates.map(mate => mate.id));
    for (const [id, entry] of squadRows) if (!ids.has(id)) {
      entry.row.remove();
      squadRows.delete(id);
    }
    for (const mate of mates) {
      let entry = squadRows.get(mate.id);
      if (!entry) {
        const row = document.createElement('div');
        row.className = 'squad-row';
        const name = document.createElement('span');
        const hp = document.createElement('i');
        const fill = document.createElement('b');
        hp.append(fill);
        const armor = document.createElement('em');
        row.append(name, hp, armor);
        squad.append(row);
        entry = {row, name, fill, armor};
        squadRows.set(mate.id, entry);
      }
      entry.row.classList.toggle('down', !mate.alive);
      if (entry.name.textContent !== mate.id+'  '+mate.name) entry.name.textContent = mate.id+'  '+mate.name;
      const hpWidth = Math.max(0, Math.min(100, mate.hp)) + '%';
      const armorWidth = Math.max(0, Math.min(100, mate.armor / 50 * 100)) + '%';
      if (entry.fill.style.width !== hpWidth) entry.fill.style.width = hpWidth;
      if (entry.armor.style.width !== armorWidth) entry.armor.style.width = armorWidth;
    }
  }
  function updateFeed(b) {
    const entries = b.feed.filter(e => b.match.time - e.time < 6);
    if (entries.length === previousFeed.length && entries.every((e,i) => e === previousFeed[i])) return;
    previousFeed = entries;
    feed.replaceChildren();
    for (const e of entries) {
      const row = document.createElement('div');
      row.classList.toggle('personal', e.actor === 0 || e.target === 0);
      const name = id => {
        const el = document.createElement('b'), actor = b.match.actors[id];
        el.className = actor.team;
        el.textContent = actor.name;
        return el;
      };
      const weapon = document.createElement('small');
      const grenade = Boolean(e.value?.grenade);
      weapon.textContent = (grenade ? throwableNames.frag : weaponName(e.value?.weapon ?? e.weapon))
        + (e.value?.head ? ' · 爆头' : '');
      row.classList.toggle('grenade', grenade);
      row.append(name(e.actor), weapon, name(e.target));
      feed.append(row);
    }
  }
  const health=document.createElement('div');
  health.className='battle-health';
  health.innerHTML='<label>我的生命 <b>100</b><meter min="0" max="100" value="100" aria-label="我的生命"></meter></label><label class="armor">我的护甲 <b>50</b><meter min="0" max="50" value="50" aria-label="我的护甲"></meter></label>';
  hud.append(health);
  const healthMeter=health.querySelector('meter');
  const armorMeter=health.querySelector('.armor meter');
  let lastSubject;
  function setVital(meter,value,actor){
    const from=meter.value;
    if(value===from&&actor===lastSubject)return;
    const parent=meter.parentElement;
    let trail=parent.querySelector('.loss-trail');
    if(trail)trail.remove();
    if(value<from&&actor===lastSubject){
      trail=document.createElement('i');
      trail.className='loss-trail';
      parent.append(trail);
      const right=100*(1-from/meter.max),left=100*value/meter.max;
      const animation=trail.animate([
        {clipPath:'inset(0 '+right+'% 0 '+left+'%)'},
        {clipPath:'inset(0 '+(100-left)+'% 0 '+left+'%)'}
      ],{duration:560,delay:150,fill:'both'});
      animation.onfinish=()=>trail.remove();
    }
    meter.value=value;
  }
  const viewer = document.createElement('section');
  viewer.className = 'battle-viewer';
  viewer.hidden = true;
  viewer.innerHTML =
    '<header></header><span class="skip-killcam" hidden>按 <kbd>F</kbd> / <kbd>空格</kbd> 跳过回放</span><canvas width="330" height="240"></canvas><footer><button>暂停</button><button>1×</button><button>退出</button></footer>';
  const timeline = document.createElement('div');
  timeline.className = 'killcam-timeline';
  timeline.innerHTML = '<b></b><span></span><i></i>';
  viewer.append(timeline);
  const progress = timeline.querySelector('i');
  const phaseLabel = timeline.querySelector('span');
  let eventIndex = 0, victimId = 0, finalClip = null;
  range.append(viewer);
  const picker = document.createElement('fieldset');
  picker.className = 'respawn-loadout';
  picker.hidden = true;
  const legend = document.createElement('legend');
  legend.textContent = '下次出场武器 · 点击选择';
  picker.append(legend);
  const loadoutTabs=document.createElement('nav');
  loadoutTabs.className='respawn-tabs';
  loadoutTabs.innerHTML=['全部','已收藏','最近装备'].map((label,i)=>'<button type="button" data-tab="'+i+'">'+label+'</button>').join('')+'<span></span>';
  picker.append(loadoutTabs);
  function filterPicker(index){
    const data=lockerData(),ids=[primaryWeapons,data.favorites,data.recent][index];
    let visible=0;
    for(const b of picker.querySelectorAll('.gear')){
      b.hidden=!ids.includes(b.value);
      if(!b.hidden)visible++;
    }
    for(const tab of loadoutTabs.querySelectorAll('button'))tab.setAttribute('aria-pressed',String(Number(tab.dataset.tab)===index));
    loadoutTabs.querySelector('span').textContent=visible?'':'暂无匹配的主武器';
  }
  loadoutTabs.onclick=e=>{
    if(e.target.tagName!=='BUTTON')return;
    selectWeapon(respawnWeapon);
    filterPicker(Number(e.target.dataset.tab));
    if(clip&&!paused){paused=true;buttons[0].textContent='继续'}
  };
  const weaponIds = primaryWeapons;
  const preview=document.createElement('div');
  preview.className='respawn-preview';preview.hidden=true;
  preview.innerHTML='<img alt=""><strong></strong><button type="button">沿用上次</button><button type="button" class="amber-btn" data-equip>确认装备</button>';
  picker.append(preview);
  let pendingWeapon,resumeOnConfirm=false;
  function dismissPreview(){
    preview.hidden=true;
    if(resumeOnConfirm&&clip){paused=false;buttons[0].textContent='暂停'}
    resumeOnConfirm=false;
    pendingWeapon=null;
  }
  let respawnWeapon = null;
  function selectWeapon(id) {
    dismissPreview();
    respawnWeapon = id;legend.textContent='下次出场 · '+(id?gearName(id):'保持当前配置')+'　/　点击查看';
    for (const button of picker.querySelectorAll('.gear')) {
      button.setAttribute('aria-pressed', String(button.value === id));
    }
  }
  picker.insertAdjacentHTML('beforeend',weaponIds.map((id,i)=>card(id,'',(i+1)%10)).join(''));
  picker.addEventListener('click',e=>{
    const b=e.target.closest('.gear');
    if(b){
      if(clip&&!paused){paused=resumeOnConfirm=true;buttons[0].textContent='继续'}
      pendingWeapon=b.value;
      preview.hidden=false;
      preview.querySelector('img').src=b.querySelector('img').src;
      preview.querySelector('strong').textContent=gearName(b.value)+' · 下次出场生效';
      for(const btn of picker.querySelectorAll('.gear'))btn.setAttribute('aria-pressed',btn===b);
    }else if(e.target.closest('.respawn-preview button')){
      const confirm=e.target.hasAttribute('data-equip');
      if(confirm)rememberGear(pendingWeapon);
      selectWeapon(confirm?pendingWeapon:respawnWeapon);cue(confirm?'confirm':'cancel');
    }
  });
  const retryButton = document.querySelector('#mission-replay');
  const loadoutSlot = document.querySelector('.settle-loadout-slot');
  function attachPicker() {
    if (loadoutSlot) loadoutSlot.append(picker);
    else retryButton.before(picker);
  }
  attachPicker();
  function clearLoadout() {
    picker.hidden = true;
    dismissPreview();
    respawnWeapon = null;
  }
  const deathFx=document.createElement('div');
  deathFx.className='battle-death-fx';
  deathFx.hidden=true;
  deathFx.innerHTML='<div class="death-inner">'
    +'<strong class="death-word">阵亡</strong>'
    +'<span class="death-rule"></span>'
    +'<span class="death-sub">正在切换观察视角</span>'
    +'</div>';
  const deathSub=deathFx.querySelector('.death-sub');
  range.append(deathFx);
  deathFx.addEventListener('animationend',event=>{
    // Child animations bubble; only the frame's own fade ends the overlay.
    if(event.target===deathFx)deathFx.hidden=true;
  });
  const report = document.createElement('section');
  report.className = 'battle-report';
  report.hidden = true;
  const reportSlot = document.querySelector('.settle-report-slot');
  if (reportSlot) reportSlot.append(report);
  else document.querySelector('#next-round').before(report);
  report.innerHTML = '<div class="report-mvp"></div><p></p><div class="report-metrics"></div><button>观看最近回放</button><button class="final-kill" hidden>回看制胜击杀</button><button class="best-play" hidden>精彩时刻</button>';
  const buttons = viewer.querySelectorAll('footer button');
  let clip = null,
    raf = 0,
    cursor = 0,
    rate = 1,
    paused = false,
    last = 0,
    recent = null,
    nextUpdate = 0;
  let killerFrame = null,
    killerId = null,
    frameIndex = 0;
  viewer.querySelector('.skip-killcam').addEventListener('click', event => {
    event.preventDefault();
    close();
  });
  const seek=document.createElement('input');
  seek.type='range';seek.min=0;seek.step=.01;seek.setAttribute('aria-label','回放进度');
  viewer.querySelector('footer').prepend(seek);
  seek.oninput=()=>{
    if(!clip)return;
    delete viewer.dataset.hit;cursor=Number(seek.value);frameIndex=0;last=0;
    eventIndex=clip.events.findIndex(e=>e.time>=cursor+clip.frames[0].time);
    if(eventIndex<0)eventIndex=clip.events.length;
  };
  function close() {
    deathFx.hidden=true;
    if(pendingWeapon)selectWeapon(respawnWeapon);
    killerFrame = null;
    cancelAnimationFrame(raf);
    viewer.hidden = true;
    viewer.querySelector('.death-summary')?.remove();
    if (picker.parentNode === viewer) attachPicker();
    clip = null;
    range.classList.remove('watching-killcam');
  }
  function draw(now) {
    if (!clip) return;
    try {
      const remaining = clip.frames.at(-1).time - clip.frames[0].time - cursor;
      const slow = killerId !== null && remaining <= .55 && remaining > -.32;
      if (last && !paused) cursor += Math.min(160, now - last) * .001 * rate * (slow ? .5 : 1);
      last = now;
      const frames = clip.frames;
      seek.value=cursor;
      const time = frames[0].time + cursor;
      while (frameIndex + 1 < frames.length && frames[frameIndex + 1].time <= time) frameIndex++;
      const f = frames[frameIndex];

      if (cursor > frames.at(-1).time - frames[0].time + (killerId === null ? .16 : .75)) {
        close();
        return;
      }
      if (killerId !== null) {
        const end = frames.at(-1).time;
        progress.style.transform = 'scaleX(' + Math.min(1, cursor / Math.max(.01, end - frames[0].time + .75)) + ')';
        phaseLabel.textContent=(slow?'致命一击':'回放')+'　'+(slow?rate*.5:rate)+'×　'+cursor.toFixed(1)+' 秒';
        let hit = false;
        while (eventIndex < clip.events.length && clip.events[eventIndex].time <= time) {
          const e = clip.events[eventIndex++];
          if (e.time < frames[0].time) continue;
          if (e.actor !== killerId) {
            if (e.type === 'shot') {
              const a = e.actor * clip.stride, k = killerId * clip.stride;
              const dx = f.actors[a] - f.actors[k], dz = f.actors[a+2] - f.actors[k+2];
              const distance = Math.hypot(dx,dz), yaw = f.actors[k+3];
              if (distance < 35) playSound(shotSound(e.weapon,distance < 18 ? 'near' : 'far'), .3*(1-distance/35), .8*(dx*Math.cos(yaw)-dz*Math.sin(yaw))/Math.max(1,distance));
            }
            continue;
          }
          // 回放不再重放脚步声，只保留枪械与受击拟音。
          if (e.type === 'foley' && !e.value.name.startsWith('step-')) playSound(e.value.name, e.value.gain * .8);
          if (e.type === 'hit' && !hit) {
            hit = true;
            playSound(e.value === 'head' ? 'frontline-head' : 'battle-hit', .55);
            viewer.dataset.hit = String(time + .13);
          }
          if (e.type === 'shot') playSound(shotSound(e.weapon), .85, 0, 1, true);
          if (e.type === 'kill' && e.target === victimId) playSound('frontline-kill');
        }
        viewer.classList.toggle('contact', Number(viewer.dataset.hit) > time);
        viewer.classList.toggle('fatal', time >= end && time < end + .45);
        const next=frames[Math.min(frameIndex+1,frames.length-1)];
        const blend=next===f?0:Math.min(1,(time-f.time)/Math.max(.001,next.time-f.time));
        killerFrame = {events:clip.events,eventIndex,frame:f,next,blend,killer:killerId,victim:victimId,stride:clip.stride,aftermath:time-frames.at(-1).time};
        raf = requestAnimationFrame(draw);
        return;
      }
      const c = viewer.querySelector('canvas').getContext('2d');
      c.fillStyle = '#12232a';
      c.fillRect(0, 0, 330, 240);
      const width = dockBounds.right-dockBounds.left, depth = dockBounds.front-dockBounds.back;
      const scale = Math.min(330/width,240/depth);
      const x = v => (330-width*scale)/2+(v-dockBounds.left)*scale;
      const z = v => (240-depth*scale)/2+(v-dockBounds.back)*scale;
      c.fillStyle = '#384e54';
      for (const b of obstacles) if (b.min.y < 1.8)
        c.fillRect(
          x(b.min.x),
          z(b.min.z),
          (b.max.x-b.min.x)*scale,
          (b.max.z-b.min.z)*scale,
        );
      for (let i = 0; i < f.actors.length; i += clip.stride) {
        const [px, , pz, yaw, , alive, , shot] = f.actors.slice(i, i + 8);
        if (!alive) continue;
        const color = clip.teams[i / clip.stride] === 'blue' ? '#7acaff' : '#ff8574';
        c.fillStyle = color;
        c.beginPath();
        c.arc(x(px), z(pz), i === 0 ? 4.5 : 3, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = f.time - shot < 0.14 ? '#ffe79c' : color;
        const len = f.time - shot < 0.14 ? 25 : 6;
        c.beginPath();
        c.moveTo(x(px), z(pz));
        c.lineTo(x(px) - Math.sin(yaw) * len, z(pz) - Math.cos(yaw) * len);
        c.stroke();
      }

      raf = requestAnimationFrame(draw);
    } catch {
      close();
    }
  }
  function play(data, killcam, final = false) {
    close();
    if (!validReplay(data)) return;
    clip = data;
    seek.max=Math.max(.01,data.frames.at(-1).time-data.frames[0].time);
    const marks=data.events.filter(e=>e.type==='kill').map(e=>100*(e.time-data.frames[0].time)/seek.max);
    seek.style.background=marks.map(x=>'linear-gradient(90deg,transparent '+x+'%,#ffc252 '+x+'% '+(x+.6)+'%,transparent '+(x+.6)+'%)').join(',')||'';
    seek.title='击杀节点 '+marks.map(x=>(x*seek.max/100).toFixed(1)+' 秒').join(' / ');
    cursor = last = frameIndex = 0;
    rate = 1;
    paused = false;
    const death = killcam && data.events.findLast(e => e.type === 'death' && (final || e.actor === 0));
    killerId = death?.target ?? null;
    victimId = death?.actor ?? 0;
    delete viewer.dataset.hit;
    viewer.classList.remove('contact');
    if(killcam && killerId === null){close();return;}
    eventIndex = 0;
    viewer.classList.remove('fatal');
    if (killcam) {
      const kill = data.events.findLast(e => e.type === 'kill' && e.target === victimId);
      timeline.querySelector('b').textContent = (data.names?.[killerId] ?? callSign(killerId))
        + '　' + (data.frames.at(-1).kinds?.[killerId] && data.frames.at(-1).kinds[killerId] !== 'soldier' ? '无人机' : weapons[kill?.weapon]?.label ?? '') + '　' + ({head:'头部',body:'胸腹',leg:'腿部',arm:'手臂',shoulder:'肩部'}[kill?.value?.zone] ?? '')
        + (kill?.value ? '　' + kill.value.distance + ' m' : '');
    }
    viewer.classList.toggle('killcam',killcam);
    range.classList.toggle('watching-killcam',killcam);
    if (killcam&&!final){
      const summary=document.createElement('aside');summary.className='death-summary';
      const last=data.events.filter(e=>e.actor===0&&['kill','assist','hit','death'].includes(e.type)).slice(-5);
      const title=document.createElement('strong');title.textContent='阵亡报告　/　'+(data.names?.[killerId]??callSign(killerId));
      const avatar=new Image();avatar.src=portrait(killerId,data.teams[killerId]);summary.append(avatar,title);
      const stats=document.createElement('p');
      stats.textContent=last.map(e=>('−'+Math.max(0,data.frames.at(-1).time-e.time).toFixed(1)+'s '+({kill:'击杀',assist:'助攻',hit:'命中',death:'阵亡'})[e.type])).join('　');
      summary.append(stats);viewer.append(summary);
    }
    if (killcam) {
      clearInput();
      if (!picker.hidden) viewer.append(picker);
    }
    viewer.querySelector('.skip-killcam').hidden=!killcam;
    viewer.hidden = false;
    viewer.classList.toggle('full', !killcam);
    viewer.querySelector('header').textContent = killcam
      ? (final ? '制胜击杀 · 击杀者视角' : '阵亡回放 · 击杀者视角')
      : '最近一分钟 · 战术回放';
    viewer.querySelector('footer').hidden = false;
    buttons[0].textContent = '暂停';
    buttons[1].textContent = '1×';
    draw(performance.now());
  }
  buttons[0].onclick = () => {
    paused = !paused;
    buttons[0].textContent = paused ? '继续' : '暂停';
  };
  buttons[1].onclick = () => {
    rate = rate === 4 ? 1 : rate * 2;
    buttons[1].textContent = rate + '×';
  };
  buttons[2].onclick = close;
  report.querySelector('button').onclick = () => play(recent ?? readLastReplay(), false);
  const finalButton = report.querySelector('.final-kill');
  finalButton.onclick = () => play(finalClip, true, true);
  const labelElements = new Map();
  const label = (s, t) => {
    let el = labelElements.get(s);
    if (!el) { el = hud.querySelector(s); labelElements.set(s, el); }
    if (el.textContent !== t) el.textContent = t;
  };
  function board(show) {
    hud.querySelector('.battle-board').hidden = !show;
    if (show) help.lastElementChild.hidden = true;
    nextUpdate = 0;
  }
  return {
    suspendReplay(){paused=true;cancelAnimationFrame(raf);},
    resumeReplay(){if(clip){paused=false;last=0;raf=requestAnimationFrame(draw);}},
    board,
    toggleHelp() {
      if(help.lastElementChild.hidden)renderHelp();
      help.lastElementChild.hidden = !help.lastElementChild.hidden;
    },
    callout: showCallout,
    award(e, target) {
      if(e.type==='kill')director.kill(e);
      const assist = e.type === 'assist', v = e.value ?? {};
      // 连杀优先于手雷/爆头：链上每一次击杀都升级图标与配色，爆头和手雷
      // 作为副标题保留信息。The banner follows the actor's live chain, so
      // 五杀/六杀/... continue past 四杀 instead of resetting to 四杀.
      feedback.award({
        assist,
        head: !assist && Boolean(v.head),
        grenade: !assist && Boolean(v.grenade),
        chain: Math.max(1, v.chain ?? 1),
        points: assist ? 40 : v.points,
        targetName: target?.name ?? '',
      });
    },
    get viewRect(){return viewer.getBoundingClientRect();},
    get killerFrame() {
      return killerFrame;
    },
    get watchingKillcam(){return !!clip && killerId!==null;},
    showArchive:data=>play(data,false),
    startKillcam: data => play(data, true),
    get respawnWeapon() { return respawnWeapon; },
    openLoadout(id, selectDefault = true) {
      filterPicker(0);
      if (selectDefault) {
        selectWeapon(weaponIds.includes(id) ? id : weaponIds[0]);
      } else {
        respawnWeapon = null;
        for (const button of picker.querySelectorAll('.gear')) button.setAttribute('aria-pressed', 'false');
      }
      picker.hidden = false;
    },
    selectLoadoutKey(code) {
      if (picker.hidden) return false;
      const match = /^(?:Digit|Numpad)([0-9])$/.exec(code);
      if (!match) return false;
      const index = Number(match[1]) === 0 ? 9 : Number(match[1]) - 1;
      if (index >= weaponIds.length) return false;
      filterPicker(0);
      selectWeapon(weaponIds[index]);
      return true;
    },
    clearLoadout,
    showDeath(clip = null) {
      let line = '已失去行动能力 · 正在切换观察视角';
      if (clip?.events) {
        const death = clip.events.findLast(e => e.type === 'death' && e.actor === 0);
        const killerId = death?.target;
        const kill = clip.events.findLast(e => e.type === 'kill' && e.target === 0);
        const killer = killerId === null || killerId === undefined
          ? '' : clip.names?.[killerId] ?? callSign(killerId);
        const zone = {head:'头部',body:'胸腹',leg:'腿部',arm:'手臂',shoulder:'肩部'}[kill?.value?.zone];
        const weapon = kill?.weapon && weapons[kill.weapon]?.label;
        const parts = [killer ? '被 ' + killer + ' 击倒' : '已失去行动能力'];
        if (weapon) parts.push(weapon);
        if (zone) parts.push(zone);
        if (kill?.value?.distance) parts.push(kill.value.distance + ' m');
        line = parts.join(' · ');
      }
      deathSub.textContent = line;
      deathFx.hidden=false;
      // Restart the frame and every child animation when a second death arrives early.
      for(const animation of deathFx.getAnimations({subtree:true})) animation.currentTime=0;
    },
    hideDeath() {
      deathFx.hidden=true;
      for(const animation of deathFx.getAnimations({subtree:true})) animation.cancel();
    },
    close,
    get playing() {
      return !!clip;
    },
    reset(active) {
      director.reset();rosterKey=null;objectiveMarkup=null;strip.hidden=true;
      clearLoadout();
      close();
      board(false);
      help.lastElementChild.hidden = true;
      hud.hidden = !active;
      report.hidden = true;
      range.classList.remove('spectating','in-field-menu');range.classList.toggle('battle', active);
      objective.hidden = true;
      nextUpdate = 0;
      boardSignature = null;
      squadSignature = '';
      recent = null;
      finalClip = null;
      feedback.reset();
      previousFeed = [];
      feed.replaceChildren();
      const countdownEl = hud.querySelector('.battle-countdown');
      if (countdownEl) countdownEl.hidden = true;
      callout.hidden = true;
      clearTimeout(calloutTimer);
    },
    update(b) {
      const { time, scores, limit, goal } = b.match;
      const countdown = b.match.countdown ?? 0;
      const countdownEl = hud.querySelector('.battle-countdown');
      if (countdown > 0.02 && !b.match.demolition) {
        countdownEl.hidden = false;
        countdownEl.textContent = String(Math.ceil(countdown));
      } else if (!countdownEl.hidden) {
        countdownEl.hidden = true;
      }
      if (time < nextUpdate && !b.match.demolition?.winner && !countdown && !b.match.demolition?.action) return;
      updateRound(b.match);
      director.update(b.match);
      const m=b.match;
      updateOperation(m,b.player);
      if(!m.demolition)updateRoster(m,{round:0});
      nextUpdate = time + 0.1;
      const p = (b.match.demolition&&spectator(b.match))||b.player,
        s = p.stats;
      range.classList.toggle('spectating',!!p.id);
      health.firstChild.firstChild.nodeValue=p.id?p.name+' · 生命 ':'我的生命 ';
      health.lastChild.firstChild.nodeValue=p.id?'护甲 ':'我的护甲 ';
      health.dataset.weapon=p.id?gearName(p.weapon):'';
      label('.battle-score b', String(scores.blue));
      label('.battle-score strong', String(m.wave||m.chapter?m.goal:scores.red));
      updateObjective(b.match,p);
      const heading = ((-p.yaw * 180 / Math.PI) % 360 + 360) % 360;
      const compassWidth = cachedCompassWidth || 360;
      compassStrip.style.transform = 'translateX(' + (compassWidth / 2 - 50 - heading * 10).toFixed(1) + 'px)';
      const pickup = b.nearestPickup?.(p.x, p.z, true);
      const pickupEl = hud.querySelector('.battle-pickup');
      if (pickup && pickup.dist < 1.8) {
        pickupEl.textContent = 'G　捡起 ' + (weapons[pickup.weapon]?.label ?? pickup.weapon);
        pickupEl.hidden = false;
      } else if (!pickupEl.hidden) {
        pickupEl.hidden = true;
      }
      label('.match-clock small',operations[m.type]?.label??(b.match.demolition?'第 '+b.match.demolition.round+' / '+(2*b.match.goal-1)+' 回合':(b.match.hardpoint?(m.overtime?'争夺加时':goal?'热点 · '+goal+' 分':'限时热点'):goal===null?'限时赛':goal+' 杀获胜')+(b.match.hardcore?' · 真实':'')));
      label('time',clock(b.match.demolition?Math.ceil(countdown || b.match.demolition.remaining):limit===null?Math.floor(time):Math.max(0,Math.ceil(limit-time))));
      const hp=Math.ceil(p.hp);
      if(healthMeter.value!==hp&&hp>0&&p.id===0){
        health.animate([{borderLeftColor:hp>healthMeter.value?'#90ffcb':'#ff6c4f'},{borderLeftColor:'#ffffff26'}],{duration:460});
      }
      const armor=Math.ceil(p.armor);
      label('.battle-health label:first-child b',String(hp));
      label('.battle-health .armor b',String(armor));
      setVital(healthMeter,hp,p);
      setVital(armorMeter,armor,p);
      lastSubject=p;
      health.classList.toggle('critical',hp<=30);
      health.classList.toggle('armor-broken',armor<=0);
      label('.battle-status span:nth-child(1) b',String(s.kills));
      label('.battle-status span:nth-child(2) b',String(s.deaths));
      label('.battle-status span:nth-child(3) b',String(s.assists));
      label('.battle-status em',!p.alive?'阵亡':time<p.protectedUntil?'出生保护':s.streak>1?s.streak+' 连杀':'');
      updateRadar(b);
      updateSquad(b);
      updateFeed(b);
      if (!hud.querySelector('.battle-board').hidden) {
        const rows = b.getScoreboard();
        hud.querySelector('.battle-board h2').textContent='蓝队 '+scores.blue+'　 /　 '+scores.red+' 红队　 ·　'+rows.length+' 名干员';
        const signature = rows.map(r => [r.id,r.score,r.kills,r.deaths,r.assists,r.phase,Math.floor(r.holdSeconds)].join('/')).join('|');
        if (signature === boardSignature) return;
        boardSignature = signature;
        for (const body of Object.values(tables)){
          body.replaceChildren();
          body.parentElement.tHead.rows[0].cells[7].textContent=m.demolition?'任务/MVP':m.hardpoint||m.zones||m.chapter?'控制':'状态';
        }
        for (const r of rows) {
          const row = tables[r.team].insertRow();
          row.dataset.team = r.team;
          if(r.id===0) row.classList.add('my-score');
          const phases = {spawn:'部署',respawn:'复活',engage:'交战',patrol:'巡逻',seek:'搜索',flank:'绕后',retreat:'撤退','take-cover':'依托掩体',objective:'争夺据点'};
          for (const v of [
            r.id===0 ? r.name+'（你）' : r.name,
            r.score,
            r.kills,
            r.deaths,
            r.assists,
            r.kd.toFixed(2),
            Math.round(r.accuracy*100)+'%',
            r.phase==='dead'?'阵亡':phases[r.phase] ?? r.phase,
          ])
            row.insertCell().textContent = v;
          const img=new Image();img.src=portrait(r.id,r.team);row.cells[0].prepend(img);
          if(m.hardpoint||m.zones||m.chapter)row.cells[7].textContent='控制 '+Math.floor(r.holdSeconds)+'s';
          if(m.demolition)row.cells[7].textContent=((r.plants||0)+(r.defuses||0))+' / '+(r.mvps||0);
        }
      }
    },
    finish(b) {
      clearLoadout();
      close();
      hud.hidden = true;
      report.hidden = false;
      const rows = b.getScoreboard(),
        rank = rows.findIndex((r) => r.id === 0) + 1,
        p = rows[rank - 1],
        m = b.match;
      const outcome = m.result === 'draw' ? '平局' : m.result === 'blue' ? '蓝队胜利' : '红队胜利';
      document.querySelector('#settlement-title').textContent = m.wave||m.chapter
        ?(m.result==='blue'?'行动完成':'行动失败')+'　'+m.scores.blue+' / '+m.goal+(m.wave?' 波':' 项')
        :outcome + '　' + m.scores.blue + ' ∶ ' + m.scores.red;
      const killPoints=p.killPoints||0,assistPoints=p.assists*40;
      document.querySelector('#settlement').dataset.points=JSON.stringify({
        '击杀':killPoints,'助攻':assistPoints,'目标':p.score-killPoints-assistPoints
      });
      const honors=director.finish(m,rank);
      const mvp = rows[0];
      const grade=document.querySelector('#settle-grade');
      grade.hidden=false;grade.querySelector('b').textContent=p.score===0?'C':rank===1?'S':rank<=rows.length/3?'A':rank<=rows.length*.7?'B':'C';
      const highlight=report.querySelector('.best-play');
      highlight.hidden=!m.highlight;
      highlight.onclick=()=>{play(m.highlight,true,true);viewer.querySelector('header').textContent='精彩时刻 · '+m.highlight.names[killerId]};
      report.querySelector('.report-mvp').innerHTML =
        '<img src="'+portrait(mvp.id,mvp.team)+'"><small>MVP</small><b>' + mvp.name + '</b><span>' + mvp.score + ' 分 · '
        + mvp.kills + '/' + mvp.deaths + ' · K/D ' + mvp.kd.toFixed(2) + '</span>';
      report.querySelector('p').textContent='个人排名　'+rank+' / '+rows.length+'　｜　'+rows.length+' 名干员　'+honors.join(' · ');
      const metrics=report.querySelector('.report-metrics');
      metrics.replaceChildren();
      const detail=m.demolition
        ?[['安装',p.plants||0],['拆除',p.defuses||0],['回合 MVP',p.mvps||0]]
        :m.chapter?[['完成任务',m.scores.blue],['任务用时',Math.floor(p.holdSeconds)+' 秒'],['复活',p.respawns]]
        :m.wave?[['通过波次',m.scores.blue],['存活时间',Math.floor(m.time)+' 秒'],['剩余生命',Math.ceil(b.player.hp)]]
        :m.zones?[['控制时间',Math.floor(p.holdSeconds)+' 秒'],['占领',p.captures||0],['复活',p.respawns]]
        :m.hardpoint?[['控制时间',Math.floor(p.holdSeconds)+' 秒'],['防守击杀',p.defenses||0],['争夺',Math.floor(p.contested||0)+' 秒'],['夺回',p.retakes||0],['阻止得分',Math.floor(p.denied||0)+' 秒'],['复活',p.respawns]]
        :[['复活',p.respawns]];
      const base=[['击杀',p.kills],['死亡',p.deaths],['助攻',p.assists],['K/D',p.kd.toFixed(2)],['得分',p.score],
        ['命中率',(p.accuracy*100).toFixed(1)+'%'],['伤害',Math.round(p.damage)],['爆头',p.headshots],['最长连杀',p.bestStreak]];
      for(const [name,value] of [...base,...detail]){
        const tile=document.createElement('div'),label=document.createElement('small'),number=document.createElement('b');
        label.textContent=name;number.textContent=value;tile.append(label,number);metrics.append(tile);
      }
      const prior=career().rating||0;
      const ratingDelta=m.ranked?Math.max(-prior,ratingChange(m.result,m.difficulty)):0;
      const saved=saveBattleRecord({
        area:m.area,losses:m.losses??[],ratingDelta,weekly:m.weekly,
        ...p,
        version: 1,
        at: Date.now(),
        mode: 'battle',
        matchId:m.matchId??=crypto.randomUUID?.()??String(Date.now()),honors,
        squad:m.actors.filter(a=>a.team==='blue'&&a.id).map(a=>[a.id,a.stats.kills]),
        rule: m.rule, rounds:m.history,
        difficulty: m.difficulty,
        outcome: m.result,
        duration: m.time,
        scores: { ...m.scores },
        rank,
      });
      if(saved && m.ranked)report.querySelector('p').append('　'+rankName(prior+ratingDelta)+' '+(prior+ratingDelta)+' 分（'+(ratingDelta>0?'+':'')+ratingDelta+'）');
      finalClip = b.finalClip;
      finalButton.hidden = !finalClip;
      recent = b.replay.clip(60);
      if (saveLastReplay(recent)) recent = null;
      if (finalClip) play(finalClip, true, true);
    },
  };
}
