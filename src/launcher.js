import {areas} from './areas.js';
import {rankName,weekly,reviewPanel} from './career-review.js';
import './style.css';
import './launcher-redesign.css';
import './field.css';
import {operations,battleTypes} from './battle-rules.js';
import {sectors} from './hardpoint.js';
import {dailyTarget,career,sessions} from './local-records.js';
import {read,store,gearName,setupLocker,interfacePanel,initInterface,icon,portrait,cue} from './field-ui.js';
import {callSign,identity} from './call-signs.js';
import {readLastReplay} from './battle-archive.js';
import {readKeybinds,keybindActions,assignKeybind,saveKeybinds,keyLabel} from './keybinds.js';
import { pageUrl, readSettings, saveSettings } from './launch-settings.js';
import { missionRecord } from './local-records.js';
import { battleTeamSizes, battleGoals, battleTimes } from './battle-rules.js';
import { gameplayFields, formatField, crosshairColors } from './game-settings.js';
import {
  cheatDamageScales, cheatDefaults, cheatMasterOptions, cheatToggleOptions
} from './cheat-mode.js';
import {
  earnedCards,
  claimContract,
  contractState,
  profileSummary,
  recentBattles,
  unlockedCrosshair,
  levelColors,
} from './progression.js';

const form = document.querySelector('#launch-settings');
const shell = document.querySelector('.launch-surface');
const missionList = document.querySelector('#missionList');
const panel = document.querySelector('#deployConfig');
const settings = readSettings();
const query = new URLSearchParams(location.search);

const MODE_STORE = 'range60.launcher.missions.v1';
const LAST_MISSION = 'range60.launcher.mission.v1';

const DIFFICULTY = [
  { value: 'easy', label: '简单' },
  { value: 'normal', label: '标准' },
  { value: 'hard', label: '困难' },
];
const RULES = [
  { value: 'arcade', label: '竞技' },
  { value: 'hardcore', label: '真实' },
];
const WEATHER = [
  { value: 'clear', label: '晴朗' },
  { value: 'overcast', label: '阴天' },
  { value: 'storm', label: '暴雨' },
  { value: 'afterrain', label: '雨后' },
];
const LIGHT = [
  { value: 'night', label: '夜晚' },
  { value: 'day', label: '白天' },
  { value: 'dusk', label: '黄昏' },
];
const TEAM = [...battleTeamSizes]
  .sort((a, b) => a - b)
  .map(size => ({ value: String(size), label: size + ' v ' + size }));
const TIME = battleTimes.map(option => ({
  value: option.value,
  label: option.value === 'none' ? '不限时' : option.value + ' 分钟',
}));

const MISSIONS = [
  {
    id: 'extraction', name: '码头撤离',
    mode: 'mission', battleType: 'tdm',
    fields: ['difficulty', 'rules', 'cheat', 'weather', 'light', 'team', 'time'],
    defaults: { difficulty: 'normal', rules: 'arcade', cheat: '0', weather: 'storm', light: 'night', team: '6', time: '8' },
    tag: '终端 · 警报 · 守点',
    brief: '潜入北码头集装箱区，夺取终端数据并守住撤离点。',
    deployLabel: '准备部署',
  },
  {
    id: 'hardpoint', name: '热点争夺',
    mode: 'battle', battleType: 'hardpoint',
    fields: ['difficulty', 'rules', 'cheat', 'weather', 'light', 'team', 'time', 'goal'],
    defaults: { difficulty: 'normal', rules: 'arcade', cheat: '0', weather: 'clear', light: 'day', team: '6', time: 'none', goal: '90' },
    tag: sectors.length+' 个据点轮换',
    brief: '在港区据点之间轮换推进，控制热点区域并压制敌方增援。',
    deployLabel: '准备部署',
  },
  {
    id: 'demolition', name: '港区爆破',
    mode: 'battle', battleType: 'demolition',
    fields: ['difficulty', 'rules', 'cheat', 'weather', 'light', 'team', 'format'],
    defaults: { format:'casual', difficulty:'normal', rules:'arcade', cheat:'0', weather:'clear', light:'day', team:'5' },
    tag: '双点攻防',
    brief: '进攻方安装炸弹，防守方拆除。每局一次生命。',
    deployLabel: '准备部署',
  },
  {
    id: 'tdm', name: '团队竞技',
    mode: 'battle', battleType: 'tdm',
    fields: ['difficulty', 'rules', 'cheat', 'weather', 'light', 'team', 'time', 'goal'],
    defaults: { difficulty: 'normal', rules: 'arcade', cheat: '0', weather: 'clear', light: 'day', team: '6', time: 'none', goal: '100' },
    tag: '6 v 6 · 100 击杀',
    brief: '以小队为单位正面交火，率先达到目标击杀数的队伍获胜。',
    deployLabel: '准备部署',
  },
  {
    id: 'livefire', name: '60 秒训练',
    mode: 'training', battleType: 'tdm',
    fields: ['difficulty', 'cheat', 'weather', 'light'],
    defaults: { difficulty: 'normal', cheat: '0', weather: 'clear', light: 'day' },
    tag: '悬浮靶 · 枪法',
    brief: '在 60 秒内尽可能命中悬浮靶，保持枪法与节奏。',
    deployLabel: '准备部署',
  },
];

