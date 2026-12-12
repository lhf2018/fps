import { battleRecords, missionRecord } from './local-records.js';

export const levelColors = {
  white: 1,
  green: 2,
  amber: 4,
  cyan: 6,
  magenta: 8,
};

export const xpStep = 90;

export function levelFromXp(xp) {
  return 1 + Math.floor(Math.sqrt(Math.max(0, xp) / xpStep));
}

export function levelProgress(xp) {
  const level = levelFromXp(xp);
  const floor = (level - 1) ** 2 * xpStep;
  const next = level ** 2 * xpStep;
  return {
    level,
    xp: Math.floor(xp),
    floor,
    next,
    progress: Math.max(0, Math.min(1, (xp - floor) / Math.max(1, next - floor))),
    toNext: Math.max(0, Math.ceil(next - xp)),
  };
}

export function profileSummary(storage) {
  const missions = missionRecord();
  let missionXp = 0, wins = 0, best = 0;
  for (const record of Object.values(missions)) {
    if (!record || typeof record !== 'object') continue;
    missionXp += Number(record.xp) || 0;
    wins += Number(record.wins) || 0;
    best = Math.max(best, Number(record.best) || 0);
  }
  const battles = battleRecords(storage);
  const stats = battles.reduce((sum, record) => {
    sum.kills += Number(record.kills) || 0;
    sum.deaths += Number(record.deaths) || 0;
    sum.score += Number(record.score) || 0;
    sum.wins += record.outcome === 'blue' ? 1 : 0;
    return sum;
  }, { kills: 0, deaths: 0, score: 0, wins: 0 });
  const xp = missionXp + stats.score / 12 + readBonusXp(storage);
  return {
    ...levelProgress(xp),
    missionXp,
    missionWins: wins,
    missionBest: best,
    battles: battles.length,
    battleKills: stats.kills,
    battleDeaths: stats.deaths,
    battleScore: stats.score,
    battleWins: stats.wins,
    kd: stats.kills / Math.max(1, stats.deaths),
  };
}

export function recentBattles(storage, count = 8) {
  return battleRecords(storage).slice(-count).reverse();
}

export function unlockedCrosshair(name, level) {
  return level >= (levelColors[name] ?? 1);
}

const contractKey = 'range60.contracts.v1';
const profileKey = 'range60.profile.v1';

export const contractDefs = [
  { id: 'kills', label: '团队击杀 15 人', metric: 'battleKills', target: 15, reward: 120 },
  { id: 'wins', label: '赢得 2 场团队竞技', metric: 'battleWins', target: 2, reward: 150 },
  { id: 'extract', label: '成功撤离 1 次', metric: 'missionWins', target: 1, reward: 180 },
];

function today() {
  const date = new Date();
  return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
}

export function readBonusXp(storage) {
  try {
    const value = JSON.parse((storage ?? localStorage).getItem(profileKey));
    return Number(value?.bonusXp) || 0;
  } catch { return 0; }
}

export function contractState(summary, storage) {
  const store = storage ?? localStorage;
  let saved = {};
  try { saved = JSON.parse(store.getItem(contractKey)) ?? {}; } catch { saved = {}; }
  const day = today();
  if (saved.date !== day || !saved.baseline) {
    saved = {
      date: day,
      baseline: {
        battleKills: summary.battleKills,
        battleWins: summary.battleWins,
        missionWins: summary.missionWins,
      },
      claimed: [],
    };
    try { store.setItem(contractKey, JSON.stringify(saved)); } catch { /* session only */ }
  }
  return contractDefs.map(contract => {
    const progress = Math.max(0, (summary[contract.metric] || 0) - (saved.baseline[contract.metric] || 0));
    return {
      ...contract,
      progress: Math.min(contract.target, progress),
      complete: progress >= contract.target,
      claimed: saved.claimed.includes(contract.id),
    };
  });
}

export function claimContract(id, storage) {
  const store = storage ?? localStorage;
  const contract = contractDefs.find(item => item.id === id);
  if (!contract) return false;
  let saved = {};
  try { saved = JSON.parse(store.getItem(contractKey)) ?? {}; } catch { saved = {}; }
  if (!Array.isArray(saved.claimed)) saved.claimed = [];
  if (saved.claimed.includes(id)) return false;
  const summary = profileSummary(store);
  const state = contractState(summary, store);
  const row = state.find(item => item.id === id);
  if (!row?.complete) return false;
  saved.claimed.push(id);
  try {
    store.setItem(contractKey, JSON.stringify(saved));
    const profile = JSON.parse(store.getItem(profileKey)) ?? {};
    profile.bonusXp = (Number(profile.bonusXp) || 0) + contract.reward;
    store.setItem(profileKey, JSON.stringify(profile));
  } catch { return false; }
  return true;
}
