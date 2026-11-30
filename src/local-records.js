export const missionStorageKey = 'range60.mission.v1';

export function missionRecord() {
  try {
    const stored = JSON.parse(localStorage.getItem(missionStorageKey));
    return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
  } catch { return {}; }
}

export const battleStorageKey = 'range60.battle.v1';
export function battleRecords(storage) {
  try {
    const raw=(storage ?? localStorage).getItem(battleStorageKey);
    if (!raw || raw.length>131072) return [];
    const data=JSON.parse(raw);
    return data?.version===1 && Array.isArray(data.records) ? data.records.filter(r=>r?.version===1 && r.mode==='battle' && Number.isFinite(r.duration) && Number.isFinite(r.scores?.blue) && Number.isFinite(r.scores?.red)).slice(-32) : [];
  } catch {return [];}
}
export function saveBattleRecord(record,storage) {
  try {
    const records=[...battleRecords(storage).slice(-31),record];
    (storage ?? localStorage).setItem(battleStorageKey,JSON.stringify({version:1,records}));
    return true;
  } catch {return false;}
}
