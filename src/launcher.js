import './style.css';
import { pageUrl, readSettings, saveSettings } from './launch-settings.js';
import { missionRecord } from './local-records.js';

const form = document.querySelector('#launch-settings');
const shell = document.querySelector('.launch-surface');
const difficultyLabel = document.querySelector('#difficulty-label');
const detail = document.querySelector('#mode-detail');
const launch = document.querySelector('#launch');
const settings = readSettings();

for (const control of form.elements) {
  if (!settings.has(control.name)) continue;
  if (control.type === 'radio') control.checked = control.value === settings.get(control.name);
  else control.value = settings.get(control.name);
}

function present() {
  const mission = settings.get('mode') === 'mission';
  difficultyLabel.hidden = !mission;
  const record = missionRecord()[settings.get('difficulty')];
  detail.textContent = mission ? '读取终端 → 关闭警报 → 取回电池 → 返回出发点守住 32 秒' + (record ? ' · 最佳 ' + record.best : '')
    : '60 秒内击碎尽可能多的悬浮靶';
  shell.dataset.light = settings.get('light');
  launch.textContent = mission ? '开始行动' : '开始训练';
}

function collect() {
  for (const [key, value] of new FormData(form)) settings.set(key, value);
  saveSettings(settings);
}

form.addEventListener('change', () => {
  collect();
  // Keep explicit query options consistent with edits when the launcher is reloaded.
  history.replaceState(history.state, '', pageUrl('.', settings));
  present();
});
form.addEventListener('submit', event => {
  event.preventDefault();
  collect();
  location.assign(pageUrl('./play.html', settings));
});
present();
