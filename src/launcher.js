import './style.css';
import { pageUrl, readSettings, saveSettings } from './launch-settings.js';
import { missionRecord } from './local-records.js';
import { battleTeamSize, battleTeamSizes, battleGoals, battleTimes, battleTypes } from './battle-rules.js';
import { gameplayFields, formatField, crosshairColors } from './game-settings.js';
import { claimContract, contractDefs, contractState, levelColors, profileSummary, recentBattles, unlockedCrosshair } from './progression.js';

const form = document.querySelector('#launch-settings');
const shell = document.querySelector('.launch-surface');
const difficultyLabel = document.querySelector('#difficulty-label');
const rulesLabel = document.querySelector('#rules-label');
const detail = document.querySelector('#mode-detail');
const launch = document.querySelector('#launch');
const settings = readSettings();
const goalGroup = document.querySelector('#battle-goal-group');
const timeGroup = document.querySelector('#battle-time-group');
const sizeGroup = document.querySelector('#battle-size-group');

function renderChips(group, options, name) {
  group.replaceChildren();
  for (const option of options) {
    const label = document.createElement('label');
    label.className = 'seg';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = name;
    input.value = String(option.value);
    const span = document.createElement('span');
    span.textContent = option.label;
    label.append(input, span);
    group.append(label);
  }
}
function checkRadio(name, value) {
  const input = form.querySelector('input[name="' + name + '"][value="' + CSS.escape(String(value)) + '"]');
  if (input) input.checked = true;
}
function checkedRadio(name) {
  return form.querySelector('input[name="' + name + '"]:checked')?.value;
}
function firstGoalValue(type) {
  const list = battleGoals[type] ?? battleGoals.tdm;
  return (list.find((option) => option.value !== 'none') ?? list[0]).value;
}
function firstTimeValue() {
  return (battleTimes.find((option) => option.value !== 'none') ?? battleTimes[0]).value;
}
function currentType() {
  return Object.hasOwn(battleTypes, settings.get('battleType')) ? settings.get('battleType') : 'tdm';
}

function goalChipOptions(type) {
  return (battleGoals[type] ?? battleGoals.tdm).map((option) => ({
    value: option.value,
    label: option.value === 'none' ? '不限' : type === 'hardpoint' ? option.value + ' 分' : option.value,
  }));
}
function timeChipOptions() {
  return battleTimes.map((option) => ({
    value: option.value,
    label: option.value === 'none' ? '不限' : option.value + ' 分',
  }));
}
const sizeOptions = [...battleTeamSizes].sort((a, b) => a - b)
  .map((size) => ({ value: String(size), label: (2 * size - 1) + ' 个' }));

function renderBattleChips(type) {
  renderChips(goalGroup, goalChipOptions(type), 'battleGoal');
  renderChips(timeGroup, timeChipOptions(), 'battleTime');
  renderChips(sizeGroup, sizeOptions, 'battleSize');
}

let renderedType = Object.hasOwn(battleTypes, settings.get('battleType')) ? settings.get('battleType') : 'tdm';
renderBattleChips(renderedType);

// Apply saved values to every form control (radios and static chips included).
for (const control of form.elements) {
  if (!settings.has(control.name)) continue;
  if (control.type === 'radio') control.checked = control.value === settings.get(control.name);
  else control.value = settings.get(control.name);
}

const panels = [...form.querySelectorAll('[data-page]')];
const back = form.querySelector('.menu-back');
const titles = {home:'码头靶场', modes:'单人游戏', loadout:'选择武器', graphics:'画面与操控', records:'战绩与档案'};
const preview = document.querySelector('#carbine-preview');
function showPreview() {
  if (form.dataset.page !== 'loadout') return;
  if (settings.get('primary') === 'carbine') {
    preview.src = './weapons/ax-' + settings.get('rifle') + '.webp';
  }
}
function show(page, focus = true) {
  for (const panel of panels) panel.hidden = panel.dataset.page !== page;
  form.dataset.page = page;
  document.querySelector('#title').textContent = titles[page];
  back.hidden = page === 'home';
  showPreview();
  if (focus) form.querySelector('[data-page]:not([hidden]) :is(button,input:checked,select)')?.focus({ preventScroll: true });
  if (page === 'records') renderRecords();
  const active = form.querySelector('[data-page]:not([hidden])');
  if (active) {
    active.classList.remove('page-in');
    void active.offsetWidth;
    active.classList.add('page-in');
  }
}
form.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (button?.dataset.go) show(button.dataset.go);
  if (button?.dataset.mode || button?.dataset.battleType) {
    const isBattle = Boolean(button.dataset.battleType);
    form.elements.mode.value = isBattle ? 'battle' : button.dataset.mode;
    if (isBattle) {
      const type = button.dataset.battleType;
      form.elements.battleType.value = type;
      renderedType = type;
      renderBattleChips(type);
      checkRadio('battleGoal', type === 'hardpoint' ? '90' : '50');
      checkRadio('battleTime', 'none');
    }
    update();
    show('loadout');
  }
});
function goBack() { show(form.dataset.page === 'loadout' ? 'modes' : 'home'); }
back.addEventListener('click', goBack);
window.addEventListener('keydown', e => { if (e.key === 'Escape' && form.dataset.page !== 'home') goBack(); });

