import { market, buy, orders, issueOrder, radio } from './demolition.js';
import { gearName, card, imageOf, lockerData, rememberGear, icon, cue, portrait } from './field-ui.js';
import { weapons } from './weapons.js';

function specs(id) {
  const { damage, pellets, interval, capacity } = weapons[id];
  return [
    ['伤害', pellets > 1 ? damage + '×' + pellets : damage, damage * pellets / 320],
    ['射速', Math.round(60000 / interval), 50 / interval],
    ['弹量', capacity, capacity / 200],
  ].map(([label, value, ratio]) =>
    `<div>${label}<b>${value}</b><meter max="1" value="${ratio}"></meter></div>`
  ).join('');
}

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
      !me.alive
    )
      return close(false);
    const mates = m.actors.filter((a) => a.team === me.team && a.alive && a.id);
    const expired = !m.countdown;
    if (expired && filter === 3) filter = 0;
    if (recipient && !mates.some(a => a.id === recipient)) recipient = 0;
    const key = [
      expired,
      me.owned,
      filter,
      round.choice,
      round.shop,
      recipient,
      me.cash,
      feedback,
      ...mates.map((a) => a.id + ':' + a.owned),
    ].join('/');
    const remaining = expired ? '采购结束' : '0:' + String(Math.ceil(m.countdown)).padStart(2, '0');
    if (signature === key) {
      const clock = modal.querySelector('time');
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
    // Keep card elements in place so selection cannot interrupt a native double-click.
    if (!modal.querySelector('.shop-shell')) {
      modal.innerHTML = `
        <section class="shop-shell">
          <header>${icon(2)} 采购 · R${round.round}<time></time>
            <nav>${tabs.map((name,i) => `<button data-filter="${i}">${name}</button>`).join('')}</nav>
            <strong></strong><button data-close>返回 <kbd>B</kbd></button>
          </header>
          <div class="inventory">
            ${market.map(([id],i) => card(id, '', (i+1)%10)).join('')}
            <p hidden>此分类暂无装备</p>
          </div>
          <aside class="purchase-info">
            <h3></h3><img class="hero-gear" alt="">
            <div class="gear-specs"></div>
            <div class="balance"></div>
            <label><select aria-label="接收人"></select></label>
            <button class="amber-btn" data-buy></button>
            <button data-repeat></button>
            <p role="status"></p>
          </aside>
          <footer></footer>
        </section>`;
    }
    const [id, price] = market[round.choice];
    const target = m.actors[recipient];
    const owned = target.owned === id;
    const reason = expired ? '采购结束' : owned ? '已持有' : me.cash < price ? '余额不足' : '';
    const find = selector => modal.querySelector(selector);
    find('.shop-shell').classList.toggle('expired',expired);
    find('time').textContent = remaining;
    find('header strong').textContent = '$' + me.cash;
    modal.querySelectorAll('[data-filter]').forEach((b,i) => {
      b.setAttribute('aria-pressed',filter === i);
      b.disabled = expired && i === 3;
    });
    let visible = 0;
    modal.querySelectorAll('.gear').forEach((b, i) => {
      const [key, cost] = market[i], held = target.owned === key;
      b.hidden = filter === 1 ? !history.favorites.includes(key)
        : filter === 2 ? !history.recent.includes(key)
        : filter === 3 ? cost > me.cash || held : false;
      visible += Number(!b.hidden);
      b.setAttribute('aria-pressed', i === round.choice);
      b.classList.toggle('costly', !held && cost > me.cash);
      b.classList.toggle('owned', held);
      b.querySelector('b').textContent = held ? '✓ 已持有' : '$' + cost;
      b.title = expired ? '采购结束' : held ? '已持有' : cost > me.cash ? '余额不足' : recipient ? '双击赠送' : '双击购买';
    });
    find('.inventory p').hidden = !!visible;
    find('h3').textContent = gearName(id);
    find('.hero-gear').src = imageOf(id);
    find('.gear-specs').innerHTML = specs(id);
    find('.balance').textContent = owned || expired ? '余额  $' + me.cash
      : me.cash < price ? '还差  $' + (price-me.cash) : '$' + me.cash + '   →   $' + (me.cash-price);
    const select = find('select');
    select.replaceChildren(new Option('自己',0), ...mates.map(a =>
      new Option(a.name+'　'+(a.owned ? gearName(a.owned) : a.request ? '请求 '+gearName(a.request) : '副武器')+'　$'+a.cash,a.id)));
    select.value = recipient;
    select.disabled = expired;
    find('[data-buy]').disabled = !!reason;
    find('[data-buy]').textContent = reason || (recipient ? '赠送 · '+target.name : '购买')+'　$'+price;
    find('[data-repeat]').disabled = expired || last == null;
    find('[data-repeat]').textContent = '上次 · ' + (last == null ? '—' : gearName(market[last][0]));
    find('[role=status]').textContent = expired ? '' : feedback;
    const squad = [me,...mates];
    find('footer').innerHTML = `
      <b>全队 ${squad.reduce((sum,a)=>sum+a.cash,0)}</b>
      <div class="buyers">${squad.map(a => `
        <button data-to="${a.id}" aria-pressed="${recipient===a.id}" ${expired?'disabled':''}
          title="${a.id?a.name:'自己'} · ${a.request?'请求 '+gearName(a.request):a.owned?gearName(a.owned):'副武器'}">
          <img src="${portrait(a.id)}" alt="${a.id?a.name:'自己'}">
          ${a.request?'<i>!</i>':a.owned?'<i>✓</i>':''}
        </button>`).join('')}</div>
      <span>${expired?'对局进行中':recipient?'双击赠送':'双击购买'}</span>`;
  }
  function purchase(gift = false) {
    if (!round?.shop || !getBattle().match.countdown) return;
    const m = getBattle().match,
      me = m.actors[0],
      i = round.choice;
    const to = recipient || gift;
    if (!buy(m, me, i, to)) {
      feedback = to ? '无法赠送' : '';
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
    if (!b || !round || b.disabled || e.detail > 1) return;
    if (b.hasAttribute('data-to')) {
      recipient = Number(b.dataset.to);
      feedback = '';
      paint();
      return;
    }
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
  modal.ondblclick = (e) => {
    const b = e.target.closest('button.gear');
    if (!round?.shop || !b || b.value !== market[round.choice][0]) return;
    if (!modal.querySelector('[data-buy]').disabled) purchase();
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
