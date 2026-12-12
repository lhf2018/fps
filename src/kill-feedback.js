// Shared kill confirmation for every mode. Team arena, the extraction
// mission and the target range all use the same glyphs, banner, kill flash and
// award row so the feedback language does not change when the mode changes.
// The component is DOM-only and does no per-frame work.

export const killIcons = {
  kill: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square"><path d="M24 5v8M24 35v8M5 24h8M35 24h8"/><circle cx="24" cy="24" r="8.4"/><path d="m14.5 14.5 4.3 4.3M29.2 29.2l4.3 4.3M33.5 14.5l-4.3 4.3M18.8 29.2l-4.3 4.3" stroke-width="1.4" opacity=".62"/><path d="m24 19.6 3.4 4.4-3.4 4.4-3.4-4.4Z" fill="currentColor" stroke="none"/></svg>',
  head: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M24 5.5c-9.1 0-15.4 6-15.4 14.4 0 4.9 2 8.4 5.7 10.9v6.4c0 2.3 1.8 4.1 4.1 4.1h1.2v-4.7h3.2v4.7h4.4v-4.7h3.2v4.7h1.2c2.3 0 4.1-1.8 4.1-4.1v-6.4c3.7-2.5 5.7-6 5.7-10.9 0-8.4-6.3-14.4-15.4-14.4Z"/><circle cx="17.4" cy="20.3" r="3.1"/><circle cx="30.6" cy="20.3" r="3.1"/><path d="m24 23.5-1.7 4.5h3.4L24 23.5Z" fill="currentColor" stroke="none"/><path d="M20.4 33.4h7.2" stroke-width="2.2"/></svg>',
  multikill: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="m24 4.8 5.4 8-5.4 8-5.4-8Z" fill="currentColor" stroke="none"/><path d="m24 18 5.4 8-5.4 8-5.4-8Z"/><path d="m24 31.2 5.4 8-5.4 8-5.4-8Z" opacity=".45"/><path d="M8.5 8v32M39.5 8v32" stroke-width="1.3" opacity=".42"/></svg>',
  double: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M8.5 40 37 11.5l3.5-4-1.5 7L11 40Z" fill="currentColor" fill-opacity=".2"/><path d="M39.5 40 11 11.5 7.5 7.5l1.5 7L37 40Z" opacity=".68"/><circle cx="24" cy="24" r="3.2" fill="currentColor" stroke="none"/></svg>',
  triple: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M24 10v30M12 21V9M36 21V9"/><path d="M12 18c0 5.2 5.4 8.4 12 8.4S36 23.2 36 18"/><path d="M21 42h6" stroke-linecap="square"/><path d="M24 5.5 26 9h-4Z" fill="currentColor" stroke="none"/></svg>',
  quad: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="m24 3 5.2 15.8L45 24l-15.8 5.2L24 45l-5.2-15.8L3 24l15.8-5.2Z" fill="currentColor" fill-opacity=".22"/><path d="M24 13v22M13 24h22" opacity=".5"/><circle cx="24" cy="24" r="4.2"/></svg>',
  grenade: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M20.5 13.4h7M24 8.4v5" stroke-linecap="square"/><path d="M16.8 18.2c0-3.1 3.2-5.8 7.2-5.8s7.2 2.7 7.2 5.8v14.5c0 3.8-3.2 6.8-7.2 6.8s-7.2-3-7.2-6.8Z" fill="currentColor" fill-opacity=".14"/><path d="M16.8 21.2h14.4M16.8 30.5h14.4" opacity=".6"/><path d="M31.2 13.4h5.3l2.4 3.8M8.2 9.8 5 6.6M39.8 9.8 43 6.6M7 24H3M45 24h-4" stroke-linecap="square"/></svg>',
  assist: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M24 6 9 12v11c0 9 6.2 15.3 15 19 8.8-3.7 15-10 15-19V12Z"/><path d="M24 16v14M17 23h14" stroke-linecap="square"/></svg>',
};

const multiKillNames = ['', '', '双杀', '三杀', '四杀', '五杀', '六杀', '七杀', '八杀', '九杀', '十杀'];
export const multiKillName = chain => multiKillNames[chain] ?? '超神';
// 连杀只保留三档视觉：双杀交叉刀刃、三杀冲击波、四杀及以上刃环齐发。
export const chainKind = chain => chain >= 4 ? 'quad' : chain === 3 ? 'triple' : chain === 2 ? 'double' : '';
export const iconMarkup = kind => killIcons[kind] ?? killIcons.kill;

/**
 * Create one reusable feedback layer inside the host element.
 * award() accepts already-resolved kill facts so every mode can share the
 * same rendering while keeping its own scoring and wording.
 */