function syncBattleOptions() {
  const type = Object.hasOwn(battleTypes, settings.get('battleType')) ? settings.get('battleType') : 'tdm';
  if (renderedType !== type) {
    renderedType = type;
    renderBattleChips(type);
    if (!battleGoals[type].some((option) => option.value === settings.get('battleGoal'))) {
      settings.set('battleGoal', battleGoals[type][0].value);
    }
  }
  checkRadio('battleGoal', settings.get('battleGoal'));
  if (!battleTimes.some((option) => option.value === settings.get('battleTime'))) {
    settings.set('battleTime', battleTimes[0].value);
  }
  checkRadio('battleTime', settings.get('battleTime'));
  if (!sizeOptions.some((option) => option.value === settings.get('battleSize'))) {
    settings.set('battleSize', sizeOptions[0].value);
  }
  checkRadio('battleSize', settings.get('battleSize'));
  // Score goal and time limit are mutually exclusive: exactly one stays active.
  if (checkedRadio('battleGoal') !== 'none' && checkedRadio('battleTime') !== 'none') {
    checkRadio('battleTime', 'none');
  } else if (checkedRadio('battleGoal') === 'none' && checkedRadio('battleTime') === 'none') {
    checkRadio('battleGoal', firstGoalValue(type));
  }
}

function syncSettingOutputs() {
  for (const field of gameplayFields) {
    const input = form.elements.namedItem(field.key);
    const output = input?.closest('.setting-row')?.querySelector('output');
    if (input && output) output.textContent = formatField(field, input.value);
  }
  const color = form.elements.namedItem('crosshair');
  const colorOutput = color?.closest('.setting-row')?.querySelector('output');
  if (color && colorOutput) colorOutput.textContent = crosshairColors[color.value]?.label ?? '';
}

function renderProfile() {
  const summary = profileSummary();
  document.querySelector('#profile-level').textContent = 'LV ' + summary.level;
  document.querySelector('#profile-xp-bar').style.width = (summary.progress * 100).toFixed(1) + '%';
  document.querySelector('#profile-xp-label').textContent =
    (summary.xp - summary.floor) + ' / ' + (summary.next - summary.floor) + ' XP';
  document.querySelector('#profile-wins').textContent = summary.missionWins + summary.battleWins;
  document.querySelector('#profile-kills').textContent = summary.battleKills;
  document.querySelector('#profile-kd').textContent = summary.kd.toFixed(2);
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
  syncSettingOutputs();
}

function renderRecords() {
  const summary = profileSummary();
  const summaryBox = document.querySelector('#records-summary');
  summaryBox.replaceChildren();
  for (const [label, value] of [
    ['等级', 'LV ' + summary.level],
    ['累计 XP', Math.floor(summary.xp)],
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
  const contractHeading = document.createElement('h3');
  contractHeading.textContent = '每日合同';
  contracts.append(contractHeading);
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
  const heading = document.createElement('h3');
  heading.textContent = '最近对局';
  battles.append(heading);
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
      result.className = record.outcome === 'blue' ? 'win' : record.outcome === 'red' ? 'loss' : 'draw';
      result.textContent = record.outcome === 'blue' ? '胜' : record.outcome === 'red' ? '负' : '平';
      const detail = document.createElement('span');
      const when = record.at ? new Date(record.at).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' }) + ' · ' : '';
      detail.textContent = when + (record.rule === 'hardpoint' ? '热点' : '竞技') + ' · '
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

function present() {
  showPreview();
  document.querySelector('#stock-picker').hidden = settings.get('primary') !== 'carbine';
  const mission = settings.get('mode') === 'mission';
  const battle = settings.get('mode') === 'battle';
  const hardpoint = battle && settings.get('battleType') === 'hardpoint';
  form.querySelector('[data-combat]').hidden = !mission && !battle;
  form.querySelector('[data-mission]').hidden = !mission;
  for (const hint of form.querySelectorAll('[data-battle]')) hint.hidden = !battle;
  difficultyLabel.hidden = !mission && !battle;
  rulesLabel.hidden = !battle;
  document.querySelector('#battle-size-label').hidden = !battle;
  document.querySelector('#battle-goal-label').hidden = !battle;
  document.querySelector('#battle-time-label').hidden = !battle;
  document.querySelector('#loadout-settings').hidden = !(mission || battle || settings.get('primary') === 'carbine');
  if (battle) syncBattleOptions();
  const record = missionRecord()[settings.get('difficulty')];
  detail.textContent = hardpoint ? '占领热点得分'
    : battle ? '击杀敌方得分'
    : mission ? '读取终端 → 关闭警报 → 取回电池 → 守点 32 秒' + (record ? ' · 最佳 ' + record.best : '')
    : '60 秒 · 击碎悬浮靶';
  shell.dataset.light = settings.get('light');
  launch.textContent = hardpoint ? '进入码头热点'
    : battle ? '开始团队竞技' : mission ? '开始行动' : '开始训练';
  renderProfile();
  if (form.dataset.page === 'records') renderRecords();
}

function collect() {
  for (const [key, value] of new FormData(form)) settings.set(key, value);
  saveSettings(settings);
}

function update() {
  collect();
  history.replaceState(history.state, '', pageUrl('.', settings));
  present();
}
form.addEventListener('input', event => {
  if (event.target.closest('#gameplay-settings')) syncSettingOutputs();
});
form.addEventListener('change', event => {
  const name = event.target.name;
  if (name === 'battleGoal') {
    if (event.target.value !== 'none') checkRadio('battleTime', 'none');
    else if (checkedRadio('battleTime') === 'none') checkRadio('battleTime', firstTimeValue());
  } else if (name === 'battleTime') {
    if (event.target.value !== 'none') checkRadio('battleGoal', 'none');
    else if (checkedRadio('battleGoal') === 'none') checkRadio('battleGoal', firstGoalValue(currentType()));
  }
  update();
});
form.addEventListener('submit', event => {
  event.preventDefault();
  collect();
  if (form.dataset.page !== 'loadout') return;
  location.assign(pageUrl('./play.html', settings));
});
present();

show('home', false);
