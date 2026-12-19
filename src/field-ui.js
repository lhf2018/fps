import { weapons, primaryWeapons } from './weapons.js';
import {compatible,equipped,options,validMods} from './attachments.js';
import { career } from './local-records.js';

const paths = [
  'M12 2 21 7 21 17 12 22 3 17 3 7Z M8 12H16 M12 8V16',
  'M4 18 12 4 20 18Z M2 21H22 M12 9V15',
  'M3 5H21V19H3Z M8 2V8M16 2V8M7 13H17 M12 10V16',
  'M3 20 20 3 M4 5 19 20 M3 15V21H9 M15 3H21V9',
  'M2 12H9 M15 12H22 M12 2V9 M12 15V22 M5 7 7 5H17L19 7V17L17 19H7L5 17Z',
  'M2 8 7 3 12 8 17 3 22 8 M2 16 7 11 12 16 17 11 22 16 M7 19 12 22 17 19',
  'M3 12 12 3 21 12 12 21Z M7 12 12 7 17 12 12 17Z',
  'M4 21V3H20L16 8 20 13H4 M8 17H19',
  'M12 2 15 8 22 9 17 14 18 21 12 18 6 21 7 14 2 9 9 8Z',
  'M3 4 12 7 21 4V14L12 22 3 14Z M6 9 12 13 18 9 M6 13 12 17 18 13',
  'M4 5H20V12H4Z M8 12V20H16V12 M8 2V5 M16 2V5',
  'M12 2 20 6 18 17 12 22 6 17 4 6Z M8 15 12 8 16 15',
  'M3 19 8 5 12 14 16 5 21 19Z M6 22H18',
  'M4 20V8L8 4H16L20 8V20Z M7 11H17 M12 6V16',
  'M12 2 20 7 17 14H7L4 7Z M8 14 6 22 12 18 18 22 16 14',
  'M3 6 12 12 21 6 M3 12 12 18 21 12 M12 2V8',
];
export function icon(i) {
  return (
    '<svg class="insignia" viewBox="0 0 24 24" aria-hidden="true"><path d="' +
    paths[i % paths.length] +
    '"/></svg>'
  );
}
export const portrait = (id, team = 'blue') =>
  '/crew/' + (1 + ((id + 5) % 6) + (team === 'red' ? 6 : 0)) + '.webp';
export const imageOf = (id, skin = 'classic') =>
  '/weapons/' +
  (id === 'carbine'
    ? 'ax-' + skin + '.webp'
    : ['standard', 'tactical'].includes(id)
      ? 'pistol-' + id + '.png'
      : ['knife', 'stiletto', 'bowie'].includes(id)
        ? 'melee-' + id + '.png'
        : id + '.webp');
export const gearName = (id) =>
  ({
    carbine: 'AX 卡宾枪',
    standard: 'P9 标准型',
    tactical: 'P9 战术型',
    knife: '战术匕首',
    stiletto: '穿刺匕首',
    bowie: '猎刀',
  })[id] ||
  weapons[id]?.label ||
  id;
