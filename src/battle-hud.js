import {sectors,radius,rotationSeconds} from './hardpoint.js';
import { dockBounds } from './dock-scene.js';
import {callSign} from './call-signs.js';
import { weapons, shotSound, primaryWeapons } from './weapons.js';
import { saveLastReplay, readLastReplay } from './battle-archive.js';
import { validReplay } from './battle-replay.js';
import { saveBattleRecord } from './local-records.js';

const clock = (t) => Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
const throwableNames = { frag: '高爆手雷', smoke: '烟雾弹', flash: '闪光弹' };
const weaponName = id => weapons[id]?.label ?? throwableNames[id] ?? id ?? '未知武器';
const multiKillNames = ['', '', '双杀', '三杀', '四杀', '五杀', '六杀', '七杀', '八杀', '九杀', '十杀'];
const multiKillName = chain => multiKillNames[chain] ?? '超神';
// Every chain tier gets its own visual language: crossed blades for a double,
// expanding shockwaves for a triple, a blade storm for a quad, lightning for a
// penta and a full overkill aura from six up.
const chainKind = chain => chain >= 6 ? 'overkill' : chain === 5 ? 'penta'
  : chain === 4 ? 'quad' : chain === 3 ? 'triple' : chain === 2 ? 'double' : '';
const chainTag = chain => chain >= 6 ? 'OVERKILL' : chain === 5 ? 'PENTA KILL'
  : chain === 4 ? 'QUAD KILL' : chain === 3 ? 'TRIPLE KILL' : 'DOUBLE KILL';

