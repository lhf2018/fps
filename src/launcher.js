import './style.css';
import { pageUrl, readSettings, saveSettings } from './launch-settings.js';
import { missionRecord } from './local-records.js';
import { battleRules, battleTeamSize, battleTeamSizes, describeRule } from './battle-rules.js';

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
for(const [id, rule] of Object.entries(battleRules)) rulesControl.add(new Option(rule.label,id));

for (const control of form.elements) {
  if (!settings.has(control.name)) continue;
  if (control.type === 'radio') control.checked = control.value === settings.get(control.name);
  else control.value = settings.get(control.name);
}

const panels = [...form.querySelectorAll('[data-page]')];
const back = form.querySelector('.menu-back');
const titles = {home:'码头靶场', modes:'单人游戏', loadout:'选择武器', graphics:'画面设置'};
const preview = document.querySelector('#weapon-preview');
function showPreview() {
  if (form.dataset.page !== 'loadout') return;
  const primary = settings.get('primary');
  const image = primary === 'carbine' ? 'ax-' + settings.get('rifle') : primary;
  preview.src = './weapons/' + image + '.webp';
  preview.alt = form.querySelector('input[name="primary"]:checked').labels[0].textContent.trim();
}
function show(page, focus = true) {
  for (const panel of panels) panel.hidden = panel.dataset.page !== page;
  form.dataset.page = page;
  document.querySelector('#title').textContent = titles[page];
  back.hidden = page === 'home';
  showPreview();
  if (focus) form.querySelector('[data-page]:not([hidden]) :is(button,input:checked,select)')?.focus();
}
form.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (button?.dataset.go) show(button.dataset.go);
  if (button?.dataset.mode || button?.dataset.rule) {
    if (button.dataset.rule) rulesControl.value = button.dataset.rule;
    form.elements.mode.value = button.dataset.mode ?? 'battle';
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
  form.querySelector('[data-combat]').hidden = !mission && !battle;
  form.querySelector('[data-mission]').hidden = !mission;
  for (const hint of form.querySelectorAll('[data-battle]')) hint.hidden = !battle;
  difficultyLabel.hidden = !mission && !battle;
  document.querySelector('#battle-rule-label').hidden = !battle;
  document.querySelector('#battle-size-label').hidden = !battle;
  const teamSize = battleTeamSize(settings.get('battleSize'));
  const record = missionRecord()[settings.get('difficulty')];
  detail.textContent = battle ? `${teamSize} 对 ${teamSize} · `+describeRule(battleRules[settings.get('battleRule')]) : mission ? '读取终端 → 关闭警报 → 取回电池 → 返回出发点守住 32 秒' + (record ? ' · 最佳 ' + record.best : '')
    : '60 秒内击碎尽可能多的悬浮靶';
  shell.dataset.light = settings.get('light');
  if (battle && settings.get('battleRule') === 'hardpoint') {
    launch.textContent = '进入码头热点';
    return;
  }
  launch.textContent = battle ? '开始团队竞技' : mission ? '开始行动' : '开始训练';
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
