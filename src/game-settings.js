// Shared gameplay/interface settings. The launcher stores them in the URL and
// localStorage; the pause menu edits the same values live.

export const gameplayFields = [
  { key: 'maxFps', label: '帧率上限（0 为不限）', min: 0, max: 240, step: 30, value: 120, suffix: ' FPS' },
  { key: 'fov', label: '视野', min: 60, max: 110, step: 1, value: 78, suffix: '°' },
  { key: 'sensitivity', label: '鼠标灵敏度', min: .2, max: 2, step: .05, value: 1, suffix: '×', digits: 2 },
  { key: 'adsSensitivity', label: '开镜灵敏度', min: .2, max: 1.2, step: .05, value: .7, suffix: '×', digits: 2 },
  { key: 'masterVolume', label: '主音量', min: 0, max: 1, step: .05, value: .8, percent: true },
  { key:'bob',label:'步行镜头晃动',min:0,max:1,step:.05,value:.8,percent:true },
  { key: 'stepVolume', label: '自己的脚步声', min: 0, max: 1, step: .05, value: .35, percent: true },
  { key: 'crosshairScale', label: '准星大小', min: .6, max: 1.8, step: .1, value: 1, suffix: '×', digits: 1 },
  { key: 'uiScale', label: '界面缩放', min: .85, max: 1.15, step: .05, value: 1, suffix: '×', digits: 2 },
];

export const crosshairColors = {
  white: { label: '白色', value: '#ffffff' },
  green: { label: '绿色', value: '#b6ff8c' },
  amber: { label: '琥珀', value: '#ffcf6a' },
  cyan: { label: '青色', value: '#8ce9ff' },
  magenta: { label: '品红', value: '#ff9ad5' },
};

export const gameplayDefaults = Object.freeze({
  ...Object.fromEntries(gameplayFields.map(field => [field.key, field.value])),
  crosshair: 'white',
});

const clampField = (field, value) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return field.value;
  return Math.min(field.max, Math.max(field.min, number));
};

export function readGameplaySettings(settings) {
  const values = {};
  for (const field of gameplayFields) {
    values[field.key] = clampField(field, settings?.get?.(field.key) ?? gameplayDefaults[field.key]);
  }
  const requested = settings?.get?.('crosshair');
  values.crosshair = Object.hasOwn(crosshairColors, requested) ? requested : gameplayDefaults.crosshair;
  return values;
}

export function applyGameplaySettings(values, root = document.documentElement) {
  const color = crosshairColors[values.crosshair] ?? crosshairColors.white;
  root.style.setProperty('--crosshair-color', color.value);
  root.style.setProperty('--crosshair-scale', String(values.crosshairScale ?? 1));
  root.style.setProperty('--ui-scale', String(values.uiScale ?? 1));
}

export function formatField(field, value) {
  const number = Number(value);
  if (field.percent) return Math.round(number * 100) + '%';
  return number.toFixed(field.digits ?? 0) + (field.suffix ?? '');
}

// Builds a compact labelled range row. Used by the pause menu; the launcher has
// its own static form markup so its values participate in FormData.
export function createSettingRow(field, value, onInput) {
  const label = document.createElement('label');
  label.className = 'setting-row';
  const caption = document.createElement('span');
  caption.textContent = field.label;
  const input = document.createElement('input');
  input.type = 'range';
  input.min = field.min;
  input.max = field.max;
  input.step = field.step;
  input.value = value;
  input.name = field.key;
  const output = document.createElement('output');
  output.textContent = formatField(field, value);
  input.addEventListener('input', () => {
    const next = Number(input.value);
    output.textContent = formatField(field, next);
    onInput(next);
  });
  label.append(caption, input, output);
  return label;
}
