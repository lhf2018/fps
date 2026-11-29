import './style.css';
import { pageUrl, readSettings } from './launch-settings.js';
import { letBrowserPaint } from './loading-frame.js';

const settings = readSettings();
const range = document.querySelector('#range');
const loading = document.querySelector('#loading');
const meter = document.querySelector('#load-meter');
const percent = document.querySelector('#load-percent');
const stage = document.querySelector('#load-stage');
const error = document.querySelector('#load-error');
const retry = document.querySelector('#load-retry');
range.dataset.light = settings.get('light');
for (const id of ['load-back', 'leave-mission', 'return-menu']) {
  document.getElementById(id).href = pageUrl('./', settings);
}
retry.addEventListener('click', () => location.reload());

async function progress(value, message) {
  meter.value = value;
  percent.textContent = value + '%';
  if (stage.textContent !== message) stage.textContent = message;
  await letBrowserPaint();
}

try {
  await progress(4, '正在加载游戏引擎');
  const { startGame } = await import('./game.js');
  await startGame(settings, progress);
  await progress(100, '场景已就绪');
  range.dataset.loading = 'false';
  const enter = document.querySelector('#action');
  const overlay = document.querySelector('#overlay');
  loading.hidden = true;
  overlay.hidden = false;
  if (!enter.disabled) enter.focus({ preventScroll: true });
} catch (cause) {
  console.warn('Range 60 loading failed', cause);
  document.querySelector('#loading-title').textContent = '场景加载失败';
  document.querySelector('#loading-progress').hidden = true;
  error.textContent = '可重新加载，或返回设置调低画质后再试。请确认浏览器支持 WebGL 2。';
  error.hidden = retry.hidden = false;
  retry.focus();
}