export function createBattleHud(obstacles, playSound, clearInput) {
  const range = document.querySelector('#range');
  const hud = document.createElement('section');
  hud.id = 'battle-hud';
  hud.hidden = true;
  hud.innerHTML =
    '<div class="battle-score"><span class="team blue"><small>蓝队</small><b>0</b></span><span class="match-clock"><small>团队竞技</small><time>8:00</time></span><span class="team red"><strong>0</strong><small>红队</small></span></div><div class="battle-compass" aria-hidden="true"><div class="compass-strip"></div><span class="compass-mark"></span></div><div class="battle-status"><span>击杀 <b></b></span><span>死亡 <b></b></span><span>助攻 <b></b></span><em></em></div><div class="battle-feed"></div><div class="battle-callout" hidden></div><div class="battle-countdown" hidden></div><section class="battle-board" hidden><h2>团队计分板</h2><div class="board-columns"></div></section><div class="battle-pickup" hidden></div><div class="battle-banner" aria-live="polite"></div><div class="battle-killflash" aria-hidden="true"></div><div class="battle-chainfx" aria-hidden="true"><i class="cf-blade cf-a"></i><i class="cf-blade cf-b"></i><i class="cf-blade cf-c"></i><i class="cf-blade cf-d"></i><i class="cf-aura"></i><i class="cf-burst"></i><i class="cf-ring cf-r1"></i><i class="cf-ring cf-r2"></i><i class="cf-ring cf-r3"></i><i class="cf-bolt cf-b1"></i><i class="cf-bolt cf-b2"></i><i class="cf-bolt cf-b3"></i><i class="cf-flare"></i><b class="cf-tag"><span class="cf-count">×2</span><small>DOUBLE KILL</small></b></div>';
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
    sectorName.textContent = sector.name;
    sectorStatus.textContent = controlLabels[point.control]+' · '+(distance<=radius?'据点内':Math.round(distance)+' m');
    sectorTimer.textContent = Math.ceil(left)+'s';
    sectorTimer.title = '距下次热点轮换';
    sectorProgress.style.transform = 'scaleX('+left/rotationSeconds+')';
  }
  const help = document.createElement('aside');
  help.className = 'battle-keys';
  help.innerHTML = '<p><kbd>H</kbd> 操作提示</p><dl hidden></dl>';
  for (const [key, action] of [['WASD','移动'],['Shift + W','冲刺'],['C / Ctrl','蹲下'],['空格','跳跃'],['鼠标左键','射击'],['鼠标右键','瞄准 · AWM 切换 2×/4×'],['R','换弹'],['1 / 2 / 3','切枪'],['G','捡枪 / 扔枪'],['Tab','按住查看计分板'],['F / 空格','跳过阵亡回放'],['Esc','退出确认']]) {
    const dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = key; dd.textContent = action; help.lastElementChild.append(dt,dd);
  }
  hud.append(help);
  range.append(hud);
  const radar = document.createElement('figure');
  radar.className = 'battle-radar';
  radar.innerHTML = '<canvas width="200" height="200" aria-label="战术雷达"></canvas><i class="battle-radar-sweep" aria-hidden="true"></i><figcaption>战术雷达</figcaption>';
  const squad = document.createElement('div');
  squad.className = 'battle-squad';
  const rewards = document.createElement('div');
  rewards.className = 'battle-awards';
  hud.append(radar, squad, rewards);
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
  const banner = hud.querySelector('.battle-banner');
  const killflash = hud.querySelector('.battle-killflash');
  const chainFx = hud.querySelector('.battle-chainfx');
  const chainCount = chainFx.querySelector('.cf-count');
  const chainLabel = chainFx.querySelector('.cf-tag small');
  let chainFxTimer = 0;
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
  // Hand-built tactical glyphs. They intentionally use the same stroke weight,
  // squared terminals and dark-glass backing as the launcher and HUD panels.
  const killIcons = {
    kill: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square"><path d="M24 5v8M24 35v8M5 24h8M35 24h8"/><circle cx="24" cy="24" r="8.4"/><path d="m14.5 14.5 4.3 4.3M29.2 29.2l4.3 4.3M33.5 14.5l-4.3 4.3M18.8 29.2l-4.3 4.3" stroke-width="1.4" opacity=".62"/><path d="m24 19.6 3.4 4.4-3.4 4.4-3.4-4.4Z" fill="currentColor" stroke="none"/></svg>',
    head: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M24 5.5c-9.1 0-15.4 6-15.4 14.4 0 4.9 2 8.4 5.7 10.9v6.4c0 2.3 1.8 4.1 4.1 4.1h1.2v-4.7h3.2v4.7h4.4v-4.7h3.2v4.7h1.2c2.3 0 4.1-1.8 4.1-4.1v-6.4c3.7-2.5 5.7-6 5.7-10.9 0-8.4-6.3-14.4-15.4-14.4Z"/><circle cx="17.4" cy="20.3" r="3.1"/><circle cx="30.6" cy="20.3" r="3.1"/><path d="m24 23.5-1.7 4.5h3.4L24 23.5Z" fill="currentColor" stroke="none"/><path d="M20.4 33.4h7.2" stroke-width="2.2"/></svg>',
    multikill: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="m24 4.8 5.4 8-5.4 8-5.4-8Z" fill="currentColor" stroke="none"/><path d="m24 18 5.4 8-5.4 8-5.4-8Z"/><path d="m24 31.2 5.4 8-5.4 8-5.4-8Z" opacity=".45"/><path d="M8.5 8v32M39.5 8v32" stroke-width="1.3" opacity=".42"/></svg>',
    double: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M8.5 40 37 11.5l3.5-4-1.5 7L11 40Z" fill="currentColor" fill-opacity=".2"/><path d="M39.5 40 11 11.5 7.5 7.5l1.5 7L37 40Z" opacity=".68"/><circle cx="24" cy="24" r="3.2" fill="currentColor" stroke="none"/></svg>',
    triple: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M24 10v30M12 21V9M36 21V9"/><path d="M12 18c0 5.2 5.4 8.4 12 8.4S36 23.2 36 18"/><path d="M21 42h6" stroke-linecap="square"/><path d="M24 5.5 26 9h-4Z" fill="currentColor" stroke="none"/></svg>',
    quad: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="m24 3 5.2 15.8L45 24l-15.8 5.2L24 45l-5.2-15.8L3 24l15.8-5.2Z" fill="currentColor" fill-opacity=".22"/><path d="M24 13v22M13 24h22" opacity=".5"/><circle cx="24" cy="24" r="4.2"/></svg>',
    penta: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="m24 3.6 5.8 9 10.6-1.2-3.5 10.1L44 30l-10.3 2.7L30.2 43 24 35.4 17.8 43l-3.5-10.3L4 30l7.1-8.5L7.6 11.4l10.6 1.2Z" fill="currentColor" fill-opacity=".16"/><path d="m24 13 2.5 9.7H35l-6.3 4.9 2.1 9.6-4.8-5.4-5 5.4 2.2-9.6-6.2-4.9h8.5Z" fill="currentColor" fill-opacity=".3"/></svg>',
    overkill: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M7 33 10 12l8.2 7.2L24 8l5.8 11.2L38 12l3 21Z" fill="currentColor" fill-opacity=".26"/><path d="M7 33h34v7H7Z" fill="currentColor" fill-opacity=".42"/><path d="M4.5 8v10M2.5 4h4M43.5 8v10M41.5 4h4" stroke-linecap="square" opacity=".55"/><path d="M15 36h18" opacity=".55"/></svg>',
    grenade: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M20.5 13.4h7M24 8.4v5" stroke-linecap="square"/><path d="M16.8 18.2c0-3.1 3.2-5.8 7.2-5.8s7.2 2.7 7.2 5.8v14.5c0 3.8-3.2 6.8-7.2 6.8s-7.2-3-7.2-6.8Z" fill="currentColor" fill-opacity=".14"/><path d="M16.8 21.2h14.4M16.8 30.5h14.4" opacity=".6"/><path d="M31.2 13.4h5.3l2.4 3.8M8.2 9.8 5 6.6M39.8 9.8 43 6.6M7 24H3M45 24h-4" stroke-linecap="square"/></svg>',
    assist: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M24 6 9 12v11c0 9 6.2 15.3 15 19 8.8-3.7 15-10 15-19V12Z"/><path d="M24 16v14M17 23h14" stroke-linecap="square"/></svg>',
  };
  function iconMarkup(kind) {
    return killIcons[kind] ?? killIcons.kill;
  }
  // 连杀全屏特效：每一档只启用属于自己的图层组合，颜色、时长与冲击力逐档升级。
  function playChainFx(chain) {
    if (chain < 2) {
      chainFx.classList.remove('show');
      return;
    }
    const tier = Math.min(6, chain);
    chainFx.dataset.chain = String(tier);
    chainCount.textContent = '×' + chain;
    chainLabel.textContent = chainTag(chain);
    chainFx.classList.remove('show');
    for (const animation of chainFx.getAnimations({ subtree: true })) animation.cancel();
    void chainFx.offsetWidth;
    chainFx.classList.add('show');
    clearTimeout(chainFxTimer);
    chainFxTimer = setTimeout(() => chainFx.classList.remove('show'), 1200 + tier * 110);
  }
  function showBanner(text, kind = 'kill', detail = '', chain = 1) {
    // 每次击杀都重建图标层，让描边绘制、双环和光扫重新触发。
    banner.innerHTML = '<i class="battle-banner-icon" aria-hidden="true">' + iconMarkup(kind)
      + '</i><span class="battle-banner-copy"><b></b><small></small></span>'
      + (chain > 1 ? '<span class="battle-banner-chain" aria-hidden="true"><b>×' + chain + '</b><small>CHAIN</small></span>' : '')
      + '<i class="battle-banner-ring ring-a" aria-hidden="true"></i>'
      + '<i class="battle-banner-ring ring-b" aria-hidden="true"></i>'
      + '<i class="battle-banner-scar" aria-hidden="true"></i>';
    banner.dataset.kind = kind;
    banner.dataset.rendered = '1';
    if (chain > 1) banner.dataset.chain = String(Math.min(6, chain));
    else delete banner.dataset.chain;
    banner.querySelector('.battle-banner-copy b').textContent = text;
    banner.querySelector('.battle-banner-copy small').textContent = detail;
    banner.classList.remove('show');
    void banner.offsetWidth;
    banner.classList.add('show');
    killflash.dataset.kind = kind;
    killflash.classList.remove('show');
    void killflash.offsetWidth;
    killflash.classList.add('show');
    playChainFx(chain);
  }
  function updateRadar(b) {
    const p = b.player, t = b.match.time;
    const recon = b.match.reconUntil[p.team] > t;
    radar.classList.toggle('scanning', recon);
    radar.lastElementChild.textContent = recon ? '侦察在线 · ' + Math.ceil(b.match.reconUntil[p.team] - t) + 's' : '战术雷达';
    map.clearRect(0, 0, 200, 200);
    map.save();
    map.translate(100, 114);
    map.rotate(p.yaw);
    map.scale(4, 4);
    map.translate(-p.x, -p.z);
    map.fillStyle = '#7e9498';
    for (const {min, max} of obstacles) map.fillRect(min.x, min.z, max.x-min.x, max.z-min.z);
    if (b.match.hardpoint) {
      const sector = sectors[b.match.hardpoint.index];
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
      if (ping && t - a.lastShot >= 1.2) continue;
      map.fillStyle = friendly ? '#a6ecff' : '#ff8f78';
      map.globalAlpha = ping ? 1 - (t - a.lastShot) / 1.2 : 1;
      map.beginPath();
      map.arc(ping ? a.shotX : a.x, ping ? a.shotZ : a.z, friendly ? .76 : 1, 0, Math.PI*2);
      map.fill();
    }
    map.restore();
    map.fillStyle = '#fff8d8';
    map.beginPath(); map.moveTo(100,106); map.lineTo(105,120); map.lineTo(100,117); map.lineTo(95,120); map.fill();
  }
  let squadSignature = '';
  function updateSquad(b) {
    const mates = b.match.actors.filter(a => a.id !== 0 && a.team === b.player.team);
    const signature = mates.map(a => a.id + ':' + Math.ceil(a.hp) + ':' + Math.ceil(a.armor) + ':' + Number(a.alive)).join('|');
    if (signature === squadSignature) return;
    squadSignature = signature;
    squad.replaceChildren();
    for (const mate of mates) {
      const row = document.createElement('div');
      row.className = 'squad-row' + (mate.alive ? '' : ' down');
      const name = document.createElement('span');
      name.textContent = mate.name;
      const hp = document.createElement('i');
      const fill = document.createElement('b');
      fill.style.width = Math.max(0, Math.min(100, mate.hp)) + '%';
      hp.append(fill);
      const armor = document.createElement('em');
      armor.style.width = Math.max(0, Math.min(100, mate.armor / 50 * 100)) + '%';
      row.append(name, hp, armor);
      squad.append(row);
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
  const weaponIds = primaryWeapons;
  let respawnWeapon = null;
  function selectWeapon(id) {
    respawnWeapon = id;
    for (const button of picker.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.value === id));
    }
  }
  weaponIds.forEach((id, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.value = id;
    const key = document.createElement('kbd');
    key.textContent = String(index + 1);
    button.append(key, id === 'carbine' ? 'AX 卡宾枪' : weapons[id].label);
    button.onclick = () => selectWeapon(id);
    picker.append(button);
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
    respawnWeapon = null;
  }
  const deathFx=document.createElement('div');
  deathFx.className='battle-death-fx';
  deathFx.hidden=true;
  deathFx.innerHTML='<div class="death-inner">'
    +'<span class="death-kicker">KILLED IN ACTION</span>'
    +'<strong class="death-word">阵亡</strong>'
    +'<span class="death-rule"></span>'
    +'<span class="death-sub">已失去行动能力 · 正在切换观察视角</span>'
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
  report.innerHTML = '<div class="report-mvp"></div><p></p><div class="report-metrics"></div><button>观看最近回放</button><button class="final-kill" hidden>回看制胜击杀</button>';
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
  function close() {
    deathFx.hidden=true;
    killerFrame = null;
    cancelAnimationFrame(raf);
    viewer.hidden = true;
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
        phaseLabel.textContent = slow ? '致命一击　0.5×' : '回放　1×';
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
      for (const b of obstacles)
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
    if (killcam) {
      clearInput();
      if (!picker.hidden) viewer.append(picker);
    }
    viewer.querySelector('.skip-killcam').hidden=!killcam;
    viewer.hidden = false;
    viewer.classList.toggle('full', !killcam);
    viewer.querySelector('header').textContent = killcam
      ? (final ? '制胜击杀　 /　 击杀者视角' : '阵亡回放　 /　 击杀者视角')
      : '最近一分钟 · 战术回放';
    viewer.querySelector('footer').hidden = killcam;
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
  const label = (s, t) => {
    const el = hud.querySelector(s);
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
    toggleHelp() { help.lastElementChild.hidden = !help.lastElementChild.hidden; },
    callout: showCallout,
    award(e, target) {
      const row = document.createElement('div');
      const points = document.createElement('b'), caption = document.createElement('span');
      const assist = e.type === 'assist', v = e.value ?? {};
      const chain = Math.max(1, v.chain ?? 1);
      const grenade = !assist && Boolean(v.grenade);
      const head = !assist && Boolean(v.head);
      // 连杀优先于手雷/爆头：链上每一次击杀都升级图标与配色，爆头和手雷
      // 作为副标题保留信息。
      const tierKind = chain > 1 ? chainKind(chain) : '';
      const kind = assist ? 'assist' : tierKind || (grenade ? 'grenade' : head ? 'head' : 'kill');
      const result = assist ? '助攻'
        : chain > 1 ? multiKillName(chain) + (head ? ' · 爆头' : '') + (grenade ? ' · 手雷' : '')
        : grenade ? '高爆手雷击杀'
        : head ? '爆头击杀' : '击杀';
      points.textContent = '+' + (assist ? 40 : v.points);
      caption.textContent = result + '　' + target.name;
      const glyph = document.createElement('i');
      glyph.className = 'battle-award-icon';
      glyph.setAttribute('aria-hidden', 'true');
      glyph.innerHTML = iconMarkup(kind);
      row.classList.add('award-' + kind);
      if (chain > 1) row.dataset.chain = String(Math.min(6, chain));
      row.append(glyph, points, caption);
      rewards.append(row);
      if (rewards.children.length > 3) rewards.firstChild.remove();
      row.addEventListener('animationend', () => row.remove(), {once:true});
      // The banner is driven by the actor's live kill chain, not a sliding time
      // window. Once the chain passes four, 五杀/六杀/... continue instead of the
      // old code repeatedly announcing 四杀 for every later kill.
      const headline = assist ? '助攻'
        : chain > 1 ? multiKillName(chain)
        : grenade ? '高爆手雷 · 击杀' : head ? '爆头击杀' : '击杀';
      const detail = assist ? 'ASSIST · 助攻'
        : chain > 1 ? chainTag(chain) + (head ? ' · 爆头' : '') + (grenade ? ' · 手雷' : '')
        : grenade ? 'FRAG OUT · 高爆手雷'
        : head ? 'HEADSHOT · 爆头' : 'TARGET NEUTRALIZED · 击杀';
      showBanner(headline, kind, detail, chain);
    },
    get viewRect(){return viewer.getBoundingClientRect();},
    get killerFrame() {
      return killerFrame;
    },
    get watchingKillcam(){return !!clip && killerId!==null;},
    startKillcam: data => play(data, true),
    get respawnWeapon() { return respawnWeapon; },
    openLoadout(id, selectDefault = true) {
      if (selectDefault) {
        selectWeapon(weaponIds.includes(id) ? id : weaponIds[0]);
      } else {
        respawnWeapon = null;
        for (const button of picker.querySelectorAll('button')) button.setAttribute('aria-pressed', 'false');
      }
      picker.hidden = false;
    },
    selectLoadoutKey(code) {
      if (picker.hidden) return false;
      const match = /^(?:Digit|Numpad)([1-9])$/.exec(code);
      if (!match) return false;
      const index = Number(match[1]) - 1;
      if (index >= weaponIds.length) return false;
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
      clearLoadout();
      close();
      board(false);
      help.lastElementChild.hidden = true;
      hud.hidden = !active;
      report.hidden = true;
      range.classList.toggle('battle', active);
      objective.hidden = true;
      nextUpdate = 0;
      boardSignature = null;
      squadSignature = '';
      recent = null;
      finalClip = null;
      rewards.replaceChildren();
      previousFeed = [];
      feed.replaceChildren();
      banner.classList.remove('show');
      banner.textContent = '';
      delete banner.dataset.chain;
      chainFx.classList.remove('show');
      clearTimeout(chainFxTimer);
      const countdownEl = hud.querySelector('.battle-countdown');
      if (countdownEl) countdownEl.hidden = true;
      callout.hidden = true;
      clearTimeout(calloutTimer);
    },
    update(b) {
      const { time, scores, limit, goal } = b.match;
      const countdown = b.match.countdown ?? 0;
      const countdownEl = hud.querySelector('.battle-countdown');
      if (countdown > 0.02) {
        countdownEl.hidden = false;
        countdownEl.textContent = String(Math.ceil(countdown));
      } else if (!countdownEl.hidden) {
        countdownEl.hidden = true;
      }
      if (time < nextUpdate) return;
      nextUpdate = time + 0.1;
      const p = b.player,
        s = p.stats;
      label('.battle-score b', String(scores.blue));
      label('.battle-score strong', String(scores.red));
      updateObjective(b.match,p);
      const heading = ((-p.yaw * 180 / Math.PI) % 360 + 360) % 360;
      const compassWidth = compass.clientWidth || 360;
      compassStrip.style.transform = 'translateX(' + (compassWidth / 2 - 50 - heading * 10).toFixed(1) + 'px)';
      const pickup = b.nearestPickup?.(p.x, p.z, true);
      const pickupEl = hud.querySelector('.battle-pickup');
      if (pickup && pickup.dist < 1.8) {
        pickupEl.textContent = 'G　捡起 ' + (weapons[pickup.weapon]?.label ?? pickup.weapon);
        pickupEl.hidden = false;
      } else if (!pickupEl.hidden) {
        pickupEl.hidden = true;
      }
      label('.match-clock small',(b.match.hardpoint?'热点 · '+goal+' 分':goal===null?'限时赛':goal+' 杀获胜')+(b.match.hardcore?' · 真实':''));
      label('time',clock(limit===null?Math.floor(time):Math.max(0,Math.ceil(limit-time))));
      const hp=Math.ceil(p.hp);
      const armor=Math.ceil(p.armor);
      label('.battle-health label:first-child b',String(hp));
      label('.battle-health .armor b',String(armor));
      healthMeter.value=hp;
      armorMeter.value=armor;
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
        const signature = rows.map(r => [r.id,r.score,r.kills,r.deaths,r.assists].join('/')).join('|');
        if (signature === boardSignature) return;
        boardSignature = signature;
        for (const body of Object.values(tables)) body.replaceChildren();
        for (const r of rows) {
          const row = tables[r.team].insertRow();
          row.dataset.team = r.team;
          if(r.id===p.id) row.classList.add('my-score');
          const phases = {spawn:'部署',respawn:'复活',engage:'交战',patrol:'巡逻',seek:'搜索',flank:'绕后',retreat:'撤退','take-cover':'依托掩体',objective:'争夺据点'};
          for (const v of [
            r.id===p.id ? r.name+'（你）' : r.name,
            r.score,
            r.kills,
            r.deaths,
            r.assists,
            r.kd.toFixed(2),
            Math.round(r.accuracy*100)+'%',
            phases[r.phase] ?? r.phase,
          ])
            row.insertCell().textContent = v;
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
      document.querySelector('#settlement-title').textContent =
        outcome + '　' + m.scores.blue + ' ∶ ' + m.scores.red;
      const mvp = rows[0];
      report.querySelector('.report-mvp').innerHTML =
        '<small>MVP</small><b>' + mvp.name + '</b><span>' + mvp.score + ' 分 · '
        + mvp.kills + '/' + mvp.deaths + ' · K/D ' + mvp.kd.toFixed(2) + '</span>';
      report.querySelector('p').textContent='个人排名　'+rank+' / '+rows.length+'　｜　'+rows.length+' 名干员';
      const metrics=report.querySelector('.report-metrics');
      metrics.replaceChildren();
      for(const [name,value] of [['击杀',p.kills],['死亡',p.deaths],['助攻',p.assists],['K/D',p.kd.toFixed(2)],['得分',p.score],['命中率',(p.accuracy*100).toFixed(1)+'%'],['伤害',Math.round(p.damage)],['爆头',p.headshots],['最长连杀',p.bestStreak],['复活',p.respawns],...(m.hardpoint?[['控制时间',Math.floor(p.holdSeconds)+' 秒']]:[])]){
        const tile=document.createElement('div'),label=document.createElement('small'),number=document.createElement('b');
        label.textContent=name;number.textContent=value;tile.append(label,number);metrics.append(tile);
      }
      saveBattleRecord({
        ...p,
        version: 1,
        at: Date.now(),
        mode: 'battle',
        rule: m.rule,
        difficulty: m.difficulty,
        outcome: m.result,
        duration: m.time,
        scores: { ...m.scores },
        rank,
      });
      finalClip = b.finalClip;
      finalButton.hidden = !finalClip;
      recent = b.replay.clip(60);
      if (saveLastReplay(recent)) recent = null;
      if (finalClip) play(finalClip, true, true);
    },
  };
}
