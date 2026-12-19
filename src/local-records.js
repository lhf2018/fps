export const missionStorageKey = 'range60.mission.v1';

export function missionRecord(storage) {
  try {
    const stored = JSON.parse((storage ?? localStorage).getItem(missionStorageKey));
    return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
  } catch {
    return {};
  }
}

export const battleStorageKey = 'range60.battle.v1';
export function battleRecords(storage) {
  try {
    const raw = (storage ?? localStorage).getItem(battleStorageKey);
    if (!raw || raw.length > 1048576) return [];
    const data = JSON.parse(raw);
    return data?.version === 1 && Array.isArray(data.records)
      ? data.records
          .filter(
            (r) =>
              r?.version === 1 &&
              r.mode === 'battle' &&
              Number.isFinite(r.duration) &&
              Number.isFinite(r.scores?.blue) &&
              Number.isFinite(r.scores?.red),
          )
          .slice(-32)
      : [];
  } catch {
    return [];
  }
}
export function period(date = new Date(), week = false) {
  const d = new Date(date);
  if (week) d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-');
}

function accumulate(c, r) {
  const kills = Number(r.kills) || 0,
    score = Number(r.score) || 0,
    win = Number(r.outcome === 'blue');
  c.battles++;
  c.kills += kills;
  c.score += score;
  c.deaths += Number(r.deaths) || 0;
  c.wins += win;
  if(Number.isFinite(r.ratingDelta))c.rating=Math.max(0,(c.rating||0)+r.ratingDelta);
  if(r.weekly && win)c.weekly=r.weekly;
  const mode = (c.modes[r.rule || 'tdm'] ??= { count: 0, wins: 0, best: 0 });
  mode.count++;
  mode.wins += win;
  mode.best = Math.max(mode.best, score);
  for (const [id, w] of Object.entries(r.weapons || {})) {
    const row = (c.gear[id] ??= { shots: 0, kills: 0 });
    row.shots += w.shots || 0;
    row.kills += w.kills || 0;
  }
  for (const name of r.honors || []) c.medals[name] = (c.medals[name] || 0) + 1;
  for (const [id, k] of r.squad || []) {
    const mate = (c.crew[id] ??= { games: 0, kills: 0 });
    mate.games++;
    mate.kills += k;
  }
  for (const key of ['day', 'week']) {
    const stamp = period(r.at ?? Date.now(), key === 'week');
    if (c[key]?.stamp !== stamp) c[key] = { stamp, kills: 0, wins: 0 };
    c[key].kills += kills;
    c[key].wins += win;
  }
  return c;
}

export function career(storage) {
  try {
    const c = JSON.parse((storage ?? localStorage).getItem(battleStorageKey))?.career;
    if (c?.version === 2) return c;
  } catch {
    /* migrate valid history */
  }
  return battleRecords(storage).reduce(accumulate, {
    version: 2,
    battles: 0,
    kills: 0,
    deaths: 0,
    score: 0,
    wins: 0,
    gear: {},
    modes: {},
    crew: {},
    medals: {},
  });
}

export function saveBattleRecord(record, storage) {
  try {
    const records = battleRecords(storage);
    if (record.matchId && records.some((r) => r.matchId === record.matchId)) return false;
    const totals = accumulate(career(storage), record);
    (storage ?? localStorage).setItem(
      battleStorageKey,
      JSON.stringify({ version: 1, career: totals, records: [...records.slice(-31), record] }),
    );
    return true;
  } catch {
    return false;
  }
}
const operationsKey = 'range60.operations.v1';
export function dailyTarget(date = new Date()) {
  return 15 + date.getDay() * 2;
}
function operationsRecord(storage) {
  try {
    const data = JSON.parse((storage ?? localStorage).getItem(operationsKey));
    if (Array.isArray(data)) return { history: data };
    if (Array.isArray(data?.history)) return data;
  } catch {}
  return { history: [] };
}
export function sessions(storage) {
  return operationsRecord(storage).history;
}
export function trainingBest(storage, date = new Date()) {
  const data = operationsRecord(storage),
    today = period(date);
  if (data.day === today) return Number(data.best) || 0;
  return data.history.reduce(
    (max, r) =>
      r?.rule === 'livefire' && period(r.at) === today ? Math.max(max, Number(r.score) || 0) : max,
    0,
  );
}
export function saveSession(row, storage) {
  try {
    const prior = operationsRecord(storage),
      now = Date.now();
    const best = Math.max(trainingBest(storage, now), row.rule === 'livefire' ? row.score : 0);
    const data = { day: period(now), best, history: [...prior.history.slice(-63), { ...row, at: now }] };
    (storage ?? localStorage).setItem(operationsKey, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}