for(const [id,op] of Object.entries(operations)){
  MISSIONS.push({id,name:op.label,mode:'battle',battleType:id,fields:['difficulty','rules','cheat','weather','light',...(id==='chapter'?[]:['team'])],
    defaults:{difficulty:'normal',rules:'arcade',cheat:'0',weather:'clear',light:'dusk',team:'3'},tag:op.label,brief:op.hint,deployLabel:'准备部署'});
}
for(const mission of MISSIONS){
  if(mission.mode==='battle'&&mission.id!=='demolition'){
    mission.fields.unshift('sector');mission.defaults.sector=['chapter','survival'].includes(mission.id)?'depot':'yard';
  }
  if(mission.mode==='mission')mission.fields=mission.fields.filter(k=>!['team','time'].includes(k));
}
MISSIONS.unshift(...MISSIONS.splice(MISSIONS.findIndex(m=>m.id==='demolition'),1));
function missionById(id) {
  return MISSIONS.find(mission => mission.id === id) ?? null;
}
function settingKey(field) {
  if (field === 'team') return 'battleSize';
  if (field === 'time') return 'battleTime';
  if (field === 'goal') return 'battleGoal';
  return field;
}
function goalOptions(mission) {
  const list = battleGoals[mission.battleType] ?? battleGoals.tdm;
  return list.map(option => ({
    value: option.value,
    label: option.value === 'none' ? '不限' : option.label.replace(/^得 /, ''),
  }));
}
function fieldDefinition(field, mission) {
  switch (field) {
    case 'sector':return {cn:'地图',label:'地图',options:Object.entries(areas).map(([value,label])=>({value,label}))};
    case 'format': return {cn:'赛制',label:'赛制',options:[{value:'casual',label:'休闲 · 七局四胜'},{value:'classic',label:'经典 · 十三局七胜'}]};
    case 'difficulty': return { cn: '难度', label: '难度', options: mission.id==='demolition'?[...DIFFICULTY,{value:'expert',label:'专家'}]:DIFFICULTY };
    case 'rules': return { cn: '规则', label: '规则', options: RULES };
    case 'cheat': return { cn: '作弊', label: '作弊模式', options: cheatMasterOptions };
    case 'weather': return { cn: '天气', label: '天气', options: WEATHER };
    case 'light': return { cn: '光线', label: '光线', options: LIGHT };
    case 'team': return { cn: '队伍', label: '队伍', options: TEAM };
    case 'time': return { cn: '时长', label: '时长', options: TIME };
    case 'goal': return {
      cn: mission.id === 'hardpoint' ? '目标得分' : '目标击杀',
      label: mission.id === 'hardpoint' ? '目标得分' : '目标击杀',
      options: goalOptions(mission),
    };
    default: return { cn: field, label: field, options: [] };
  }
}
function labelFor(field, value, mission) {
  return fieldDefinition(field, mission).options.find(option => option.value === String(value))?.label ?? String(value);
}

function readModeStore() {
  try {
    const stored = JSON.parse(localStorage.getItem(MODE_STORE));
    return stored && typeof stored === 'object' ? stored : {};
  } catch {
    return {};
  }
}
function normalizeObjectives(mission, config) {
  if (!mission.fields.includes('goal') || !mission.fields.includes('time')) return config;
  if (config.goal !== 'none' && config.time !== 'none') config.time = 'none';
  else if (config.goal === 'none' && config.time === 'none') config.goal = mission.defaults.goal;
  return config;
}
function sanitizeConfig(mission, source) {
  const config = { ...mission.defaults };
  for (const field of mission.fields) {
    const definition = fieldDefinition(field, mission);
    const value = String(source?.[field] ?? '');
    if (definition.options.some(option => option.value === value)) config[field] = value;
  }
  return normalizeObjectives(mission, config);
}

const storedModes = readModeStore();
const configs = {};
for (const mission of MISSIONS) {
  configs[mission.id] = sanitizeConfig(mission, { ...mission.defaults, ...(storedModes[mission.id] ?? {}) });
}

function missionFromSettings() {
  const mode = settings.get('mode');
  if (mode === 'mission') return 'extraction';
  if (mode === 'training') return 'livefire';
  if (mode === 'battle') return settings.get('battleType');
  return null;
}
function fallbackMissionId() {
  return 'demolition';
}
let currentId = query.has('mode')
  ? (missionFromSettings() ?? fallbackMissionId())
  : (missionById(localStorage.getItem(LAST_MISSION))?.id ?? fallbackMissionId());
let currentMission = missionById(currentId);
let builtForMission = null;
let view = 'home';

function applySettingsToConfig(mission) {
  for (const field of mission.fields) {
    const value = String(settings.get(settingKey(field)) ?? '');
    if (fieldDefinition(field, mission).options.some(option => option.value === value)) {
      configs[mission.id][field] = value;
    }
  }
  normalizeObjectives(mission, configs[mission.id]);
}
if (query.has('mode')) applySettingsToConfig(currentMission);

