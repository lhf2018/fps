import { market, buy, orders, issueOrder, radio } from './demolition.js';
import { gearName, card, imageOf, lockerData, rememberGear, icon, cue } from './field-ui.js';

export function fieldMenu(root, getBattle, unlock, lock, equip) {
  const modal = document.createElement('section');
  modal.className = 'field-menu';
  modal.hidden = true;
  root.append(modal);
  let history;
  const tabs = ['全部', '已收藏', '最近装备', '可购买'];
  let round,
    recipient,
    last,
    feedback = '',
    signature,
    filter = 0;
  function close(relock = true) {
    if (!round) return;
    root.classList.remove('in-field-menu');
    round.menu = round.shop = false;
    round = null;
    modal.hidden = true;
    modal.replaceChildren();
    signature = null;
    if (relock) lock();
  }
  function open(shop) {
    const m = getBattle().match;
    if (!m.demolition || m.demolition.winner || !m.actors[0].alive || (shop && !m.countdown)) return;
    unlock();
    root.classList.add('in-field-menu');
    round = m.demolition;
    round.shop = shop;
    round.menu = !shop;
    history = lockerData();
    filter = 0;
    recipient = 0;
    feedback = '';
    modal.hidden = false;
    paint();
  }
  function paint() {
    if (!round) return;
    const m = getBattle().match,
      me = m.actors[0];
    if (
      m.demolition !== round ||
      (!round.shop && !round.menu) ||
      round.winner ||
      !me.alive ||
      (round.shop && !m.countdown)
    )
      return close(false);
    const mates = m.actors.filter((a) => a.team === me.team && a.alive && a.id);
    const key = [
      filter,
      round.choice,
      round.shop,
      recipient,
      me.cash,
      feedback,
      ...mates.map((a) => a.id + ':' + a.owned),
    ].join('/');
    if (signature === key) {
      const clock = modal.querySelector('time');
      const remaining = Math.ceil(m.countdown) + ' 秒';
      if (clock && clock.textContent !== remaining) clock.textContent = remaining;
      return;
    }
    signature = key;
    if (!round.shop) {
      modal.innerHTML =
        '<div class="orders"><strong>指挥小队<br>' +
        mates.length +
        ' 人可响应</strong>' +
        orders
          .map(
            (v, i) =>
              '<button data-order="' +
              i +
              '" style="--x:' +
              Math.sin((i * Math.PI) / 3) * 17 +
              'vh;--y:' +
              -Math.cos((i * Math.PI) / 3) * 17 +
              'vh">' +
              icon(i) +
              ' ' +
              (i || 6) +
              ' ' +
              v +
              '</button>',
          )
          .join('') +
        '<button data-close>取消</button></div>';
      return;
    }
    const [id, price] = market[round.choice],
      target = m.actors[recipient];
    const reason = target.owned === id ? '已持有' : me.cash < price ? '余额不足' : '';
    modal.innerHTML =
      '<section class="shop-shell"><header>' +
      icon(2) +
      ' 装备采购　 /　 第 ' +
      round.round +
      ' 回合 <time>' +
      Math.ceil(m.countdown) +
      ' 秒</time><nav>' +
      tabs
        .map(
          (name, i) =>
            '<button data-filter="' + i + '" aria-pressed="' + (filter === i) + '">' + name + '</button>',
        )
        .join('') +
      '</nav><strong>$' +
      me.cash +
      '</strong><button data-close>返回　B</button></header>' +
      '<div class="inventory">' +
      market.map(([k, c], i) => card(k, target.owned === k ? '已持有' : '$' + c, (i + 1) % 10)).join('') +
      '</div>' +
      '<aside class="purchase-info"><h3>' +
      gearName(id) +
      '</h3><img class="hero-gear" src="' +
      imageOf(id) +
      '">' +
      '<p>购买后余额　' +
      (me.cash < price ? '还差 $' + (price - me.cash) : '$' + (me.cash - price)) +
      '</p>' +
      '<label>接收人<select><option value="0">自己</option>' +
      mates
        .map(
          (a) =>
            '<option value="' +
            a.id +
            '">' +
            a.name +
            '　' +
            (a.owned ? gearName(a.owned) : a.request ? '请求 ' + gearName(a.request) : '副武器') +
            '　$' +
            a.cash +
            '</option>',
        )
        .join('') +
      '</select></label>' +
      '<button class="amber-btn" data-buy ' +
      (reason ? 'disabled' : '') +
      '>' +
      (reason || (recipient ? '赠送给 ' + target.name : '确认购买') + '　$' + price) +
      '</button>' +
      '<button data-repeat ' +
      (last == null ? 'disabled' : '') +
      '>上次购买　' +
      (last == null ? '—' : gearName(market[last][0])) +
      '</button><p role="status">' +
      feedback +
      '</p></aside>' +
      '<footer>全队 $' +
      (me.cash + mates.reduce((n, a) => n + a.cash, 0)) +
      '　主武器就绪 ' +
      [me, ...mates].filter((a) => a.owned).length +
      '/' +
      (mates.length + 1) +
      '　' +
      mates
        .filter((a) => a.request)
        .map((a) => a.name)
        .join('、') +
      (mates.some((a) => a.request) ? ' 请求支援' : '') +
      '</footer></section>';
    modal.querySelector('select').value = recipient;
    let visible = 0;
    modal.querySelectorAll('.gear').forEach((b, i) => {
      b.hidden =
        filter === 1
          ? !history.favorites.includes(b.value)
          : filter === 2
            ? !history.recent.includes(b.value)
            : filter === 3
              ? market[i][1] > me.cash
              : false;
      visible += Number(!b.hidden);
      b.setAttribute('aria-pressed', i === round.choice);
      if (market[i][1] > me.cash) {
        b.classList.add('costly');
        b.title = '余额不足';
      }
    });
    if (!visible) modal.querySelector('.inventory').insertAdjacentHTML('beforeend', '<p>此分类暂无装备</p>');
  }
  function purchase(gift = false) {
    if (!round?.shop || !getBattle().match.countdown) return close(false);
    const m = getBattle().match,
      me = m.actors[0],
      i = round.choice;
    const to = recipient || gift;
    if (!buy(m, me, i, to)) {
      feedback = '未购买 · 检查余额和接收人';
      cue('error');
      paint();
      return;
    }
    last = i;
    cue('confirm');
    if (to) {
      feedback = '已赠送 ' + (recipient ? m.actors[recipient].name : '队友') + ' · ' + gearName(market[i][0]);
      paint();
      return;
    }
    rememberGear(me.weapon);
    equip(me.weapon);
    radio(m, '已装备 ' + gearName(me.weapon) + ' · 余额 $' + me.cash);
    close();
  }
  function order(i) {
    issueOrder(getBattle().match, i);
    close();
  }
  modal.onchange = (e) => {
    recipient = Number(e.target.value);
    feedback = '';
    paint();
  };
  modal.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b || !round || e.detail > 1) return;
    if (b.hasAttribute('data-filter')) {
      filter = Number(b.dataset.filter);
      paint();
      return;
    }
    if (b.hasAttribute('data-close')) return close();
    if (b.hasAttribute('data-order')) return order(Number(b.dataset.order));
    if (b.hasAttribute('data-buy')) return purchase();
    round.choice = b.hasAttribute('data-repeat') ? last : market.findIndex(([k]) => k === b.value);
    feedback = '';
    paint();
  };
  return {
    open,
    close,
    paint,
    get active() {
      return !!round;
    },
    key(e) {
      if (e.repeat) return;
      const k = e.code;
      if (k === 'Escape' || k === 'KeyB' || k === 'KeyZ') return close();
      if (round.menu) {
        if (/^Digit[1-6]$/.test(k)) order(+k.at(-1) % 6);
        return;
      }
      if (/^Digit[0-9]$/.test(k)) {
        round.choice = (Number(k.at(-1)) + 9) % 10;
        paint();
      }
      if (['Enter', 'NumpadEnter', 'KeyG'].includes(k)) purchase(k === 'KeyG');
    },
  };
}
