import { dailyTarget, trainingBest, career, period, battleRecords, missionRecord } from './local-records.js';

export const levelColors = {
  white: 1,
  green: 2,
  amber: 4,
  cyan: 6,
  magenta: 8,
};

export const xpStep = 90;
export function earnedCards(s) {
  return [
    { id: 'base', name: '石墨', unlocked: true },
    { id: 'port', name: '归潮', requirement: '撤离成功一次', unlocked: s.missionWins > 0 },
    { id: 'ace', name: '先锋', requirement: '赢得三场团队比赛', unlocked: s.battleWins >= 3 },
    { id: 'veteran', name: '金翼', requirement: '达到五级', unlocked: s.level >= 5 },
  ];
}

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
  const missions = missionRecord(storage);
  let missionXp = 0,
    wins = 0,
    best = 0;
  for (const record of Object.values(missions)) {
    if (!record || typeof record !== 'object') continue;
    missionXp += Number(record.xp) || 0;
    wins += Number(record.wins) || 0;
    best = Math.max(best, Number(record.best) || 0);
  }
  const stats = career(storage);
  const xp = missionXp + stats.score / 12 + readBonusXp(storage);
  return {
    ...levelProgress(xp),
    missionXp,
    missionWins: wins,
    missionBest: best,
    battles: stats.battles,
    battleKills: stats.kills,
    battleDeaths: stats.deaths,
    battleScore: stats.score,
    battleWins: stats.wins,
    kd: stats.kills / Math.max(1, stats.deaths),
  };
}

export function recentBattles(count = 8, storage) {
  return battleRecords(storage).slice(-count).reverse();
}

export function unlockedCrosshair(name, level) {
  return level >= (levelColors[name] ?? 1);
}

const contractKey = 'range60.contracts.v1';
const profileKey = 'range60.profile.v1';

export const contractDefs = [
  { id: 'kills', label: '团队击杀 15 人', metric: 'battleKills', target: 15, reward: 120 },
  { id: 'wins', label: '赢得 2 场团队对局', metric: 'battleWins', target: 2, reward: 150 },
  { id: 'extract', label: '成功撤离 1 次', metric: 'missionWins', target: 1, reward: 180 },
  {
    id: 'drill',
    label: '每日 · 单次训练达标',
    metric: 'drill',
    get target() {
      return dailyTarget();
    },
    reward: 60,
  },
  { id: 'weekly', label: '每周 · 取得 60 次击杀', metric: 'week', target: 60, reward: 400 },
  { id: 'veteran', label: '长期 · 完成 30 场团队对局', metric: 'battles', target: 30, reward: 800 },
];

function wallet(store) {
  try {
    return JSON.parse(store.getItem(profileKey)) || {};
  } catch {
    return {};
  }
}
export function readBonusXp(storage) {
  try {
    return Number(wallet(storage ?? localStorage).bonusXp) || 0;
  } catch {
    return 0;
  }
}
export function contractState(summary, storage = localStorage) {
  const c = career(storage),
    today = period(),
    week = period(new Date(), true);
  const profile = wallet(storage);
  let old;
  try {
    old = JSON.parse(storage.getItem(contractKey));
  } catch {}
  const legacy = old?.date === today && old.baseline;
  const day = c.day?.stamp === today ? c.day : {};
  const wins = Object.values(missionRecord(storage)).reduce(
    (n, r) => n + (r?.day === today ? r.dayWins || 0 : 0),
    0,
  );
  const counters = {
    drill: trainingBest(storage),
    battleKills: day.kills || 0,
    battleWins: day.wins || 0,
    missionWins: wins,
    week: c.week?.stamp === week ? c.week.kills : 0,
    battles: c.battles,
  };
  return contractDefs.map((row) => {
    const scope = row.id === 'weekly' ? week : row.id === 'veteran' ? 'once' : today;
    const progress = Math.min(
      row.target,
      Math.max(
        0,
        legacy && row.metric in legacy ? summary[row.metric] - legacy[row.metric] : counters[row.metric],
      ),
    );
    return {
      ...row,
      scope,
      progress,
      complete: progress >= row.target,
      claimed: profile.claims?.[row.id] === scope || !!(legacy && old.claimed?.includes(row.id)),
    };
  });
}
export function claimContract(id, storage = localStorage) {
  const row = contractState(profileSummary(storage), storage).find((r) => r.id === id);
  if (!row?.complete || row.claimed) return false;
  const profile = wallet(storage);
  profile.claims = { ...profile.claims, [id]: row.scope };
  profile.bonusXp = readBonusXp(storage) + row.reward;
  try {
    storage.setItem(profileKey, JSON.stringify(profile));
    return true;
  } catch {
    return false;
  }
}