function saveModeStore() {
  try { localStorage.setItem(MODE_STORE, JSON.stringify(configs)); } catch { /* settings still work in URL */ }
  try { localStorage.setItem(LAST_MISSION, currentId); } catch { /* non-persistent session */ }
}
function syncConfigToSettings(mission) {
  for (const field of mission.fields) settings.set(settingKey(field), configs[mission.id][field]);
  settings.set('mode', mission.mode);
  settings.set('battleType', mission.battleType);
}
function commit() {
  saveSettings(settings);
  saveModeStore();
  history.replaceState(history.state, '', pageUrl('.', settings));
}
function updateScene() {
  shell.dataset.light = settings.get('light');
  shell.dataset.weather = settings.get('weather');
  form.elements.mode.value = currentMission.mode;
  form.elements.battleType.value = currentMission.battleType;
}
function weatherLine() {
  if(settings.get('weather')==='overcast')return '云层低垂，港区风力增强。';
  if(settings.get('weather')==='afterrain')return '雨势已停，阴影下仍有积水。';
  const night = settings.get('light') === 'night';
  const storm = settings.get('weather') === 'storm';
  if (settings.get('light') === 'dusk') return storm ? '黄昏暴雨，码头灯光已亮起。' : '日落西岸，留意低角度阳光和长阴影。';
  if (night && storm) return '夜间暴雨，能见度极低，注意货轮探照灯与积水。';
  if (night) return '夜间行动，能见度低，注意货轮探照灯。';
  if (storm) return '日间暴雨，视线受阻，注意积水与掩体。';
  return '日间行动，光照充足，注意开阔地带。';
}

