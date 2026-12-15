import './style.css';
import './launcher-redesign.css';
import { pageUrl, readSettings, saveSettings } from './launch-settings.js';
import { missionRecord } from './local-records.js';
import { battleTeamSizes, battleGoals, battleTimes } from './battle-rules.js';
import { gameplayFields, formatField, crosshairColors } from './game-settings.js';
import {
  cheatDamageScales, cheatDefaults, cheatMasterOptions, cheatToggleOptions
} from './cheat-mode.js';
import {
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
  { value: 'storm', label: '暴雨' },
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

const PRIMARY = {
  carbine: { name: 'AX 卡宾枪', meta: '30 发 · 自动 · 5.56 × 45 MM' },
  m4a1: { name: 'M4A1', meta: '30 发 · 自动 · 5.56 × 45 MM' },
  l96: { name: 'AWM 狙击步枪', meta: '5 发 · 栓动 · 7.62 × 51 MM' },
  shotgun: { name: '霰弹枪', meta: '6 发 · 8 弹丸 · 12 Gauge' },
  smg: { name: '冲锋枪', meta: '30 发 · 高射速 · 9 × 19 MM' },
  gatling: { name: 'M134 加特林', meta: '200 发 · 六管 · 7.62 × 51 MM' },
  dmr: { name: 'Mk14 EBR', meta: '20 发 · 半自动 · 7.62 × 51 MM' },
  doublebarrel: { name: '双管霰弹枪', meta: '2 发 · 12 弹丸 · 12 Gauge' },
  lmg: { name: 'M249 SAW', meta: '100 发 · 弹链 · 5.56 × 45 MM' },
  rpg: { name: 'RPG-7 火箭筒', meta: '1 发 · 火箭推进 · 40 MM' },
};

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
    tag: '4 个据点轮换',
    brief: '在港区据点之间轮换推进，控制热点区域并压制敌方增援。',
    deployLabel: '准备部署',
  },
  {
    id: 'demolition', name: '港区爆破',
    mode: 'battle', battleType: 'demolition',
    fields: ['difficulty', 'rules', 'cheat', 'weather', 'light', 'team', 'format'],
    defaults: { format:'casual', difficulty:'normal', rules:'arcade', cheat:'0', weather:'clear', light:'day', team:'5' },
    tag: '双点攻防',
    brief: '港区双点 · 每局一条命，休闲七局四胜，经典十三局七胜。按住互动键安装或拆除，Z 指挥队友。',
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
  return 'extraction';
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
  missionList.innerHTML = MISSIONS.map(mission =>
    '<button type="button" class="mission" data-mission="' + mission.id + '" aria-pressed="false">' +
      '<span class="m-title">' + mission.name + '</span>' +
      '<span class="m-meta">' + mission.tag + '</span>' +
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
  return PRIMARY[settings.get('primary')]?.name ?? PRIMARY.carbine.name;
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
  pieces.push('<button type="button" class="meta-item" data-nav="loadout">主武器 <b id="dockPrimary">' + primaryName() + '</b></button>');
  meta.innerHTML = pieces.join('');
}
function configGroupMarkup(field, mission) {
  const definition = fieldDefinition(field, mission);
  const options = definition.options.map(option =>
    '<button type="button" data-value="' + option.value + '" aria-pressed="false">' + option.label + '</button>'
  ).join('');
  if (field !== 'cheat') {
    return '<div class="dc-group" data-group="' + field + '">' +
      '<label>' + definition.label + '</label>' +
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
    '<label>' + definition.label + '<small class="dc-cheat-note">仅玩家生效</small></label>' +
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
function renderHome() {
  const mission = currentMission;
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
  if (!['home', 'loadout', 'records', 'graphics'].includes(next)) return;
  view = next;
  for (const section of document.querySelectorAll('.launcher-view')) {
    section.hidden = section.dataset.page !== next;
  }
  for (const tab of document.querySelectorAll('.tab[data-nav]')) {
    tab.classList.toggle('is-active', tab.dataset.nav === next);
  }
  shell.dataset.view = next;
  setConfig(false);
  if (next === 'records') renderRecords();
  if (next === 'loadout') renderArmory();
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
      label.textContent = (record.rule === 'demolition' ? '爆破' : record.rule === 'hardpoint' ? '热点' : '竞技') + ' · ' + (record.scores?.blue ?? 0) + ' : ' + (record.scores?.red ?? 0);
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
  heading.textContent = '每日合同';
  contracts.append(heading);
  for (const contract of contractState(summary)) {
    const row = document.createElement('div');
    row.className = 'contract-row';
    const copy = document.createElement('div');
    const label = document.createElement('span');
    label.textContent = contract.label;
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
        claimContract(contract.id);
        renderProfile();
        renderRecords();
      });
    } else {
      action.textContent = contract.progress + ' / ' + contract.target;
      action.disabled = true;
    }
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
      detail.textContent = when + (record.rule === 'demolition' ? '爆破' : record.rule === 'hardpoint' ? '热点' : '竞技') + ' · '
        + record.scores.blue + ':' + record.scores.red + ' · '
        + record.kills + '/' + record.deaths + '/' + record.assists
        + ' · ' + Math.round(record.duration) + ' 秒';
      row.append(result, detail);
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
function renderArmory() {
  const primary = settings.get('primary');
  const info = PRIMARY[primary] ?? PRIMARY.carbine;
  document.querySelector('#armoryName').textContent = info.name;
  document.querySelector('#armoryMeta').textContent = info.meta;
  const stock = document.querySelector('#stock-picker');
  stock.hidden = primary !== 'carbine';
  const preview = document.querySelector('#carbine-preview');
  if (preview) preview.src = './weapons/ax-' + settings.get('rifle') + '.webp';
  const model = document.querySelector('#modelLink');
  if (model) model.href = './weapon-viewer.html?weapon=' + primary;
  const dockPrimary = document.querySelector('#dockPrimary');
  if (dockPrimary) dockPrimary.textContent = info.name;
}

/* ---------- settings form ---------- */
function syncFormControls() {
  for (const control of form.elements) {
    if (!control.name || !settings.has(control.name)) continue;
    if (control.type === 'radio') control.checked = control.value === settings.get(control.name);
    else control.value = settings.get(control.name);
  }
  const preview = document.querySelector('#carbine-preview');
  if (preview) preview.src = './weapons/ax-' + settings.get('rifle') + '.webp';
  renderArmory();
}
function syncOutputs() {
  for (const field of gameplayFields) {
    const input = form.elements.namedItem(field.key);
    const output = input?.closest('.setting-row')?.querySelector('output');
    if (input && output) output.textContent = formatField(field, input.value);
  }
  const color = form.elements.namedItem('crosshair');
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
  renderArmory();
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

/* ---------- wiring ---------- */
syncConfigToSettings(currentMission);
saveSettings(settings);
saveModeStore();
renderMissions();
markActiveMission();
syncFormControls();
syncOutputs();
renderProfile();
renderArmory();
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

document.querySelector('#armoryDone')?.addEventListener('click', () => show('home'));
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