export function card(id, tag = '', key = '', skin) {
  return (
    '<button type="button" class="gear" value="' +
    id +
    '"><img draggable="false" src="' +
    imageOf(id, skin) +
    '" alt=""><span>' +
    gearName(id) +
    '</span><b>' +
    tag +
    '</b><i>' +
    key +
    '</i></button>'
  );
}
export function read(key, defaults) {
  try {
    return JSON.parse(localStorage.getItem('range60.' + key)) ?? defaults;
  } catch {
    return defaults;
  }
}
export function store(key, data) {
  try {
    localStorage.setItem('range60.' + key, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}
const defaults = { ui: 0.55, radio: 0.85, subtitles: true, preset: 'competitive' };
export const prefs = { ...defaults, ...read('interface', {}) };
let ctx,
  last = 0;
export function cue(type = 'tap') {
  if (!window.AudioContext || !navigator.userActivation.hasBeenActive || !prefs.ui) return;
  const now = performance.now();
  if (now - last < (type === 'over' ? 95 : type === 'tap' ? 25 : 0)) return;
  last = now;
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
  const notes = {
    over: [740],
    tap: [390, 600],
    cancel: [440, 240],
    confirm: [500, 760, 1000],
    error: [170, 110],
    honor: [610, 920, 1220],
    rare: [520, 780, 1040, 1560],
  }[type];
  notes.forEach((hz, i) => {
    const o = ctx.createOscillator(),
      g = ctx.createGain(),
      t = ctx.currentTime + i * 0.052;
    o.type = 'triangle';
    o.frequency.value = hz;
    g.gain.setValueAtTime((type === 'over' ? 0.035 : 0.12) * prefs.ui, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (type === 'over' ? 0.046 : 0.17));
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + 0.19);
  });
}
const layers = { radar: '战术雷达', squad: '小队', feed: '击杀信息', roster: '存活头像', awards: '荣誉' };
const presetLayers = {
  competitive: [],
  immersive: ['squad', 'feed', 'roster'],
  minimal: ['squad', 'feed', 'roster', 'radar', 'awards'],
};
function applyLayers() {
  const hidden = prefs.layouts?.[prefs.preset] ?? presetLayers[prefs.preset] ?? [];
  document.body.dataset.hud = prefs.preset;
  document.body.dataset.disabled = hidden.join(' ');
  for (const input of document.querySelectorAll('[data-layer]'))
    input.checked = !hidden.includes(input.dataset.layer);
}
export function interfacePanel(parent) {
  const box = document.createElement('section');
  box.className = 'interface-tools';
  box.innerHTML =
    '<label>战术界面<select data-opt="preset"><option value="competitive">竞技</option><option value="immersive">沉浸</option><option value="minimal">极简</option></select></label>' +
    [
      ['ui', '界面音效'],
      ['radio', '无线电'],
      ['subtitles', '无线电字幕'],
    ]
      .map(
        ([k, label]) =>
          '<label>' +
          label +
          '<input data-opt="' +
          k +
          '" type="' +
          (k === 'subtitles' ? 'checkbox' : 'range') +
          '" min="0" max="1" step=".05"></label>',
      )
      .join('');
  const detail = document.createElement('details');
  detail.innerHTML =
    '<summary>自定义当前 HUD</summary>' +
    Object.entries(layers)
      .map(([key, label]) => '<label>' + label + '<input type="checkbox" data-layer="' + key + '"></label>')
      .join('');
  box.append(detail);
  detail.onchange = () => {
    prefs.layouts ??= {};
    prefs.layouts[prefs.preset] = [...detail.querySelectorAll('input:not(:checked)')].map(
      (el) => el.dataset.layer,
    );
    applyLayers();
    store('interface', prefs);
  };
  parent.append(box);
  applyLayers();
  for (const el of box.querySelectorAll('[data-opt]')) {
    const key = el.dataset.opt;
    el.checked = !!prefs[key];
    el.value = prefs[key];
    el.oninput = () => {
      prefs[key] = key === 'preset' ? el.value : key === 'subtitles' ? el.checked : Number(el.value);
      store('interface', prefs);
      applyLayers();
    };
  }
}
export function initInterface() {
  applyLayers();
  document.addEventListener('pointerover', (e) => {
    const b = e.target.closest('button,a,summary');
    if (b && !b.contains(e.relatedTarget)) cue('over');
  });
  document.addEventListener('click', (e) => {
    if (e.target.closest('button,a,summary'))
      cue(e.target.closest('[data-nav=home],#exit-cancel') ? 'cancel' : 'tap');
  });
  for (const id of primaryWeapons) {
    const img = new Image();
    img.src = imageOf(id);
  }
}
export function lockerData() {
  const data = read('locker', null);
  const ids = [...primaryWeapons, 'standard', 'tactical', 'knife', 'stiletto', 'bowie'];
  const valid = (list) => (Array.isArray(list) ? list.filter((id) => ids.includes(id)) : []);
  const kits = Array.isArray(data?.kits)
    ? data.kits
        .slice(0, 3)
        .map((kit) =>
          primaryWeapons.includes(kit?.primary) &&
          ['standard', 'tactical'].includes(kit.pistol) &&
          ['knife', 'stiletto', 'bowie'].includes(kit.melee) &&
          ['classic', 'sand'].includes(kit.rifle)
            ? { primary: kit.primary, pistol: kit.pistol, melee: kit.melee, rifle: kit.rifle,mods:validMods(kit.primary,kit.mods) }
            : null,
        )
    : [];
  return { favorites: valid(data?.favorites), recent: valid(data?.recent), kits };
}
export function rememberGear(id) {
  const data = lockerData();
  data.recent = [...new Set([id, ...data.recent])].slice(0, 9);
  store('locker', data);
}
export function setupLocker(host, settings, commit) {
  const categories = {
    primary: primaryWeapons,
    pistol: ['standard', 'tactical'],
    melee: ['knife', 'stiletto', 'bowie'],
  };
  const names = { primary: '主武器', pistol: '副武器', melee: '近战', favorites: '收藏', recent: '最近装备' };
  const ids = Object.values(categories).flat(),
    data = lockerData();
  let tab = 'primary',
    selected,
    kit,mods;
  const slot = (id) => Object.keys(categories).find((k) => categories[k].includes(id));
  const stats = career().gear??{};
  function render() {
    const list = categories[tab] || data[tab].filter((id) => ids.includes(id));
    const fav = data.favorites.includes(selected);
    const usage = stats[selected === 'standard' || selected === 'tactical' ? 'pistol' : selected];
    const kills = usage?.kills || 0;
    const attached=selected===kit.primary ? mods : validMods(selected,read('mods.'+selected,[]));
    const fitted=equipped(selected,weapons[selected],attached);
    const params=new URLSearchParams({weapon:selected,mods:attached.join(',')});
    const bench=compatible.includes(selected)&&kit.primary===selected?'<section class="mod-bench"><b>枪械改装</b>'+
      '<p>'+fitted.capacity+' 发 · 后坐力 '+fitted.recoil.toFixed(2)+' · 换弹 '+(fitted.reload/1000).toFixed(2)+' 秒</p>'+
      Object.entries(options).map(([key,[name,detail]])=>'<button type="button" data-mod="'+key+'" aria-pressed="'+mods.includes(key)+'">'+
        '<b>'+name+'</b><span>'+detail+'</span></button>').join('')+
      '<a href="./play.html?mode=training&primary='+selected+'&preview='+encodeURIComponent(mods.join(','))+'">靶场试枪 ↗</a></section>':'';
    host.innerHTML =
      '<nav>' +
      Object.entries(names)
        .map(
          ([k, name], i) =>
            '<button type="button" data-cat="' +
            k +
            '" aria-pressed="' +
            (tab === k) +
            '">' +
            icon([3, 2, 1, 8, 5][i]) +
            name +
            '</button>',
        )
        .join('') +
      '<h4>个人预设</h4>' +
      [0, 1, 2]
        .map(
          (i) =>
            '<div><button type="button" data-get="' +
            i +
            '" ' +
            (data.kits[i] ? '' : 'disabled') +
            '>0' +
            (i + 1) +
            ' ' +
            (data.kits[i] ? gearName(data.kits[i].primary) : '空') +
            '</button><button type="button" data-save="' +
            i +
            '">保存</button></div>',
        )
        .join('') +
      '</nav>' +
      '<div class="inventory">' +
      (list
        .map((id) =>
          card(
            id,
            kit[slot(id)] === id ? (settings.get(slot(id)) === id ? '已装备' : '待确认') : '',
            data.favorites.includes(id) ? icon(8) : '',
            kit.rifle,
          ),
        )
        .join('') || '<p>暂无' + names[tab] + '</p>') +
      '</div>' +
      '<aside><h3>' +
      gearName(selected) +
      '</h3><img class="hero-gear" src="' +
      imageOf(selected, kit.rifle) +
      '"><div class="kit-actions"><button type="button" data-star>' +
      icon(8) +
      (fav ? '取消收藏' : '收藏') +
      '</button>' +
      (slot(selected) === 'primary'
        ? '<a target="_blank" rel="noopener" href="./weapon-viewer.html?' +
          params +
          '">旋转检视 ↗</a>'
        : '') +
      (selected === 'carbine'
        ? '<button type="button" data-skin>外观 · ' + (kit.rifle === 'sand' ? '沙色' : '经典') + '</button>'
        : '') +
      '</div>' + bench +
      '<p>团队击杀 ' +
      kills +
      '　熟练度 ' +
      (1 + Math.floor(kills / 20)) +
      (compatible.includes(selected)?'<br><small>20 击杀饰带 · 40 击杀挂件 · 60 击杀环绕检视</small>':'') +
      '</p><progress value="' +
      (kills % 20) +
      '" max="20"></progress>' +
      '<p>' +
      Object.keys(categories)
        .map((k) => gearName(kit[k]))
        .join(' / ') +
      '</p><small>' +
      (settings.get('mode') === 'battle' && settings.get('battleType') === 'demolition'
        ? '爆破主武器需局内采购，保留副武器外观与近战。'
        : settings.get('mode') === 'training'
          ? '训练仅携带主武器。'
          : '确认后于下一次部署生效。') +
      '</small><button class="amber-btn" id="armoryDone" type="button">确认装备</button></aside>';
    for (const b of host.querySelectorAll('[data-get]:not(:disabled)')) {
      const saved = data.kits[b.dataset.get];
      b.title = b.textContent;
      b.textContent = '0' + (1 + Number(b.dataset.get));
      b.style.backgroundImage =
        'linear-gradient(90deg,#0a111a66,transparent),url(' + imageOf(saved.primary, saved.rifle) + ')';
    }
    for (const el of host.querySelectorAll('.gear')) el.setAttribute('aria-pressed', el.value === selected);
  }
  host.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.cat) {
      tab = d.cat;
      selected = kit[tab] || data[tab].find((id) => ids.includes(id)) || selected;
    }
    if (b.matches('.gear')) {
      const previousPrimary=kit.primary;
      selected = b.value;
      kit[slot(selected)] = selected;
      if(slot(selected)==='primary' && selected!==previousPrimary)mods=validMods(selected,read('mods.'+selected,[]));
    }
    if(d.mod){
      const next=mods.includes(d.mod)?mods.filter(m=>m!==d.mod):[...mods.filter(m=>!(
        ['suppressor','brake'].includes(d.mod)&&['suppressor','brake'].includes(m))),d.mod];
      mods=validMods(kit.primary,next);
    }
    if ('star' in d)
      data.favorites = data.favorites.includes(selected)
        ? data.favorites.filter((k) => k !== selected)
        : [selected, ...data.favorites];
    if ('skin' in d) kit.rifle = kit.rifle === 'classic' ? 'sand' : 'classic';
    if ('save' in d) {
      data.kits[d.save] = { ...kit,mods };
      cue('confirm');
    }
    if ('get' in d) {
      kit = { ...data.kits[d.get] };
      mods=kit.mods;
      delete kit.mods;
      tab = 'primary';
      selected = kit.primary;
    }
    if (b.id === 'armoryDone') {
      store('mods.'+kit.primary,mods);
      for (const [k, v] of Object.entries(kit)) settings.set(k, v);
      data.recent = [...new Set([kit.primary, kit.pistol, kit.melee, ...data.recent])].slice(0, 9);
      store('locker', data);
      cue('confirm');
      commit();
      return;
    }
    store('locker', data);
    const scroll = host.querySelector('.inventory').scrollTop;
    const sideScroll=host.querySelector('aside').scrollTop;
    render();
    if(d.mod)host.querySelector('aside').scrollTop=sideScroll;
    if (!d.cat) host.querySelector('.inventory').scrollTop = scroll;
  };
  return () => {
    kit = Object.fromEntries([...Object.keys(categories), 'rifle'].map((k) => [k, settings.get(k)]));
    tab = 'primary';
    selected = kit.primary;
    mods=validMods(selected,read('mods.'+selected,[]));
    render();
  };
}
