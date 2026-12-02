import './style.css';
import { pageUrl, readSettings, saveSettings } from './launch-settings.js';
import { missionRecord } from './local-records.js';
import { battleRules, battleTeamSize, battleTeamSizes } from './battle-rules.js';

const form = document.querySelector('#launch-settings');
const shell = document.querySelector('.launch-surface');
const difficultyLabel = document.querySelector('#difficulty-label');
const detail = document.querySelector('#mode-detail');
const launch = document.querySelector('#launch');
const settings = readSettings();
const sizeControl = document.querySelector('#battle-size');
for (const size of [...battleTeamSizes].sort((a,b)=>a-b)) {
  sizeControl.add(new Option(`${2*size-1} 个 · ${size} 对 ${size}`,size));
}
const rulesControl=document.querySelector('#battle-rule');
const tdmRuleIds=['classic','kills50','kills100','kills250','time5','time8','time12'];
const hardpointRuleIds=['hardpoint','hardpoint50','hardpoint150'];
function populateRuleOptions(ids) {
  rulesControl.replaceChildren();
  for (const id of ids) rulesControl.add(new Option(battleRules[id].label, id));
}
populateRuleOptions(tdmRuleIds);

for (const control of form.elements) {
  if (!settings.has(control.name)) continue;
  if (control.type === 'radio') control.checked = control.value === settings.get(control.name);
  else control.value = settings.get(control.name);
}

const panels = [...form.querySelectorAll('[data-page]')];
const back = form.querySelector('.menu-back');
const titles = {home:'码头靶场', modes:'单人游戏', loadout:'选择武器', graphics:'画面设置'};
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
  if (focus) form.querySelector('[data-page]:not([hidden]) :is(button,input:checked,select)')?.focus();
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
  if (button?.dataset.mode || button?.dataset.rule) {
    form.elements.mode.value = button.dataset.mode ?? 'battle';
    if (button.dataset.rule === 'hardpoint') {
      populateRuleOptions(hardpointRuleIds);
      rulesControl.value = 'hardpoint';
    } else if (button.dataset.mode === 'battle') {
      populateRuleOptions(tdmRuleIds);
      rulesControl.value = 'classic';
    }
    update();
    show('loadout');
  }
});
function goBack() { show(form.dataset.page === 'loadout' ? 'modes' : 'home'); }
back.addEventListener('click', goBack);
window.addEventListener('keydown', e => { if (e.key === 'Escape' && form.dataset.page !== 'home') goBack(); });

function present() {
  showPreview();
  document.querySelector('#stock-picker').hidden = settings.get('primary') !== 'carbine';
  const mission = settings.get('mode') === 'mission';
  const battle = settings.get('mode') === 'battle';
  const hardpoint = battle && settings.get('battleRule').startsWith('hardpoint');
  form.querySelector('[data-combat]').hidden = !mission && !battle;
  form.querySelector('[data-mission]').hidden = !mission;
  for (const hint of form.querySelectorAll('[data-battle]')) hint.hidden = !battle;
  difficultyLabel.hidden = !mission && !battle;
  document.querySelector('#battle-size-label').hidden = !battle;
  document.querySelector('#battle-rule-label').hidden = !battle;
  if (battle) {
    const ids = hardpoint ? hardpointRuleIds : tdmRuleIds;
    if (!ids.includes(rulesControl.value)) {
      populateRuleOptions(ids);
      rulesControl.value = ids.includes(settings.get('battleRule')) ? settings.get('battleRule') : ids[0];
    }
  }
  const teamSize = battleTeamSize(settings.get('battleSize'));
  const record = missionRecord()[settings.get('difficulty')];
  detail.textContent = hardpoint ? `${teamSize} 对 ${teamSize} · 3 据点轮换`
    : battle ? `${teamSize} 对 ${teamSize} · 蓝红对抗`
    : mission ? '读取终端 → 关闭警报 → 取回电池 → 守点 32 秒' + (record ? ' · 最佳 ' + record.best : '')
    : '60 秒 · 击碎悬浮靶';
  shell.dataset.light = settings.get('light');
  launch.textContent = hardpoint ? '进入码头热点'
    : battle ? '开始团队竞技' : mission ? '开始行动' : '开始训练';
}

function collect() {
  for (const [key, value] of new FormData(form)) settings.set(key, value);
  saveSettings(settings);
}

function update() {
  collect();
  // Keep explicit query options consistent with edits when the launcher is reloaded.
  history.replaceState(history.state, '', pageUrl('.', settings));
  present();
}
form.addEventListener('change',update);
form.addEventListener('submit', event => {
  event.preventDefault();
  collect();
  if (form.dataset.page !== 'loadout') return;
  location.assign(pageUrl('./play.html', settings));
});
present();

show('home',false);
