import {replayWeapons} from './weapons.js';
// Frames are overwritten in place. Clips own their copies so play can continue during a killcam.
const stride = 9;
export function createReplay(capacity = 1800) {
  const frames = new Array(capacity);
  const poseHistory = new Array(170);
  let serial = 0,
    events = [],
    teams = [];
  function capture(match) {
    const index = serial++ % capacity;
    const frame = (frames[index] ??= { time: 0, actors: [] });
    const poseIndex = (serial - 1) % poseHistory.length;
    const poses = poseHistory[poseIndex] ??= [];
    frame.time = match.time;
    frame.actors.length = match.actors.length * stride;
    for (const a of match.actors) {
      teams[a.id] = a.team;
      const i = a.id * stride,
        data = frame.actors;
      data[i] = a.x;
      data[i + 1] = a.y;
      data[i + 2] = a.z;
      data[i + 3] = Math.atan2(Math.sin(a.yaw), Math.cos(a.yaw));
      data[i + 4] = a.pitch;
      data[i + 5] = +a.alive;
      data[i + 6] = replayWeapons.indexOf(a.weapon);
      data[i + 7] = a.lastShot;
      data[i + 8] = a.hp;
      const j = a.id * 10;
      poses[j] = a.gait ?? 0;
      poses[j+1] = a.movingWeight ?? 0;
      poses[j+2] = a.crouch ?? (a.phase === 'take-cover' ? .65 : 0);
      poses[j+3] = a.travelX ?? 0;
      poses[j+4] = a.travelZ ?? 1;
      poses[j+5] = a.cycleLength ?? 1.28;
      poses[j+6] = a.readyWeight ?? 1;
      poses[j+7] = a.groundY ?? 0;
      poses[j+8] = a.reloadProgress ?? 0;
      poses[j+9] = a.aim ?? (a.phase === 'engage' && !a.reloadProgress ? (a.readyWeight ?? 0) * .8 : 0);
    }
  }
  function clip(seconds) {
    const result = [];
    const latest = frames[(serial - 1) % capacity]?.time ?? 0;
    for (let i = Math.max(0, serial - capacity); i < serial; i++) {
      const f = frames[i % capacity];
      if (f.time < latest - seconds) continue;
      const frame = {time: f.time, actors: f.actors.slice()};
      if (seconds <= 5.2 && serial - i <= poseHistory.length) frame.poses = poseHistory[i % poseHistory.length].slice(0, f.actors.length / stride * 10);
      result.push(frame);
    }
    return {
      version: 1,
      stride,
      teams: teams.slice(),
      frames: result,
      events: events.filter((e) => e.time >= latest - seconds),
    };
  }
  return {
    capture,
    clip,
    record(e) {
      events.push(e);
      if (events.length > 8192) events.splice(0, 1024);
    },
    reset() {
      serial = 0;
      events = [];
      teams = [];
    },
    get length() {
      return Math.min(serial, capacity);
    },
  };
}
export function validReplay(clip) {
  return (
    clip?.version === 1 &&
    clip.stride === stride &&
    Array.isArray(clip.teams) &&
    clip.teams.length <= 32 &&
    clip.teams.every((t) => t === 'blue' || t === 'red') &&
    Array.isArray(clip.frames) &&
    clip.frames.length > 0 &&
    clip.frames.length <= 1800 &&
    clip.frames.every(
      (f) =>
        Number.isFinite(f.time) &&
        Array.isArray(f.actors) &&
        f.actors.length <= 32 * stride &&
        f.actors.length % stride === 0 &&
        f.actors.every(Number.isFinite),
    )
  );
}
