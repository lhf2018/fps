/**
 * 命中 / 击杀的轻量视觉反馈：
 * - 观察 #hit 的可见性变化，重启动 CSS 命中动画；
 * - 在弹着点生成少量火花，强化“打中了”的即时感。
 * 不参与伤害判定，也不改变战斗数值。
 */
export function initCombatFeedback() {
  const range = document.querySelector('#range');
  const hit = document.querySelector('#hit');
  if (!range || !hit) return;

  const layer = document.createElement('div');
  layer.className = 'hit-sparks';
  layer.setAttribute('aria-hidden', 'true');
  range.append(layer);

  function point() {
    const x = range.style.getPropertyValue('--impact-x') || '50%';
    const y = range.style.getPropertyValue('--impact-y') || '50%';
    return { x: x.trim() || '50%', y: y.trim() || '50%' };
  }

  function spawn(kill) {
    const { x, y } = point();
    const burst = document.createElement('div');
    burst.className = 'hit-spark' + (kill ? ' kill' : '');
    burst.style.setProperty('--x', x);
    burst.style.setProperty('--y', y);
    const count = kill ? 9 : 5;
    for (let index = 0; index < count; index++) {
      const spark = document.createElement('i');
      const angle = (360 / count) * index + (kill ? 12 : 24) + (Math.random() * 16 - 8);
      const distance = (kill ? 34 : 19) + Math.random() * (kill ? 22 : 12);
      spark.style.setProperty('--a', angle.toFixed(1) + 'deg');
      spark.style.setProperty('--d', distance.toFixed(1) + 'px');
      spark.style.setProperty('--delay', (index * 8).toFixed(0) + 'ms');
      burst.append(spark);
    }
    layer.append(burst);
    setTimeout(() => burst.remove(), kill ? 700 : 480);
  }

  function pulse() {
    if (hit.style.opacity !== '1') return;
    const result = hit.dataset.result || '';
    const kill = result.includes('kill');
    hit.classList.remove('fx-hit', 'fx-kill', 'fx-head');
    // 强制重排，让同一局连续命中也能重新播放动画。
    void hit.offsetWidth;
    hit.classList.add('fx-hit');
    if (kill) hit.classList.add('fx-kill');
    if (result === 'weak' || result === 'weak-kill') hit.classList.add('fx-head');
    spawn(kill);
  }

  new MutationObserver(pulse).observe(hit, {
    attributes: true,
    attributeFilter: ['style', 'data-result'],
  });
}
