import { battleTeamSizes, battleGoals, battleTimes } from './battle-rules.js';

const values = {
  battleType: ['tdm', 'hardpoint'],
  battleGoal: [...new Set(Object.values(battleGoals).flat().map((option) => option.value))],
  battleTime: battleTimes.map((option) => option.value),
  battleSize: battleTeamSizes.map(String),
  mode: ['training', 'mission', 'battle'],
  difficulty: ['normal', 'easy', 'hard'],
  light: ['night', 'day'],
  primary: ['carbine', 'm4a1', 'l96', 'shotgun', 'smg'],
  pistol: ['standard', 'tactical'],
  melee: ['knife', 'stiletto', 'bowie'],
  rifle: ['classic', 'sand'],
  quality: ['', 'performance', 'medium', 'high', 'ultra'],
  tm: ['', 'aces', 'neutral'],
  look: ['', 'standard', 'vivid'],
  aa: ['1', '0'],
  fullscreen: ['1', '0'],
  lighting: ['1', '0'],
  bloom: ['', '1', '0'],
  grade: ['', '1', '0'],
  ssao: ['', '1', '0'],
  reflection: ['1', '0'],
  volume: ['0', '1'],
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
    settings.set(key, allowed.includes(requested) ? requested : allowed.includes(stored) ? stored : allowed[0]);
  }
  if (query.has('debug')) settings.set('debug', '1');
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
