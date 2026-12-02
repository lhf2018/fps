import { validReplay } from './battle-replay.js';

const key = 'range60.replay.v1';
const maxBytes = 1600000;
// Positions in centimetres, angles in milliradians. Shot time is relative to its frame.
const scale = [100, 100, 100, 1000, 1000, 1, 1, 100, 10];
export function saveLastReplay(clip, storage) {
  try {
    if (!validReplay(clip)) return false;
    const counts = [],
      times = [],
      values = [];
    for (const frame of clip.frames) {
      counts.push(frame.actors.length / clip.stride);
      times.push(Math.round(frame.time * 1000));
      for (let i = 0; i < frame.actors.length; i++) {
        const col = i % clip.stride;
        const value = col === 7 ? frame.actors[i] - frame.time : frame.actors[i];
        values.push(Math.max(-32768, Math.min(32767, Math.round(value * scale[col]))));
      }
    }
    const bytes = new Uint8Array(Int16Array.from(values).buffer);
    let str = '';
    for (let i = 0; i < bytes.length; i += 8192) str += String.fromCharCode(...bytes.subarray(i, i + 8192));
    const json = JSON.stringify({
      version: 1,
      stride: clip.stride,
      teams: clip.teams,
      names: clip.names,
      times,
      counts,
      events: clip.events,
      states: btoa(str),
    });
    if (json.length > maxBytes) return false;
    (storage ?? localStorage).setItem(key, json);
    return true;
  } catch {
    return false;
  }
}

export function readLastReplay(storage) {
  try {
    const raw = (storage ?? localStorage).getItem(key);
    if (!raw || raw.length > maxBytes) return null;
    const archive = JSON.parse(raw);
    const { version, stride, teams, names, times, counts, events, states } = archive;
    if (
      version !== 1 ||
      stride !== scale.length ||
      !Array.isArray(times) ||
      !times.length ||
      times.length > 1800 ||
      !Array.isArray(counts) ||
      times.length !== counts.length ||
      !counts.every((n) => Number.isInteger(n) && n > 0 && n <= 32) ||
      !Array.isArray(events) ||
      events.length > 8192 ||
      typeof states !== 'string'
    )
      return null;
    const bytes = Uint8Array.from(atob(states), (s) => s.charCodeAt(0));
    if (bytes.length !== counts.reduce((n, c) => n + c * stride * 2, 0)) return null;
    const values = new Int16Array(bytes.buffer);
    let index = 0;
    const frames = times.map((ms, n) => {
      const time = ms / 1000;
      const actors = Array.from({ length: counts[n] * stride }, (_, i) => {
        const col = i % stride;
        return values[index++] / scale[col] + (col === 7 ? time : 0);
      });
      return { time, actors };
    });
    const clip = { version, stride, teams, names, events, frames };
    return validReplay(clip) ? clip : null;
  } catch {
    return null;
  }
}
