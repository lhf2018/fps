import { profileSummary } from './progression.js';

/**
 * 对局右上角的干员条：复用菜单页的“姓名 + 等级 + 经验”信息层级，
 * 让 HUD 与启动页成为同一个界面体系。纯展示，不参与战斗逻辑。
 */
export function initHudIdentity() {
  const range = document.querySelector('#range');
  if (!range) return;
  const chip = document.createElement('aside');
  chip.className = 'hud-identity';
  chip.setAttribute('aria-hidden', 'true');
  chip.innerHTML = '<span class="hud-identity-role">OPERATOR / 干员</span>'
    + '<span class="hud-identity-name"><b>ROOK-07</b><em>LV 1</em></span>'
    + '<span class="hud-identity-bar"><i></i></span>';
  range.append(chip);
  const level = chip.querySelector('em');
  const bar = chip.querySelector('i');

  function refresh() {
    try {
      const profile = profileSummary();
      level.textContent = 'LV ' + profile.level;
      bar.style.width = (profile.progress * 100).toFixed(1) + '%';
    } catch { /* keep the static fallback */ }
  }
  refresh();

  const settlement = document.querySelector('#settlement');
  if (settlement) {
    new MutationObserver(() => { if (!settlement.hidden) refresh(); })
      .observe(settlement, { attributes: true, attributeFilter: ['hidden'] });
  }
}
