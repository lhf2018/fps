import { cue, icon } from './field-ui.js';

const medals = [
  '首次击杀',
  '双杀',
  '三杀',
  '复仇',
  '救援',
  '终结连杀',
  '逆转',
  '残局获胜',
  '全员歼灭',
  '全员存活',
  '关键贡献',
  '全场最佳',
  '连续击杀',
  '守点先锋',
  '反攻',
  '团队支柱',
];
export function eventDirector(hud) {
  const badge = document.createElement('aside');
  badge.className = 'honor';
  badge.hidden = true;
  hud.append(badge);
  let current,
    timer,
    until = 0,
    priority = 0,
    merged = [];
  function reset() {
    current = { honors: new Set(), spoken: new Set(), lead: 0, trailing: false };
    clearTimeout(timer);
    badge.hidden = true;
    until = priority = 0;
    merged = [];
  }
  reset();
  function show(names, weight = 1) {
    const now = performance.now();
    if (!names.length || (weight < priority && now < until)) return;
    merged =
      now < until && weight === priority ? [...new Set([...merged, ...names])].slice(-3) : names.slice(0, 3);
    priority = weight;
    until = now + 850;
    badge.innerHTML = icon(Math.max(0, medals.indexOf(merged[0]))) + merged.join('　·　');
    badge.hidden = false;
    for (const a of badge.getAnimations()) a.currentTime = 0;
    cue(weight > 1 ? 'rare' : 'honor');
    clearTimeout(timer);
    timer = setTimeout(() => (badge.hidden = true), weight > 1 ? 2200 : 1450);
  }
  function award(names, weight = 2) {
    for (const name of names) current.honors.add(name);
    show(names, weight);
  }
  function once(key, text, medal = false) {
    if (current.spoken.has(key)) return;
    current.spoken.add(key);
    if (medal) award([text]);
    else show([text]);
  }
  function update(m) {
    const d = m.demolition,
      s = m.actors[0].stats,
      lead = Math.sign(m.scores.blue - m.scores.red);
    if (m.countdown) return;
    once(
      'start' + (d?.round || 0),
      d?.round === m.goal ? '攻守互换' : d ? '第 ' + d.round + ' 回合' : '行动开始',
    );
    if (lead && lead !== current.lead) {
      if (lead > 0) show([current.trailing ? '比分反超' : '取得领先']);
      else current.trailing = true;
      current.lead = lead;
    }
    if (m.goal && Math.max(...Object.values(m.scores)) === m.goal - 1)
      once('end' + (d?.round || 0), d ? (m.scores.red === m.scores.blue ? '决胜局' : '赛点') : '接近胜利');
    const left = d?.remaining ?? (m.limit == null ? Infinity : m.limit - m.time);
    if (left <= 10 && left > 0) once('ten' + (d?.round || 0), '最后十秒');
    if (m.overtime) once('ot', '争夺加时');
    if (s.holdSeconds >= 15) once('hold', '守点先锋', true);
    if (s.retakes) once('back', '反攻', true);
    if (s.kills >= 5 && m.type === 'tdm') once('task', '团队支柱', true);
    if (s.plants || s.defuses || s.captures) once('goal', '关键贡献', true);
    if (d?.winner === 'blue') {
      if (d.clutch.blue?.id === 0 && m.actors[0].alive) once('clutch', '残局获胜', true);
      if (s.kills - m.actors[0].roundKills === m.actors.length / 2) once('ace', '全员歼灭', true);
      if (d.award?.includes('全员存活')) once('survived', '全员存活', true);
    }
  }
  return {
    reset,
    update,
    kill(e) {
      const v = e.value || {},
        names = [];
      if (v.first) names.push('首次击杀');
      if (v.chain >= 2) names.push(v.chain === 2 ? '双杀' : '三杀');
      if (v.revenge) names.push('复仇');
      if (v.shutdown) names.push('终结连杀');
      if (v.rescue) names.push('救援');
      if (v.streak >= 3 && v.streak % 3 === 0) names.push('连续击杀');
      award(names);
    },
    finish(m, rank) {
      update(m);
      for (const row of m.history || []) {
        if (row.team !== 'blue') continue;
        if (row.ace) current.honors.add('全员歼灭');
        if (row.clutch) current.honors.add('残局获胜');
        if (row.award?.includes('全员存活')) current.honors.add('全员存活');
      }
      if (m.result === 'blue' && current.trailing) current.honors.add('逆转');
      if (rank === 1 && m.actors[0].stats.score > 0) current.honors.add('全场最佳');
      badge.hidden = true;
      return [...current.honors];
    },
  };
}