export function createKillFeedback(host) {
  const bannerShell = document.createElement('div');
  bannerShell.className = 'battle-banner-shell';
  const banner = document.createElement('div');
  banner.className = 'battle-banner';
  banner.setAttribute('aria-live', 'polite');
  bannerShell.append(banner);
  const killflash = document.createElement('div');
  killflash.className = 'battle-killflash';
  killflash.setAttribute('aria-hidden', 'true');
  const awards = document.createElement('div');
  awards.className = 'battle-awards';
  host.append(bannerShell, killflash, awards);

  function showBanner(text, kind = 'kill', detail = '', chain = 1) {
    // Rebuild the icon layer for every kill so the stroke draw, double rings
    // and light sweep replay even for two kills in the same second.
    const chainFxMarkup = chain > 1
      ? ''
      : '<i class="battle-banner-ring ring-a" aria-hidden="true"></i><i class="battle-banner-ring ring-b" aria-hidden="true"></i>';
    banner.innerHTML = '<i class="battle-banner-icon" aria-hidden="true">' + iconMarkup(kind)
      + '</i><span class="battle-banner-copy"><b></b><small></small></span>'
      + chainFxMarkup
      + '<i class="battle-banner-scar" aria-hidden="true"></i>';
    banner.dataset.kind = kind;
    banner.dataset.rendered = '1';
    bannerShell.classList.remove('glow-run', 'glow-strong');
    if (chain > 1) {
      const tier = Math.min(4, chain);
      banner.dataset.chain = String(tier);
      bannerShell.dataset.chain = String(tier);
      if (tier >= 4) bannerShell.classList.add('glow-strong');
      void bannerShell.offsetWidth;
      bannerShell.classList.add('glow-run');
    } else {
      delete banner.dataset.chain;
      delete bannerShell.dataset.chain;
    }
    banner.querySelector('.battle-banner-copy b').textContent = text;
    const detailEl = banner.querySelector('.battle-banner-copy small');
    detailEl.textContent = detail;
    detailEl.hidden = !detail;
    banner.classList.remove('show');
    void banner.offsetWidth;
    banner.classList.add('show');
    // 连杀不再触发全屏闪光，光效只留在图标周围。
    if (chain <= 1) {
      killflash.dataset.kind = kind;
      killflash.classList.remove('show');
      void killflash.offsetWidth;
      killflash.classList.add('show');
    } else {
      killflash.classList.remove('show');
    }
  }

  function award({
    assist = false, head = false, grenade = false, chain = 1, points = null,
    targetName = '', headline = '', detail = '', label = '',
  } = {}) {
    const tier = Math.max(1, chain);
    const tierKind = tier > 1 ? chainKind(tier) : '';
    const kind = assist ? 'assist' : tierKind || (grenade ? 'grenade' : head ? 'head' : 'kill');
    const result = label || (assist ? '助攻'
      : tier > 1 ? multiKillName(tier) + (head ? ' · 爆头' : '') + (grenade ? ' · 手雷' : '')
      : grenade ? '高爆手雷击杀'
      : head ? '爆头击杀' : '击杀');
    const title = headline || (assist ? '助攻'
      : tier > 1 ? multiKillName(tier) : grenade ? '高爆手雷 · 击杀' : head ? '爆头击杀' : '击杀');
    const sub = detail || (tier > 1 ? [head ? '爆头' : '', grenade ? '手雷' : ''].filter(Boolean).join(' · ') : '');
    const row = document.createElement('div');
    const pointsEl = document.createElement('b'), caption = document.createElement('span');
    const glyph = document.createElement('i');
    glyph.className = 'battle-award-icon';
    glyph.setAttribute('aria-hidden', 'true');
    glyph.innerHTML = iconMarkup(kind);
    row.classList.add('award-' + kind);
    if (tier > 1) row.dataset.chain = String(Math.min(6, tier));
    if (points !== null && points !== undefined) pointsEl.textContent = '+' + points;
    else pointsEl.hidden = true;
    caption.textContent = result + (targetName ? '　' + targetName : '');
    row.append(glyph, pointsEl, caption);
    awards.append(row);
    if (awards.children.length > 3) awards.firstChild.remove();
    row.addEventListener('animationend', () => row.remove(), {once:true});
    showBanner(title, kind, sub, tier);
    return kind;
  }

  function reset() {
    awards.replaceChildren();
    banner.classList.remove('show');
    banner.textContent = '';
    delete banner.dataset.kind;
    delete banner.dataset.rendered;
    delete banner.dataset.chain;
    delete bannerShell.dataset.chain;
    bannerShell.classList.remove('glow-run', 'glow-strong');
    killflash.classList.remove('show');
    delete killflash.dataset.kind;
  }

  return {banner, bannerShell, killflash, awards, showBanner, award, reset};
}
