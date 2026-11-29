export const missionStorageKey = 'range60.mission.v1';

export function missionRecord() {
  try {
    const stored = JSON.parse(localStorage.getItem(missionStorageKey));
    return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
  } catch { return {}; }
}