/* ---------- home ---------- */
function renderMissions() {
  if (!missionList) return;
  missionList.innerHTML = MISSIONS.map((mission,i) =>
    '<button type="button" class="mission" data-mission="' + mission.id + '" aria-pressed="false">' +
      icon(i)+'<span class="m-title">' + mission.name + '</span>' +
      '<img alt="" src="/'+cover(mission)+'">' +
      '<span class="m-arrow">›</span>' +
    '</button>'
  ).join('');
}
function markActiveMission() {
  for (const button of missionList.querySelectorAll('.mission')) {
    const on = button.dataset.mission === currentId;
    button.classList.toggle('is-active', on);
    button.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
}
function primaryName() {
  return gearName(settings.get('primary'));
}
function renderDockMeta() {
  const mission = currentMission;
  const meta = document.querySelector('#dockMeta');
  if (!meta) return;
  const pieces = mission.fields
    .filter(field => field !== 'cheat' || configs[mission.id].cheat === '1')
    .map(field => {
      const value = configs[mission.id][field];
      return '<button type="button" class="meta-item" data-config aria-haspopup="dialog" aria-controls="deployConfig" aria-expanded="false">' +
        fieldDefinition(field, mission).cn + ' <b>' + labelFor(field, value, mission) + '</b></button>';
    });
  if(mission.id!=='demolition')pieces.push('<button type="button" class="meta-item" data-nav="loadout">主武器 <b id="dockPrimary">' + primaryName() + '</b></button>');
  meta.innerHTML = pieces.join('');
}
function configGroupMarkup(field, mission) {
  const definition = fieldDefinition(field, mission);
  const options = definition.options.map(option =>
    '<button type="button" data-value="' + option.value + '" aria-pressed="false">' + option.label + '</button>'
  ).join('');
  if (field !== 'cheat') {
    return '<div class="dc-group" data-group="' + field + '">' +
      '<label>'+icon(({sector:7,weather:5,light:4,difficulty:9,rules:11,team:6,time:0,format:12,goal:8})[field]??0) + definition.label + '</label>' +
      '<div class="dc-opts" data-field="' + field + '">' + options + '</div></div>';
  }
  const rows = cheatToggleOptions.map(option => {
    const toggles = '<div class="dc-opts dc-opts-compact" data-cheat-key="' + option.key + '">' +
      '<button type="button" data-cheat-value="1" aria-pressed="false">开启</button>' +
      '<button type="button" data-cheat-value="0" aria-pressed="false">关闭</button>' +
      '</div>';
    const scales = option.key === 'cheatDamage'
      ? '<div class="dc-opts dc-opts-compact dc-cheat-scale" data-cheat-key="cheatDamageScale">' +
        cheatDamageScales.map(value =>
          '<button type="button" data-cheat-value="' + value + '" aria-pressed="false">' + value + '×</button>'
        ).join('') + '</div>'
      : '';
    return '<div class="dc-cheat-row">' +
      '<span class="dc-cheat-name">' + option.label + '<small>' + option.note + '</small></span>' +
      toggles + scales + '</div>';
  }).join('');
  return '<div class="dc-group dc-cheat" data-group="cheat">' +
    '<label>'+icon(({sector:7,weather:5,light:4,difficulty:9,rules:11,team:6,time:0,format:12,goal:8})[field]??0) + definition.label + '<small class="dc-cheat-note">仅玩家生效</small></label>' +
    '<div class="dc-opts" data-field="cheat">' + options + '</div>' +
    '<div class="dc-cheat-panel" data-cheat-panel>' + rows + '</div>' +
    '</div>';
}
function buildConfigPanel() {
  const body = panel.querySelector('.dc-body');
  const mission = currentMission;
  body.innerHTML = mission.fields.map(field => configGroupMarkup(field, mission)).join('');
  builtForMission = mission.id;
}
function syncCheatOptions() {
  const masterOn = settings.get('cheat') === '1';
  const cheatPanel = panel.querySelector('[data-cheat-panel]');
  if (!cheatPanel) return;
  cheatPanel.classList.toggle('is-off', !masterOn);
  cheatPanel.setAttribute('aria-disabled', masterOn ? 'false' : 'true');
  for (const group of cheatPanel.querySelectorAll('.dc-opts[data-cheat-key]')) {
    const key = group.dataset.cheatKey;
    const current = settings.get(key) ?? cheatDefaults[key];
    const scaleLocked = key === 'cheatDamageScale' && settings.get('cheatDamage') !== '1';
    for (const button of group.querySelectorAll('button')) {
      const on = button.dataset.cheatValue === current;
      button.classList.toggle('is-active', on);
      button.setAttribute('aria-pressed', on ? 'true' : 'false');
      button.disabled = !masterOn || scaleLocked;
    }
  }
}
function syncConfigPanel() {
  const mission = currentMission;
  if (builtForMission !== mission.id) buildConfigPanel();
  const cfg = configs[mission.id];
  for (const group of panel.querySelectorAll('.dc-opts')) {
    if (group.dataset.cheatKey) continue;
    const field = group.dataset.field;
    for (const button of group.querySelectorAll('button')) {
      const on = button.dataset.value === cfg[field];
      button.classList.toggle('is-active', on);
      button.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }
  syncCheatOptions();
  const summary = [];
  for (const field of mission.fields) {
    const definition = fieldDefinition(field, mission);
    const value = labelFor(field, cfg[field], mission);
    if (field === 'goal') summary.push('目标 ' + value);
    else if (field === 'team') summary.push(value);
    else if (field === 'time') summary.push(value);
    else if (field === 'difficulty' || field === 'rules') summary.push(value);
    else if (field === 'cheat') {
      if (cfg.cheat === '1') summary.push('作弊');
    }
    else if (field === 'light') summary.push(value + (mission.fields.includes('weather') ? ' / ' + labelFor('weather', cfg.weather, mission) : ''));
    else if (field === 'weather') continue;
    else summary.push(value);
  }
  document.querySelector('#dcSummary').textContent = summary.join(' · ');
}
function cover(m){
  return 'operations/'+m.id+'.webp';
}
function renderHome() {
  const c=career(),id=currentId,mode=c.modes[id];
  const rows=currentMission.mode==='battle'?recentBattles(32).filter(r=>r.rule===id):sessions().filter(r=>r.rule===id).reverse();
  const best=mode?.best??(currentMission.mode==='battle'?0:id==='livefire'?Number(read('personalBest',0)):profileSummary().missionBest);
  const map=id==='livefire'?'悬浮靶场':id==='demolition'?'港区双点':id==='extraction'?'北码头':areas[configs[id].sector];
  const challenge=id==='livefire'?'今日目标 · 命中 '+(dailyTarget())+' 次':id==='extraction'?'回收物资并撤离':id==='hardpoint'?'控制热点 15 秒':id==='demolition'?'获得回合最佳':id==='tdm'?'单局取得 5 次击杀':currentMission.tag;
  document.querySelector('#intel').innerHTML='<img src="/'+cover(currentMission)+'" alt=""><h3>'+map+'</h3><p>'+currentMission.brief+'</p><strong>'+challenge+'</strong><p>最佳得分　'+(Number(best)||'—')+'<br>近期　'+(rows.slice(0,4).map(r=>Number(r.score)||0).join('　')||'暂无记录')+'</p>';
  shell.dataset.operation=id;
  const mission = currentMission;
  const preview=document.querySelector('.stage-bg');
  preview.style.backgroundImage='url(/'+cover(mission)+')';
  panel.style.setProperty('--preview','url(/'+cover(mission)+')');
  document.querySelector('#dockTitle').textContent = mission.name;
  document.querySelector('#briefLead').textContent = mission.brief;
  document.querySelector('#briefLine').textContent = weatherLine();
  document.querySelector('#deployLabel').textContent = mission.deployLabel;
  renderDockMeta();
  syncConfigPanel();
  updateScene();
  if (panel.classList.contains('open')) setConfig(true);
}
function setConfig(open) {
  if (!panel) return;
  panel.classList.toggle('open', open);
  panel.setAttribute('aria-hidden', open ? 'false' : 'true');
  document.body.classList.toggle('config-open', open);
  for (const button of document.querySelectorAll('[data-config]')) {
    button.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
}
function selectMission(id, options = {}) {
  const mission = missionById(id);
  if (!mission) return;
  currentId = mission.id;
  currentMission = mission;
  syncConfigToSettings(mission);
  configs[mission.id] = sanitizeConfig(mission, configs[mission.id]);
  markActiveMission();
  renderHome();
  syncFormControls();
  if (options.close !== false) setConfig(false);
  commit();
  renderProfile();
}
function show(next, focus = true) {
  if (!['home', 'loadout', 'records', 'graphics','crew','contracts'].includes(next)) return;
  view = next;
  for (const section of document.querySelectorAll('.launcher-view')) {
    section.hidden = section.dataset.page !== next;
  }
  for (const tab of document.querySelectorAll('.tab[data-nav]')) {
    tab.classList.toggle('is-active', tab.dataset.nav === next);
  }
  shell.dataset.view = next;
  setConfig(false);
  if (next === 'records'||next==='contracts') renderRecords();
  if(next==='crew')renderCrew();
  if (next === 'loadout') openLocker();
  if (next === 'graphics') {
    syncFormControls();
    syncOutputs();
  }
  if (focus) {
    const target = document.querySelector('.launcher-view:not([hidden]) .tab.is-active, .launcher-view:not([hidden]) [data-nav="' + next + '"], .launcher-view:not([hidden]) button, .launcher-view:not([hidden]) input:checked');
    target?.focus?.({ preventScroll: true });
  }
}

/* ---------- profile ---------- */
function renderProfile() {
  const summary = profileSummary();
  const equipped=earnedCards(summary).find(c=>c.unlocked&&c.id===read('card','base'));
  document.querySelector('.topbar .player').dataset.card=equipped?.id||'base';
  const percent = (summary.progress * 100).toFixed(1);
  document.querySelector('#topLevel').textContent = 'LV ' + summary.level;
  document.querySelector('#topXpBar').style.width = percent + '%';
  document.querySelector('#profile-level').textContent = 'LV ' + summary.level;
  document.querySelector('#profile-xp-bar').style.width = percent + '%';
  document.querySelector('#profile-xp-label').textContent =
    (summary.xp - summary.floor) + ' / ' + (summary.next - summary.floor) + ' XP';
  document.querySelector('#profile-xp-pct').textContent = Math.round(summary.progress * 100) + '%';
  document.querySelector('#profile-wins').textContent = summary.missionWins + summary.battleWins;
  document.querySelector('#profile-kills').textContent = summary.battleKills;
  document.querySelector('#profile-kd').textContent = summary.kd.toFixed(2);
  document.querySelector('#dossierKillsBar').style.setProperty('--v', Math.min(100, 10 + summary.battleKills * 2) + '%');
  document.querySelector('#dossierWinsBar').style.setProperty('--v', Math.min(100, 8 + (summary.missionWins + summary.battleWins) * 4) + '%');
  document.querySelector('#dossierKdBar').style.setProperty('--v', Math.min(100, summary.kd * 35) + '%');

  const recent = document.querySelector('#dossierRecent');
  const battles = recentBattles(3);
  recent.replaceChildren();
  if (!battles.length) {
    const row = document.createElement('div');
    const label = document.createElement('span');
    label.textContent = '暂无对局记录';
    const value = document.createElement('b');
    value.textContent = '—';
    row.append(label, value);
    recent.append(row);
  } else {
    for (const record of battles) {
      const row = document.createElement('div');
      const label = document.createElement('span');
      label.textContent = (battleTypes[record.rule]?.label??'竞技') + ' · ' + (record.scores?.blue ?? 0) + ' : ' + (record.scores?.red ?? 0);
      const value = document.createElement('b');
      value.className = record.outcome === 'blue' ? 'win' : '';
      value.textContent = record.outcome === 'blue' ? '胜利' : record.outcome === 'red' ? '失败' : '平局';
      row.append(label, value);
      recent.append(row);
    }
  }

  const select = form.elements.namedItem('crosshair');
  if (select?.options) {
    for (const option of select.options) {
      const unlocked = unlockedCrosshair(option.value, summary.level);
      option.disabled = !unlocked;
      option.textContent = crosshairColors[option.value].label + (unlocked ? '' : ' · LV ' + (levelColors[option.value] ?? 1));
    }
    if (!unlockedCrosshair(select.value, summary.level)) {
      select.value = 'white';
      settings.set('crosshair', 'white');
    }
  }
  syncOutputs();
}

/* ---------- records ---------- */
function renderRecords() {
  const summary = profileSummary();
  renderCareer(summary);
  const summaryBox = document.querySelector('#records-summary');
  summaryBox.replaceChildren();
  for (const [label, value] of [
    ['等级', 'LV ' + summary.level],
    ['累计 XP', summary.xp],
    ['团队对局', summary.battles],
    ['团队击杀', summary.battleKills],
    ['团队 K/D', summary.kd.toFixed(2)],
    ['撤离成功', summary.missionWins],
    ['撤离最佳', summary.missionBest],
  ]) {
    const tile = document.createElement('div');
    const small = document.createElement('small');
    const strong = document.createElement('b');
    small.textContent = label;
    strong.textContent = String(value);
    tile.append(small, strong);
    summaryBox.append(tile);
  }

  const contracts = document.querySelector('#contracts');
  contracts.replaceChildren();
  const heading = document.createElement('h3');
  heading.textContent = '行动合约';
  contracts.append(heading);
  const event=weekly(),weekRow=document.createElement('div');
  weekRow.className='contract-row';
  const description=document.createElement('span'),enter=document.createElement('button');
  description.textContent='本周挑战 · '+event.label+'　赢得一局团队竞技';
  enter.textContent=career().weekly===event.stamp?'已完成 · 再战':'进入挑战';
  enter.type='button';
  enter.onclick=()=>{
    const url=pageUrl('./play.html',settings);
    for(const [k,v] of Object.entries({mode:'battle',battleType:'tdm',battleSize:'6',battleGoal:'50',
      battleTime:'none',cheat:'0',weekly:event.id,sector:configs.tdm.sector}))url.searchParams.set(k,v);
    location.assign(url);
  };
  weekRow.append(icon(8),description,enter);
  contracts.append(weekRow);
  for (const contract of contractState(summary)) {
    const row = document.createElement('div');
    row.className = 'contract-row';
    const copy = document.createElement('div');
    const label = document.createElement('span');
    label.textContent = contract.label+'　+'+contract.reward+' XP';
    const bar = document.createElement('i');
    const fill = document.createElement('b');
    fill.style.width = (contract.progress / contract.target * 100).toFixed(0) + '%';
    bar.append(fill);
    copy.append(label, bar);
    const action = document.createElement('button');
    action.type = 'button';
    if (contract.claimed) {
      action.textContent = '已领取';
      action.disabled = true;
    } else if (contract.complete) {
      action.textContent = '领取 +' + contract.reward + ' XP';
      action.addEventListener('click', () => {
        cue(claimContract(contract.id)?'confirm':'error');
        renderProfile();
        renderRecords();
      });
    } else {
      action.textContent = contract.progress + ' / ' + contract.target;
      action.disabled = true;
    }
    row.innerHTML=icon(({kills:3,wins:9,extract:7,drill:4,weekly:8,veteran:14})[contract.id]);
    row.append(copy, action);
    contracts.append(row);
  }

  const battles = document.querySelector('#recent-battles');
  battles.replaceChildren();
  const battleHeading = document.createElement('h3');
  battleHeading.textContent = '最近对局';
  battles.append(battleHeading);
  const recent = recentBattles(8);
  if (!recent.length) {
    const empty = document.createElement('p');
    empty.className = 'records-empty';
    empty.textContent = '还没有团队竞技记录。';
    battles.append(empty);
  } else {
    for (const record of recent) {
      const row = document.createElement('div');
      row.className = 'record-row';
      const result = document.createElement('b');
      result.className = record.outcome === 'blue' ? 'win' : record.outcome === 'red' ? 'loss' : '';
      result.textContent = record.outcome === 'blue' ? '胜' : record.outcome === 'red' ? '负' : '平';
      const detail = document.createElement('span');
      const when = record.at ? new Date(record.at).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' }) + ' · ' : '';
      detail.textContent = when + (battleTypes[record.rule]?.label??'竞技') + ' · '
        + record.scores.blue + ':' + record.scores.red + ' · '
        + record.kills + '/' + record.deaths + '/' + record.assists
        + ' · ' + Math.round(record.duration) + ' 秒';
      row.append(result, detail);
      const extra=document.createElement('details');
      const title=document.createElement('summary');title.textContent='详情';
      const contribution=record.rule==='demolition'?'安装 '+(record.plants||0)+' · 拆除 '+(record.defuses||0)+' · 回合最佳 '+(record.mvps||0)
        :record.rule==='survival'?'通过 '+record.scores.blue+' 波'
        :record.rule==='tdm'?'最长连杀 '+record.bestStreak:'控制 '+Math.round(record.holdSeconds||0)+' 秒';
      extra.append(title,(areas[record.area]??(record.area==='port'?'港区双点':'港区'))+' · '+Math.round(record.score)+' 分 · 排名 '+(record.rank||'—')+' · '+contribution);
      for(const r of record.rounds||[]){
        const p=document.createElement('p');p.textContent=(r.team==='blue'?'胜':'负')+' · '+r.reason+' · MVP '+r.mvp;extra.append(p);
      }
      if(record.honors?.length)extra.append('　'+record.honors.join(' / '));
      row.append(extra);
      battles.append(row);
    }
  }

  const missions = document.querySelector('#mission-records');
  missions.replaceChildren();
  const missionHeading = document.createElement('h3');
  missionHeading.textContent = '撤离记录';
  missions.append(missionHeading);
  const saved = missionRecord();
  for (const [key, label] of [['easy', '简单'], ['normal', '标准'], ['hard', '困难']]) {
    const record = saved[key];
    const row = document.createElement('div');
    row.className = 'record-row';
    const result = document.createElement('b');
    result.textContent = label;
    const detail = document.createElement('span');
    detail.textContent = record
      ? '最佳 ' + record.best + ' · XP ' + record.xp + ' · 撤离 ' + record.wins + ' 次'
      : '暂无记录';
    row.append(result, detail);
    missions.append(row);
  }
}

/* ---------- armory ---------- */

const openLocker=setupLocker(document.querySelector('#locker'),settings,()=>{commit();renderHome();show('home')});
/* ---------- settings form ---------- */
function syncFormControls() {
  for (const control of form.elements) {
    if (!control.name || !settings.has(control.name)) continue;
    if (control.type === 'radio') control.checked = control.value === settings.get(control.name);
    else control.value = settings.get(control.name);
  }

}
function syncOutputs() {
  for (const field of gameplayFields) {
    const input = form.elements.namedItem(field.key);
    const output = input?.closest('.setting-row')?.querySelector('output');
    if (input && output) output.textContent = formatField(field, input.value);
  }
  shell.style.setProperty('--ui-zoom',form.elements.uiScale.value);
  const color = form.elements.namedItem('crosshair');
  const example=document.querySelector('#sight-preview');
  if(example){example.style.color=crosshairColors[color.value]?.value;example.style.fontSize=36*Number(form.elements.crosshairScale.value)+'px'}
  const colorOutput = color?.closest('.setting-row')?.querySelector('output');
  if (color && colorOutput) colorOutput.textContent = crosshairColors[color.value]?.label ?? '';
}
function syncFromControls() {
  for (const control of form.elements) {
    if (!control.name) continue;
    if (control.type === 'radio' && !control.checked) continue;
    if (control.type === 'submit' || control.type === 'button') continue;
    settings.set(control.name, control.value);
  }
  configs[currentId].light = settings.get('light');
  configs[currentId].weather = settings.get('weather');
  shell.dataset.light = settings.get('light');
  shell.dataset.weather = settings.get('weather');
  saveSettings(settings);
  saveModeStore();
  history.replaceState(history.state, '', pageUrl('.', settings));
  syncOutputs();
  renderHome();
}
function applyConfig(field, value) {
  if (!currentMission.fields.includes(field)) return;
  const config = configs[currentId];
  config[field] = value;
  // Score/time are mutually exclusive: one active objective wins, the other becomes 不限.
  if (field === 'goal') {
    if (value !== 'none') config.time = 'none';
    else if (config.time === 'none') config.goal = currentMission.defaults.goal;
  } else if (field === 'time') {
    if (value !== 'none') config.goal = 'none';
    else if (config.goal === 'none') config.goal = currentMission.defaults.goal;
  }
  normalizeObjectives(currentMission, config);
  syncConfigToSettings(currentMission);
  commit();
  syncConfigPanel();
  renderHome();
  syncFormControls();
  renderProfile();
}
function applyCheatOption(key, value) {
  settings.set(key, value);
  commit();
  syncConfigPanel();
  renderHome();
  syncFormControls();
}

initInterface();
interfacePanel(document.querySelector('.settings-card'));
setupSettings();
/* ---------- wiring ---------- */
syncConfigToSettings(currentMission);
saveSettings(settings);
saveModeStore();
renderMissions();
markActiveMission();
syncFormControls();
syncOutputs();
renderProfile();
renderHome();
show('home', false);
saveModeStore();

form.addEventListener('change', () => {
  syncFromControls();
  if (view === 'graphics') syncOutputs();
});
form.addEventListener('input', event => {
  if (event.target.matches('input[type="range"]')) syncOutputs();
});
form.addEventListener('submit', event => {
  event.preventDefault();
  syncConfigToSettings(currentMission);
  saveSettings(settings);
  saveModeStore();
  location.assign(pageUrl('./play.html', settings));
});


document.querySelector('#dcClose')?.addEventListener('click', () => setConfig(false));
document.querySelector('#dcDone')?.addEventListener('click', () => setConfig(false));
document.querySelector('#dcReset')?.addEventListener('click', () => {
  configs[currentId] = { ...currentMission.defaults };
  for (const [key, value] of Object.entries(cheatDefaults)) {
    if (key !== 'cheat') settings.set(key, value);
  }
  syncConfigToSettings(currentMission);
  commit();
  syncConfigPanel();
  renderHome();
  syncFormControls();
});
panel?.addEventListener('click', event => {
  const cheatOption = event.target.closest('.dc-opts[data-cheat-key] button');
  if (cheatOption) {
    applyCheatOption(cheatOption.parentElement.dataset.cheatKey, cheatOption.dataset.cheatValue);
    return;
  }
  const option = event.target.closest('.dc-opts button');
  if (option) {
    applyConfig(option.parentElement.dataset.field, option.dataset.value);
    return;
  }
  if (event.target.closest('#dcReset')) return;
});
document.addEventListener('click', event => {
  const nav = event.target.closest('[data-nav]');
  if (nav) {
    show(nav.dataset.nav);
    return;
  }
  const missionButton = event.target.closest('[data-mission]');
  if (missionButton) {
    selectMission(missionButton.dataset.mission);
    return;
  }
  const configTrigger = event.target.closest('[data-config]');
  if (configTrigger) {
    setConfig(!panel.classList.contains('open'));
    return;
  }
  if (!panel.classList.contains('open')) return;
  if (panel.contains(event.target)) return;
  setConfig(false);
});
window.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    if (panel.classList.contains('open')) setConfig(false);
    else if (view !== 'home') show('home');
    return;
  }
  if (event.key === ' ' && view === 'home' && !panel.classList.contains('open')) {
    const target = event.target;
    const onControl = target instanceof Element && target.closest('button, input, select, a, summary');
    if (!onControl) {
      event.preventDefault();
      form.requestSubmit();
    }
  }
});

