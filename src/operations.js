import { sectors, radius } from './hardpoint.js';

export function startOperation(m) {
  if (m.type === 'control') m.zones = sectors.map((s) => ({ ...s, owner: null, progress: 0 }));
  if (m.type === 'chapter') m.chapter = { index: 0, seconds: 0 };
  if (m.type === 'survival') m.wave = { number: 1, rest: 0 };
}
export const stages = [
  { zone: 1, name: '切断警戒', seconds: 5 },
  { zone: 2, name: '下载货单', seconds: 3 },
  { zone: 0, name: '携带货单撤离', seconds: 6 },
];
const route = stages.map((s) => s.zone);
export const chapterTarget = (m) => sectors[route[m.chapter.index]];

export function tickOperation(m, dt, spawn) {
  const living = m.actors.filter((a) => a.alive);
  const inside = (a, s) => Math.hypot(a.x - s.x, a.z - s.z) <= radius;
  if (m.zones) {
    for (const z of m.zones) {
      const occupants = living.filter((a) => inside(a, z)),
        team = occupants[0]?.team;
      z.contested = occupants.some((a) => a.team !== team);
      if (z.contested) continue;
      if (team) {
        z.progress = Math.max(-3, Math.min(3, z.progress + (team === 'blue' ? dt : -dt)));
        if (Math.abs(z.progress) >= 3 && z.owner !== team) {
          z.owner = team;
          for (const a of occupants) {
            a.stats.score += 100;
            a.stats.captures = (a.stats.captures || 0) + 1;
          }
        }
        for (const a of occupants) if (a.team === z.owner) a.stats.holdSeconds += dt;
      }
      if (z.owner && Math.floor(m.time / 2) > Math.floor((m.time - dt) / 2)) m.scores[z.owner]++;
    }
  }
  if (m.chapter) {
    const c = m.chapter,
      player = m.actors[0];
    if (!player.alive && c.index === 2) {
      c.index = 1;
      c.seconds = 0;
      c.lost = true;
      m.scores.blue = 1;
    }
    const s = chapterTarget(m),
      stage = stages[c.index];
    c.inZone = !!s && inside(player, s) && player.alive;
    c.contested = c.inZone && living.some((a) => a.team === 'red' && inside(a, s));
    if (c.inZone && !c.contested && (c.index !== 1 || player.interacting)) {
      c.seconds += dt;
      player.stats.holdSeconds += dt;
      if (c.seconds >= stage.seconds - 1e-8) {
        c.seconds = 0;
        c.lost = false;
        c.inZone = false;
        m.scores.blue = ++c.index;
        if (c.index > (c.credited || 0)) {
          player.stats.score += 300;
          c.credited = c.index;
        }
        if (c.index === route.length) return 'blue';
      }
    } else if (c.index === 1) c.seconds = 0;
    if (m.time + 1e-8 >= m.limit) return 'red';
  }
  if (m.wave) {
    if (!m.actors[0].alive || m.time + 1e-8 >= m.limit) return 'red';
    const w = m.wave;
    if (!living.some((a) => a.team === 'red')) {
      if (!w.rest) {
        m.scores.blue = w.number;
        w.rest = 5;
      }
      if (w.number >= m.goal) return 'blue';
      w.rest -= dt;
      if (w.rest <= 0) {
        w.rest = 0;
        w.number++;
        for (const a of m.actors) {
          if (!a.alive) spawn(a);
          if (a.team === 'red') a.armor = 50 + 10 * (w.number - 1);
        }
        m.actors[0].hp = 100;
      }
    }
  }
  return null;
}
export function assignment(m, a) {
  if (m.zones) {
    const desired = m.zones.filter((z) => z.owner !== a.team);
    return desired.length ? desired[a.id % desired.length] : m.zones[a.id % 3];
  }
  if (m.chapter) return chapterTarget(m);
}
export function operationText(m, key = 'E') {
  if (m.wave)
    return (
      '波次 ' +
      m.wave.number +
      ' / ' +
      m.goal +
      ' ・ ' +
      (m.wave.rest
        ? '整备 ' + Math.ceil(m.wave.rest) + ' 秒'
        : '剩余敌军 ' + m.actors.filter((a) => a.team === 'red' && a.alive).length)
    );
  if (m.chapter) {
    const c = m.chapter,
      s = stages[c.index];
    if (!s) return '货单已送达';
    const hint = c.contested
      ? '争夺中'
      : c.index === 1
        ? (c.lost ? '货单丢失，' : '') + '按住 ' + key + ' ' + s.name
        : s.name;
    return (
      c.index +
      1 +
      ' / ' +
      stages.length +
      '　' +
      chapterTarget(m).name +
      '　' +
      hint +
      '　' +
      c.seconds.toFixed(1) +
      ' / ' +
      s.seconds +
      ' 秒'
    );
  }
  if (m.zones)
    return m.zones
      .map(
        (z) =>
          z.code +
          ' ' +
          (z.contested ? '争夺' : z.owner === 'blue' ? '我方' : z.owner === 'red' ? '敌方' : '中立'),
      )
      .join('　');
  return '';
}
