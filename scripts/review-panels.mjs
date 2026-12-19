// Run against a Vite development server. Exercise the real HUD, shop and
// settlement modules with deterministic matches, independently of WebGL.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
const browser = await chromium.launch();
const base = process.env.RANGE_URL || 'http://localhost:5186/';
try {
  const p = await browser.newPage(),
    errors = [];
  p.on('pageerror', (e) => {
    console.error(e.stack);
    errors.push(e.message);
  });
  p.setDefaultTimeout(10000);
  await p.route('**/src/game.js*', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: 'export async function startGame(){await new Promise(r=>window.finishLoading=r)}',
    }),
  );
  await p.goto(base + 'play.html?mode=battle&battleType=demolition&light=day&battleSize=12', {
    waitUntil: 'commit',
  });
  await p.waitForFunction(() => window.finishLoading !== undefined);
  for (const width of [1280, 1920, 2560]) {
    await p.setViewportSize({ width, height: (width * 9) / 16 });
    await p.waitForTimeout(400);
    await p.screenshot({ path: 'artifacts/review/panel-' + width + '-load.jpg', quality: 88 });
  }
  await p.evaluate(() => window.finishLoading());
  await p.waitForSelector('#range[data-loading=false]', { state: 'attached' });
  await p.evaluate(async () => {
    const { createBattleHud } = await import('/src/battle-hud.js');
    const { fieldMenu } = await import('/src/field-menu.js');
    const { createMatch, createActor, respawnActor, getScoreboard, killActor } =
      await import('/src/battle-combat.js');
    const { beginRound, equipRound } = await import('/src/demolition.js');
    const { callSign } = await import('/src/call-signs.js');
    const { createReplay } = await import('/src/battle-replay.js');
    const range = document.querySelector('#range');
    document.querySelector('#overlay').hidden = true;
    const hud = createBattleHud(
      [],
      () => {},
      () => {},
    );
    let b;
    const shop = fieldMenu(
      range,
      () => b,
      () => {},
      () => {},
      () => {},
    );
    function start() {
      document.querySelector('#settlement').hidden = true;
      const m = createMatch('easy', 'demolition');
      for (let i = 0; i < 24; i++) {
        const a = createActor(i, i < 12 ? 'blue' : 'red', callSign(i));
        m.actors.push(a);
        respawnActor(a, { x: i, z: -i }, 0, true);
      }
      beginRound(m, 12, () => 0.3);
      m.countdown = 12;
      for (const a of m.actors) equipRound(m, a);
      b = {
        match: m,
        player: m.actors[0],
        feed: [],
        replay: createReplay(),
        getScoreboard: () => getScoreboard(m),
      };
      hud.reset(true);
      hud.update(b);
    }
    window.testPanels = {
      start,
      hud,
      shop,
      get battle() {
        return b;
      },
      death() {
        const m = b.match,
          r = b.replay;
        m.countdown = 0;
        for (let t = 0; t < 150; t++) {
          m.time = t / 30;
          r.capture(m);
        }
        killActor(m, b.player, m.actors[12], (type, a, c, value) =>
          r.record({ type, actor: a.id, target: c.id, time: m.time, value, weapon: a.weapon }),
        );
        m.time += 0.1;
        r.capture(m);
        hud.update(b);
        hud.openLoadout('carbine');
        hud.startKillcam(r.clip(5.2));
      },
      finish() {
        const m = b.match;
        m.result = 'red';
        m.scores.red = 4;
        document.querySelector('#settlement').dataset.tone = 'defeat';
        hud.finish(b);
        document.querySelector('#settlement').hidden = false;
      },
    };
  });
  for (const width of [1280, 1920, 2560]) {
    const height = (width * 9) / 16;
    await p.setViewportSize({ width, height });
    async function check(label, selector) {
      await p.waitForTimeout(320);
      const box = await p.locator(selector).first().boundingBox();
      assert.ok(
        box &&
          box.x >= -1 &&
          box.y >= -1 &&
          box.y + box.height <= height + 1 &&
          box.x + box.width <= width + 1,
        label + JSON.stringify(box),
      );
      await p.screenshot({ path: 'artifacts/review/panel-' + width + '-' + label + '.jpg', quality: 88 });
    }
    await p.evaluate(() => {
      testPanels.start();
      testPanels.shop.open(true);
    });
    await check('shop', '.shop-shell');
    await p.dblclick('.shop-shell .gear[value=l96]');
    assert.ok(await p.locator('[data-buy]').isDisabled());
    assert.equal(await p.evaluate(() => testPanels.battle.player.cash),800);
    await p.click('.shop-shell .gear[value=smg]');
    await p.selectOption('.shop-shell select', '1');
    await p.click('[data-buy]');
    assert.deepEqual(
      await p.evaluate(() => [testPanels.battle.player.cash, testPanels.battle.match.actors[1].owned]),
      [0, 'smg'],
    );
    assert.ok(await p.locator('[data-buy]').isDisabled());
    await p.evaluate(() => {
      testPanels.battle.match.countdown = 0;
      testPanels.shop.paint();
    });
    assert.ok(await p.locator('.field-menu').isVisible());
    assert.ok(await p.locator('[data-buy]').isDisabled());
    await p.click('[data-close]');
    await p.evaluate(() => {
      testPanels.start();
      testPanels.battle.player.cash = 3500;
      testPanels.shop.open(true);
    });
    await p.click('.shop-shell .gear[value=smg]');
    assert.equal(await p.evaluate(() => testPanels.battle.player.cash),3500);
    await p.dblclick('.shop-shell .gear[value=carbine]');
    assert.deepEqual(await p.evaluate(() => [testPanels.battle.player.owned,testPanels.battle.player.cash]),['carbine',1200]);
    assert.ok(await p.locator('.field-menu').isHidden());
    await p.evaluate(() => {
      testPanels.shop.open(true);
    });
    await p.click('.shop-shell [data-filter="3"]');
    assert.equal(await p.locator('.shop-shell .gear:visible').count(),2);
    await p.evaluate(() => {
      testPanels.battle.match.countdown = 0;
      testPanels.shop.paint();
    });
    assert.ok(await p.locator('.shop-shell [data-filter="3"]').isDisabled());
    await p.dblclick('.shop-shell .gear[value=smg]');
    await p.evaluate(() => testPanels.shop.key({code:'Enter'}));
    assert.equal(await p.evaluate(() => testPanels.battle.player.cash),1200);
    await check('expired','.shop-shell');
    await p.evaluate(() => testPanels.shop.key({code:'KeyB'}));
    assert.ok(await p.locator('.field-menu').isHidden());
    await p.evaluate(() => {
      testPanels.hud.board(true);
      testPanels.hud.update(testPanels.battle);
    });
    await check('board', '.battle-board');
    await p.evaluate(() => {
      testPanels.hud.board(false);
      testPanels.death();
    });
    await p.click('.killcam footer button:first-of-type');
    await p.click('.killcam footer button:nth-of-type(2)');
    const seek = p.locator('.killcam footer input');
    const bar = await seek.boundingBox();
    await p.mouse.move(bar.x + bar.width * 0.25, bar.y + 3);
    await p.mouse.down();
    await p.mouse.move(bar.x + bar.width * 0.65, bar.y + 3, { steps: 8 });
    await p.mouse.up();
    assert.ok(Number(await seek.inputValue()) > 2);
    await p.click('.killcam [data-tab="1"]');
    assert.equal(await p.locator('.killcam .gear:visible').count(), 0);
    await p.click('.killcam [data-tab="0"]');
    await p.click('.killcam .gear[value=lmg]');
    await p.click('.respawn-preview button:first-of-type');
    assert.equal(await p.evaluate(() => testPanels.hud.respawnWeapon), 'carbine');
    await p.click('.killcam .gear[value=lmg]');
    await check('selection', '[data-equip]');
    const colors=await p.locator('.respawn-tabs [aria-pressed=true]').evaluate(el=>{
      const style=getComputedStyle(el);
      return [style.color,style.backgroundColor];
    });
    assert.notEqual(colors[0],colors[1]);
    await p.click('[data-equip]');
    assert.equal(await p.evaluate(() => testPanels.hud.respawnWeapon), 'lmg');
    await p.click('.killcam footer button:last-child');
    await check('spectator', '.demolition-info');
    await p.evaluate(() => testPanels.finish());
    await p.click('.settle-actions button:first-child');
    await p.waitForSelector('.settle-card[data-phase=summary]');
    await check('summary', '#next-round');
    await p.click('.battle-report button:first-of-type');
    await p.click('.battle-viewer.full footer button:first-of-type');
    await check('archive', '.battle-viewer.full');
    await p.click('.battle-viewer.full footer button:last-of-type');
    console.log(width, 'PASS');
  }
  await p.setViewportSize({width:1280,height:720});
  for (const type of ['control','chapter','survival','tdm']) {
    await p.evaluate(async type => {
      const {createMatch} = await import('/src/battle-combat.js');
      const {startOperation} = await import('/src/operations.js');
      testPanels.start();
      const {battle,hud}=testPanels;
      const m=createMatch('easy',type);
      m.actors=battle.match.actors;
      battle.match=m;
      m.time=1;
      startOperation(m);
      if (m.zones) {
        m.zones[0].owner='blue';
        m.zones[1].owner='red';
        m.zones[2].contested=true;
      }
      if (m.chapter) Object.assign(m.chapter,{index:1,seconds:1.5});
      hud.reset(true);
      hud.update(battle);
    },type);
    const strip=p.locator('.operation-strip');
    assert.ok(await strip.isVisible());
    assert.ok(await strip.getAttribute('aria-label'));
    if (type==='control') assert.equal(await strip.locator('.zone').count(),3);
    if (type==='chapter') assert.equal(await strip.locator('progress').evaluate(el=>el.position),.5);
    if (type==='tdm') assert.equal(await strip.locator('progress').count(),1);
    await strip.screenshot({path:'artifacts/review/'+type+'-strip.png'});
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