/* parallax, kept subtle and disabled for reduced motion */
if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  let targetX = 0, targetY = 0, curX = 0, curY = 0;
  window.addEventListener('pointermove', event => {
    targetX = -(event.clientX / window.innerWidth - 0.5) * 20;
    targetY = -(event.clientY / window.innerHeight - 0.5) * 14;
  });
  const parallax = () => {
    curX += (targetX - curX) * 0.06;
    curY += (targetY - curY) * 0.06;
    document.documentElement.style.setProperty('--mx', curX.toFixed(2) + 'px');
    document.documentElement.style.setProperty('--my', curY.toFixed(2) + 'px');
    requestAnimationFrame(parallax);
  };
  requestAnimationFrame(parallax);
}
function setupSettings(){
  const panel=document.querySelector('#gameplay-settings');
  panel.insertAdjacentHTML('beforeend','<div id="sight-preview">＋</div><details><summary>键位绑定</summary><div id="bindings"></div></details>');
  const binds=readKeybinds(), box=document.querySelector('#bindings');
  const paint=()=>box.innerHTML=keybindActions.map(a=>'<button type="button" data-bind="'+a.key+'">'+a.label+'　'+(keyLabel(binds[a.key])||'未绑定')+'</button>').join('');
  paint();
  let pending;
  box.onclick=e=>{if(e.target.dataset.bind){paint();pending=e.target.dataset.bind;box.querySelector('[data-bind='+pending+']').textContent='按键 · Esc 取消'}};
  window.addEventListener('keydown',e=>{
    if(!pending||view!=='graphics')return;
    e.preventDefault();e.stopImmediatePropagation();
    if(assignKeybind(binds,pending,e.code))saveKeybinds(binds);
    pending=null;paint();
  },true);
}
function renderCrew(){
  const c=career();
  document.querySelector('#crew').innerHTML='<h2>蓝队干员</h2><div>'+Array.from({length:11},(_,i)=>{
    const id=i+1,a=identity(id),r=c.crew[id];
    return '<article><img src="'+portrait(id)+'"><h3>'+callSign(id)+'</h3><strong>'+a.role+' · '+a.style+'</strong><p>协同 '+(r?.games||0)+' 场　击杀 '+(r?.kills||0)+'</p></article>';
  }).join('')+'</div>';
}
function renderCareer(s){
  const c=career(),rows=[...recentBattles(32),...sessions()].sort((a,b)=>b.at-a.at).slice(0,14);
  const host=document.querySelector('#career'), max=Math.max(1,...rows.map(r=>r.score||0));
  const rank=['列兵','下士','中士','上士','少尉'][Math.min(4,Math.floor(s.level/3))];
  host.innerHTML='<section><img src="'+portrait(0)+'"><h2>ROOK-07　'+rank+'</h2><p>'+(s.battleWins>=10?'港区精英':s.missionWins?'归航者':'新兵')+'</p></section><section><h3>近期得分</h3><div class="trend">'+rows.reverse().map(r=>'<i title="'+(battleTypes[r.rule]?.label??(r.rule==='livefire'?'训练':'撤离'))+' '+Number(r.score)+'" style="height:'+Math.max(4,r.score/max*100)+'%"></i>').join('')+'</div></section><section><h3>荣誉墙</h3><div id="medals"></div></section>';
  const cards=document.createElement('div');
  cards.className='profile-cards';
  const ladder=document.createElement('p');
  ladder.textContent='单机段位 · '+rankName(c.rating)+' · '+(c.rating||0)+' 分';
  ladder.title='竞技模式每 100 分晋级，胜场按难度获得 10–28 分，失败扣 10 分，平局不变。辅助模式不计分。';
  host.firstChild.append(ladder);
  const history=recentBattles(32);
  host.append(reviewPanel(history,history[0]?.area??configs.tdm.sector));
  host.firstChild.append(cards);
  function redraw(){
    const current=document.querySelector('.topbar .player').dataset.card;
    host.firstChild.dataset.card=current;
    cards.replaceChildren();
    for(const card of earnedCards(s)){
      const b=document.createElement('button');
      b.type='button';b.textContent=card.name;b.dataset.card=card.id;
      b.setAttribute('aria-pressed',String(current===card.id));
      b.title=card.unlocked?'装备名片 · '+card.name:card.requirement;
      b.disabled=!card.unlocked;
      b.onclick=()=>{if(store('card',card.id)){renderProfile();redraw();cue('confirm')}else cue('error')};
      cards.append(b);
    }
  }
  redraw();
  const wall=host.querySelector('#medals');
  for(const [key,n] of Object.entries(c.medals)){
    const b=document.createElement('span');b.innerHTML=icon([...key].reduce((a,v)=>a+v.charCodeAt(0),0));b.append(key+' ×'+n);wall.append(b);
  }
  if(!wall.childElementCount)wall.textContent='首次击杀、复仇与连杀可获得勋章';
  if(readLastReplay()){
    const btn=document.createElement('button');btn.type='button';btn.textContent='观看最近战术回放';
    btn.onclick=()=>{const url=pageUrl('./play.html',settings);url.searchParams.set('mode','battle');url.searchParams.set('archive','1');location.assign(url)};
    host.firstChild.append(btn);
  }
  for(const [key,v] of Object.entries(c.modes)){
    const p=document.createElement('p');p.textContent=(battleTypes[key]?.label||'团队')+'　'+v.count+' 场 / '+v.wins+' 胜　最高 '+v.best;host.children[1].append(p);
  }
  const training=sessions().filter(r=>r.rule==='livefire').slice(-5);
  if(training.length){const p=document.createElement('p');p.textContent='训练　'+training.map(r=>r.score+' '+r.grade).join(' → ');host.children[1].append(p)}
}
