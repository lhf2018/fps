import {areas} from './areas.js';
import { battleTeamSizes, battleGoals, battleTimes } from './battle-rules.js';
import { crosshairColors } from './game-settings.js';
import { cheatDamageScales, cheatDefaults } from './cheat-mode.js';

const numeric = (min, max, step) => Array.from(
  { length: Math.round((max - min) / step) + 1 },
  (_, index) => String(Number((min + index * step).toFixed(2))),
);

const values = {
  battleType: ['tdm', 'hardpoint', 'demolition','control','survival','chapter'],
  sector:Object.keys(areas),
  battleGoal: [...new Set(Object.values(battleGoals).flat().map((option) => option.value))],
  battleTime: battleTimes.map((option) => option.value),
  battleSize: battleTeamSizes.map(String),
  mode: ['training', 'mission', 'battle'],
  rules: ['arcade', 'hardcore'],
  format: ['casual','classic'],
  difficulty: ['normal', 'easy', 'hard','expert'],
  light: ['night', 'day', 'dusk'],
  weather: ['clear','overcast','storm','afterrain'],
  cheat: ['0', '1'],
  cheatNoDeath: ['0', '1'],
  cheatAmmo: ['0', '1'],
  cheatGrenade: ['0', '1'],
  cheatDamage: ['0', '1'],
  cheatDamageScale: cheatDamageScales.map(String),
  cheatSpeed: ['0', '1'],
  cheatAccuracy: ['0', '1'],
  primary: ['carbine', 'm4a1', 'l96', 'shotgun', 'smg', 'gatling', 'dmr', 'doublebarrel', 'lmg', 'rpg'],
  pistol: ['standard', 'tactical'],
  melee: ['knife', 'stiletto', 'bowie'],
  rifle: ['classic', 'sand'],
  quality: ['', 'performance', 'medium', 'high', 'ultra'],
  tm: ['', 'aces', 'neutral', 'agx'],
  look: ['', 'standard', 'vivid'],
  aa: ['1', '0'],
  fullscreen: ['1', '0'],
  lighting: ['1', '0'],
  bloom: ['', '1', '0'],
  grade: ['', '1', '0'],
  ssao: ['', '1', '0'],
  reflection: ['1', '0'],
  volume: ['0', '1'],
  shafts:['1','0'],
  hfog: ['1', '0'],
  saa: ['1', '0'],
  maxFps: numeric(0, 240, 30),
  fov: numeric(60, 110, 1),
  sensitivity: numeric(.2, 2, .05),
  adsSensitivity: numeric(.2, 1.2, .05),
  bob: numeric(0,1,.05),
  stepVolume: numeric(0, 1, .05),
  masterVolume: numeric(0, 1, .05),
  crosshairScale: numeric(.6, 1.8, .1),
  uiScale: numeric(.85, 1.15, .05),
  crosshair: Object.keys(crosshairColors),
};

const defaults = {
  ...cheatDefaults,
  maxFps: '120',
  fov: '78',
  sensitivity: '1',
  adsSensitivity: '0.7',
  masterVolume: '0.8',
  stepVolume: '0.35',
  bob:'0.8',
  crosshairScale: '1',
  uiScale: '1',
  crosshair: 'white',
};

const settingsKey = 'range60.launch.v1';

export function readSettings(query = new URLSearchParams(location.search)) {
  let saved = {};
  let oldLight;
  try {
    saved = JSON.parse(localStorage.getItem(settingsKey)) ?? {};
    oldLight = localStorage.getItem('range60.light');
  } catch { /* Use defaults and URL settings when storage is unavailable. */ }
  const settings = new URLSearchParams();
  for (const [key, allowed] of Object.entries(values)) {
    const requested = query.get(key)?.toLowerCase();
    const stored = saved[key] ?? (key === 'light' ? oldLight : undefined);
    settings.set(key, allowed.includes(requested) ? requested
      : allowed.includes(stored) ? stored
        : defaults[key] ?? allowed[0]);
  }
  if (query.has('debug')) settings.set('debug', '1');
  // Explicit A/B override; never persisted as a normal quality default.
  if (['0','2','4'].includes(query.get('msaa'))) settings.set('msaa',query.get('msaa'));
  return settings;
}

export function saveSettings(settings) {
  const saved = Object.fromEntries(Object.keys(values).map(key => [key, settings.get(key)]));
  try { localStorage.setItem(settingsKey, JSON.stringify(saved)); } catch { /* URL settings still work. */ }
}

export function pageUrl(path, settings) {
  const url = new URL(path, location.href);
  url.search = settings.toString();
  return url;
}
