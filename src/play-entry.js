import {areas} from './areas.js';
import './style.css';
import './loading-redesign.css';
import './hud-redesign.css';
import { pageUrl, readSettings } from './launch-settings.js';
import { letBrowserPaint } from './loading-frame.js';
import { initSettlementXp } from './settlement-xp.js';
import { initCombatFeedback } from './combat-feedback.js';
import './field.css';
import './combat-ui.css';
import {initInterface,portrait} from './field-ui.js';

initSettlementXp();
initCombatFeedback();
initInterface();

const settings = readSettings();
const range = document.querySelector('#range');
const loading = document.querySelector('#loading');
const meter = document.querySelector('#load-meter');
const bar = document.querySelector('#load-bar');
const percent = document.querySelector('#load-percent');
const stage = document.querySelector('#load-stage');
const error = document.querySelector('#load-error');
const retry = document.querySelector('#load-retry');
const mode = settings.get('mode');
const battleType = settings.get('battleType');
const modeLabel = (mode==='battle'?operations[battleType]?.label:null)??(mode === 'training' ? '60 秒训练'
  : mode === 'mission' ? '码头撤离'
    : battleType === 'hardpoint' ? '热点争夺' : battleType === 'demolition' ? (settings.get('format')==='classic'?'经典爆破':'休闲爆破') : '团队竞技');
import {operations,describeRule,resolveBattle} from './battle-rules.js';
import {callSign} from './call-signs.js';
const task=mode==='battle'?describeRule(resolveBattle(battleType,battleType==='demolition'?settings.get('format'):settings.get('battleGoal'),settings.get('battleTime'))):mode==='training'?'完成教学后开始计时，60 秒内连续击碎靶标。':'读取终端，完成现场任务后撤离。';
const team=mode==='battle'&&battleType!=='chapter'?Number(settings.get('battleSize')):1;
const detail=document.createElement('p');detail.className='briefing-copy';
detail.textContent=mode==='battle' && battleType==='demolition'
  ? '港区双点　 /　'+team+' vs '+team+'　 /　'+(settings.get('format')==='classic'?'十三局七胜':'七局四胜')
  : (mode==='training'?'靶场':mode==='mission'?'北码头':areas[settings.get('sector')])+'　/　'+task;
document.querySelector('#loading-progress').before(detail);
const operationId=mode==='training'?'livefire':mode==='mission'?'extraction':battleType;
loading.style.setProperty('--op-cover','url(/operations/'+operationId+'.webp)');
const squad=document.createElement('div');squad.className='deploy-team';
for(let i=0;i<team;i++){
  const el=new Image();el.src=portrait(i);el.alt=callSign(i);squad.append(el)
}
detail.after(squad);
const loadingTitle = mode === 'training' ? '正在准备靶场'
  : mode === 'mission' ? '正在准备码头'
    : battleType === 'hardpoint' ? '正在准备热点' : '正在准备交火区';
document.querySelector('#loading-title').textContent = loadingTitle;
document.querySelector('#load-mode').textContent = modeLabel;
document.querySelector('#load-light').textContent = ({day:'白天',night:'夜晚',dusk:'黄昏'})[settings.get('light')];
document.querySelector('#load-weather').textContent = ({clear:'晴朗',overcast:'阴天',storm:'暴雨',afterrain:'雨后'})[settings.get('weather')];
range.dataset.light = settings.get('light');
for (const id of ['load-back', 'leave-mission', 'return-menu']) {
  document.getElementById(id).href = pageUrl('./', settings);
}
retry.addEventListener('click', () => location.reload());

async function progress(value, message) {
  performance.mark('range:load:' + value, {detail:message});
  if (meter) {
    meter.value = value;
    meter.setAttribute('value', String(value));
    meter.setAttribute('aria-valuenow', String(value));
  }
  if (bar) bar.style.width = value + '%';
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
