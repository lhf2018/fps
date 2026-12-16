import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const output = process.env.RANGE_SCREENSHOTS || join(tmpdir(), 'range60-upgrade');
await mkdir(output, { recursive: true });
const base = process.env.RANGE_URL || 'http://127.0.0.1:5173/';
const browser = await chromium.launch({ headless: process.env.RANGE_HEADLESS === '1', args: [...(process.platform==='win32' ? ['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist'] : []), '--enable-unsafe-swiftshader'] });
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  p.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e);
  });
  p.on('console', (m) => {
    if (m.type() === 'warning' && m.text().includes('loading failed')) console.error(m.text());
  });
  const shot = (name) =>
    p.screenshot({ path: join(output, 'battle-' + name + '.jpg'), type: 'jpeg', quality: 86 });
  // Run the isolated audio test before the live match so it cannot expire in a background tab.
  const m4 = await browser.newPage();
  await m4.goto(new URL('./play.html?mode=training&primary=m4a1&quality=performance&debug=1&fullscreen=0',base).href);
  await m4.locator('#action:enabled').waitFor({timeout:460000});
  await m4.bringToFront();
  await m4.locator('#action').click();
  await m4.waitForFunction(()=>document.pointerLockElement && rangeDebug.getAudioState().context === 'running');
  await m4.mouse.click(400,300);
  await m4.waitForFunction(()=>rangeDebug.stats().shots > 0);
  assert.deepEqual(await m4.evaluate(()=>rangeDebug.getAudioState().lastShot),
    {requested:'shot-m4a1',recording:'shot-m4a1',route:'player-direct'});
  await m4.close();
  await p.goto(base + '?mode=battle&debug=1&quality=performance&light=day&fullscreen=0');
  await p.locator('[data-mission="tdm"]').click();
  await p.locator('#dockMeta [data-config]').first().click();
  const size=p.locator('[data-field="team"]');
  assert.equal(await size.locator('[aria-pressed=true]').getAttribute('data-value'),'6');
  await size.locator('[data-value="8"]').click();
  assert.equal(await size.locator('[aria-pressed=true]').getAttribute('data-value'),'8');
  await size.locator('[data-value="6"]').click();
  await p.locator('[data-field="goal"] [data-value="100"]').click();
  await p.locator('#dcClose').click();
  await shot('01-launcher');
  await p.locator('#deploy').click();
  await p.locator('#action:enabled').waitFor({ timeout: 460000 });
  await p.waitForFunction(()=>!!window.rangeDebug,undefined,{timeout:460000});
  await p.bringToFront();
  await p.locator('#action').click();
  await p.waitForFunction(() => document.pointerLockElement && rangeDebug.stats().state === 'playing');
  // The live match starts with a three-second countdown; debug resets skip it.
  await p.waitForFunction(() => (rangeDebug.getMatchState()?.countdown ?? 0) < 0.01, undefined, { timeout: 30000 });
  await p.waitForFunction(()=>rangeDebug.getAudioState().samples.includes('shot-m4a1'));
  const audio = await p.evaluate(()=>rangeDebug.getAudioState());
  assert.equal(audio.context,'running');
  assert.equal(audio.error,null);
  await p.mouse.click(720,450);
  await p.waitForFunction(()=>rangeDebug.getAudioState().lastShot?.recording === 'shot-ax');
  assert.equal(await p.evaluate(()=>rangeDebug.getAudioState().lastShot.route),'player-direct');

  await p.bringToFront();
  if (!await p.evaluate(()=>document.pointerLockElement !== null)) {
    await p.locator('#action').click();
    await p.waitForFunction(()=>document.pointerLockElement);
  }
  const levels=await p.evaluate(async()=>{
    const {RangeAudio}=await import('/src/synth-audio.js');
    async function render(gain,pan){
      const context=new OfflineAudioContext(2,48000,48000);
      const sound=new RangeAudio(context);
      await sound.loadGunshots();
      sound.play('shot-ax',gain,pan,1,true);
      if(sound.diagnostics().lastRecording !== 'shot-ax') throw Error('AX sample fallback');
      const result=await context.startRendering();
      const left=result.getChannelData(0),right=result.getChannelData(1);
      const rms=ch=>Math.sqrt(ch.reduce((sum,v)=>sum+v*v,0)/ch.length);
      let peak=0,clipped=0;
      for(let i=0;i<left.length;i++){
        const a=Math.max(Math.abs(left[i]),Math.abs(right[i]));
        if(a>peak) peak=a;
        if(a>=.999) clipped++;
      }
      const start=Math.floor(context.sampleRate*.03),end=Math.floor(context.sampleRate*.4);
      let tail=0;
      for(let i=start;i<end;i++){
        const v=(left[i]+right[i])*.5;
        tail+=v*v;
      }
      return {rms:[rms(left),rms(right)],peak,clipped,tail:Math.sqrt(tail/(end-start))};
    }
    return {near:await render(.8,-.85),far:await render(.16,.85)};
  });
  assert.ok(levels.near.rms[0] > levels.near.rms[1]*2);
  assert.ok(levels.far.rms[1] > levels.far.rms[0]*2);
  assert.ok(levels.near.rms[0] > levels.far.rms[1]*2);
  // The close-mic recordings are only ~15 ms of crack; the range layer and
  // body must carry the report past that without clipping the player bus.
  assert.ok(levels.near.peak < .99);
  assert.equal(levels.near.clipped, 0);
  assert.ok(levels.near.tail > .01);
  assert.ok(levels.near.tail > levels.far.tail * 3);
  await p.keyboard.press('F3');
  await p.waitForFunction(()=>document.querySelector('.render-stats').textContent.includes('shaders'));
  assert.match(await p.locator('.render-stats').innerText(),/FPS.*CPU.*GPU.*calls.*mirror.*scale/);
  await shot('02-hud');
  await p.keyboard.press('F3');
  await p.evaluate(() => { rangeDebug.startBattle(); rangeDebug.step(1.6); });
  const picker = p.locator('.respawn-loadout');
  let lastWeapon = 'carbine';
  for (const [key, expected, capacity] of [['2','m4a1',30],['3','l96',5],['4','shotgun',6],[null,'shotgun',6],['1','carbine',30]]) {
    await p.evaluate(() => { rangeDebug.forceKill(0); rangeDebug.step(.25); });
    const replay = p.locator('.battle-viewer.killcam:visible');
    await replay.waitFor();
    assert.ok(await picker.isVisible());
    assert.equal(await picker.locator('[aria-pressed=true]').getAttribute('value'), lastWeapon);
    if (key) await p.keyboard.press(key);
    assert.equal(await picker.locator('[aria-pressed=true]').getAttribute('value'), expected);
    assert.ok(await p.locator('.battle-viewer.killcam').isVisible());
    if (key === '2') await shot('respawn-loadout');
    await p.keyboard.press('f');
    await p.evaluate(() => rangeDebug.step(.05));
    const respawn = await p.evaluate(() => rangeDebug.stats());
    assert.equal(respawn.weapon, expected);
    assert.equal(respawn.ammo, capacity);
    assert.ok(await picker.isHidden());
    if (expected === 'l96') {
      const previousShots = (await p.evaluate(()=>rangeDebug.stats())).shots;
      const cycling = await p.evaluate(() => {
        const d = rangeDebug;
        d.fire();
        d.step(.28);
        d.reload();
        d.fire();
        d.stepTicks();
        return d.stats();
      });
      assert.deepEqual([cycling.ammo,cycling.shots,cycling.reloadProgress], [4,previousShots+1,0]);
      assert.ok(cycling.boltProgress > .2);
      await shot('awm-bolt');
      const empty = await p.evaluate(() => {
        const d = rangeDebug;
        for (let n=0; n<4; n++) {
          d.step(1.12);
          d.fire();
          d.stepTicks();
        }
        d.step(1.1);
        return d.stats();
      });
      assert.deepEqual([empty.ammo,empty.shots,empty.reserve], [0,previousShots+5,35]);
      const loaded = await p.evaluate(() => {
        const d = rangeDebug;
        d.reload();
        d.step(2.45);
        return d.stats();
      });
      assert.deepEqual([loaded.ammo,loaded.reserve], [5,30]);
    }
    await p.evaluate(() => rangeDebug.step(1.6));
    lastWeapon = expected;
  }
  for(const zone of ['head','body','arm','shoulder','leg']){
    await p.evaluate(zone=>{
      const d=rangeDebug;
      d.startBattle();
      d.step(1.6);
      const a=d.getMatchState().actors[6];
      d.damageActor(6,0,zone==='leg' ? 70 : 25,zone);
      d.lookAt(a.x,a.y-.25,a.z);
      d.step(.05);
    },zone);
    const a=await p.evaluate(()=>rangeDebug.getMatchState().actors[6]);
    assert.equal(a.hitZone,zone);
    if(zone==='leg') assert.ok(a.downUntil>1.65);
  }
  await p.evaluate(() => rangeDebug.startBattle());
  assert.equal(await p.evaluate(()=>rangeDebug.getMatchState().goal),100);
  assert.equal(await p.locator('#battle-hud meter').count(),2);
  assert.equal(await p.evaluate(() => rangeDebug.getScoreboard().length), 12);
  await p.evaluate(() => rangeDebug.step(9));
  const snapshot = () => p.evaluate(() => rangeDebug.getMatchState());
  const m = await snapshot();
  assert.ok(
    await p.evaluate(() =>
      rangeDebug.getScoreboard().some((a) => a.weapons.carbine.shots || a.weapons.shotgun.shots),
    ),
  );
  const enemy = m.actors.find((a) => a.team === 'red' && a.alive);
  await p.evaluate((a) => {
    const allies = rangeDebug.getMatchState().actors.filter((b) => b.id && b.team === 'blue' && b.alive);
    const ally = allies.sort(
      (u, v) => Math.hypot(u.x - a.x, u.z - a.z) - Math.hypot(v.x - a.x, v.z - a.z),
    )[0];
    const length = Math.max(1, Math.hypot(ally.x - a.x, ally.z - a.z));
    for (const side of [1, -1]) {
      if (
        rangeDebug.place(
          ally.x + (3 * (ally.x - a.x)) / length + side * 1.6,
          ally.z + (3 * (ally.z - a.z)) / length,
        )
      )
        break;
    }
    rangeDebug.lookAt(a.x, 1.4, a.z);
  }, enemy);
  await shot('03-engagement');
  // Set a repeatable line of fire and use the player's normal weapon path.
  const fired = await p.evaluate(() => {
    const d = rangeDebug;
    for (const e of d.getMatchState().actors.filter((a) => a.team === 'red' && a.alive)) {
      for (const [dx, dz] of [
        [0, 2],
        [2, 0],
        [0, -2],
        [-2, 0],
      ]) {
        if (!d.place(e.x + dx, e.z + dz)) continue;
        const before = d.getBattleStats().kills;
        for (let n = 0; n < 7; n++) {
          const target = d.getMatchState().actors[e.id];
          d.lookAt(target.x, target.y - 0.1, target.z);
          d.fire();
          d.step(0.12);
          if (d.getBattleStats().kills > before) return {id:e.id,position:d.stats().position};
        }
      }
    }
    return false;
  });
  assert.ok(fired, 'player should score using live pellet collision');
  await shot('04-player-kill');
  await p.evaluate(({id,position})=>{
    const d=rangeDebug;
    d.step(.7);
    if(!d.getMatchState().actors[0].alive)d.step(.25);
    const body=d.getMatchState().fallen.find(b=>b.id===id);
    if(!body || body.tilt> -1.4 || !d.getMatchState().actors[id].alive)throw Error('fall did not survive respawn');
    d.place(position[0],position[2]);
    d.lookAt(body.x,.32,body.z);
  },fired);
  if (await p.evaluate(()=>rangeDebug.getReplayState().falling)) {
    await p.waitForFunction(()=>rangeDebug.getReplayState().playing);
  }
  await p.keyboard.press('f');
  await shot('04-enemy-down');
  await p.evaluate(() => {
    // The previous encounter may itself have ended with a respawn pending.
    // Start an independent fall with a live player and a short replay history.
    rangeDebug.startBattle();
    rangeDebug.step(3);
    if(!rangeDebug.getMatchState().actors[0].alive)throw Error('Expected a live player before fall');
    rangeDebug.forceKill(0);
    rangeDebug.step(0.1);
  });
  assert.equal((await snapshot()).actors[0].alive, false);
  const initialEye = await p.evaluate(()=>rangeDebug.getReplayState().fallEye);
  assert.ok(initialEye > .8);
  await p.waitForFunction(eye=>{
    const now = rangeDebug.getReplayState();
    return now.falling && now.fallEye < eye - .35 && document.querySelector('.battle-death-fx')?.getClientRects().length>0;
  },initialEye);
  const deathFx=p.locator('.battle-death-fx');
  // Visibility was checked in the same frame as the eye descent above.
  // The wait above samples falling and eye descent atomically; an extra browser
  // round trip can outlast the death transition under software rendering.
  await shot('05-death');
  await p.evaluate(() => rangeDebug.step(0.14));
  assert.equal((await snapshot()).actors[0].alive,false);
  await p.locator('.battle-viewer.killcam:visible').waitFor();
  await p.keyboard.press('f');
  await p.evaluate(()=>rangeDebug.step(.03));
  const after=await snapshot();
  assert.ok(after.actors[0].alive && after.actors[0].protectedUntil>after.time);
  assert.equal(await deathFx.isVisible(),false);
  await shot('06-protection');
  await p.evaluate(() => rangeDebug.playKillcam());
  const viewer=p.locator('.battle-viewer.killcam:visible');
  await viewer.waitFor();
  const rect=await viewer.boundingBox();
  assert.equal(rect.width,p.viewportSize().width);
  assert.equal(rect.height,p.viewportSize().height);
  const checkSkipInputs = async (final = false) => {
    for (const key of ['Space','Escape','k','Enter','w','Tab','1','r','v']) {
      // Restart the short clip for each independent input check; software rendering
      // can consume the whole clip over several protocol round trips.
      await p.evaluate(final=>{
        if(final)document.querySelector('.final-kill').click();
        else rangeDebug.playKillcam();
      },final);
      await p.keyboard.press(key);
      if (key==='Space' || key==='Escape') {
        await viewer.waitFor({state:'hidden'});
      } else assert.ok(await viewer.isVisible(), key + ' ended the killcam');
    }
    await p.mouse.click(600,400);
    await p.mouse.click(600,400,{button:'right'});
    assert.ok(await viewer.isVisible());
    assert.match(await viewer.locator('.skip-killcam').innerText(), /F/);
  };
  await shot('07-killcam');
  const shotsBefore = await p.evaluate(()=>rangeDebug.stats().shots);
  await p.mouse.down();
  await p.evaluate(()=>rangeDebug.step(.12));
  await p.mouse.up();
  assert.equal(await p.evaluate(()=>rangeDebug.stats().shots),shotsBefore);
  assert.ok(await viewer.isVisible());
  await checkSkipInputs();
  await p.keyboard.press('f');
  assert.equal(await p.evaluate(()=>rangeDebug.getReplayState().playing),false);
  await p.evaluate(()=>rangeDebug.playKillcam());
  await p.waitForFunction(()=>!rangeDebug.getReplayState().playing,undefined,{timeout:60000});
  await p.keyboard.press('h');
  assert.ok(await p.locator('.battle-keys dl').isVisible());
  await p.keyboard.press('h');
  assert.ok(await p.locator('.battle-keys dl').isHidden());
  await p.keyboard.down('Tab');
  for (const team of ['blue','red']) {
    const table = p.locator('.battle-board table[data-team=' + team + ']');
    assert.equal(await table.locator('tbody tr').count(), 6);
    assert.deepEqual(await table.locator('th').allTextContents(), ['名称','得分','击杀','死亡','助攻','K/D','命中率','状态']);
  }
  assert.equal(await p.locator('.my-score td').evaluateAll(cells => cells.every(c => getComputedStyle(c).backgroundColor === 'rgba(240, 177, 62, 0.16)')),true);
  assert.equal(await p.locator('.battle-board tbody tr').count(), 12);
  assert.equal(new Set((await snapshot()).actors.map(actor=>actor.name)).size, 12);
  assert.match(await p.locator('.battle-board').innerText(), /灰隼/);
  assert.match(await p.locator('.battle-board .my-score').innerText(),/玩家（你）/);
  await shot('08-scoreboard');
  await p.setViewportSize({width:390,height:700});
  const boardBounds = await p.locator('.board-columns table').evaluateAll(tables =>
    tables.map(t => ({left:t.getBoundingClientRect().left, right:t.getBoundingClientRect().right})));
  assert.ok(boardBounds[0].left >= 0 && boardBounds[0].right <= boardBounds[1].left && boardBounds[1].right <= 390);
  await p.setViewportSize({width:1440,height:900});
  await p.keyboard.up('Tab');
  // Complete the resize fence before advancing a full match in debug time.
  // A synchronous 480-second batch can starve the pending resize callback.
  await p.waitForFunction(()=>rangeDebug.getPerformanceStats().width > 700);
  await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  for(let seconds=0;seconds<480;seconds+=10){
    if(await p.evaluate(()=>{rangeDebug.step(10);return !!rangeDebug.getMatchState().result;}))break;
  }
  const end = await snapshot();
  assert.equal(Math.max(end.scores.blue,end.scores.red),100);
  assert.ok(end.result);
  await p.locator('.battle-viewer.killcam header').filter({hasText:'制胜击杀'}).waitFor().catch(async e=>{
    console.log(await p.evaluate(()=>({state:rangeDebug.stats().state,replay:rangeDebug.getReplayState(),text:document.body.innerText.slice(-600)})));
    throw e;
  });
  await p.keyboard.press('f');
  assert.ok(await p.locator('#settlement').isVisible());
  await p.getByRole('button', {name:'回看制胜击杀'}).click();
  await p.locator('.battle-viewer.killcam:visible').waitFor();
  await shot('09-final-kill');
  await checkSkipInputs(true);
  await p.keyboard.press('f');
  assert.ok(
    await p.evaluate(() => JSON.parse(localStorage.getItem('range60.battle.v1')).records.length === 1),
  );
  await shot('09-settlement');
  await p.getByRole('button', { name: '观看最近回放' }).click();
  await p.locator('.battle-viewer').getByRole('button', { name: '暂停', exact: true }).click();
  await p.getByRole('button', { name: '1×' }).click();
  await shot('10-replay');
  await p.locator('.battle-viewer').getByRole('button', { name: '继续', exact: true }).click();
  await p.locator('.battle-viewer').getByRole('button', { name: '退出', exact: true }).click();
  await p.close();
  const timedPage = await browser.newPage({viewport:{width:1440,height:900}});
  timedPage.on('pageerror', error => errors.push(error.message));
  await timedPage.goto(new URL('./play.html?mode=battle&battleType=tdm&battleGoal=none&battleTime=5&battleSize=6&quality=high&debug=1', base).href);
  await timedPage.locator('#action:enabled').waitFor({ timeout: 460000 });
  assert.ok(await timedPage.evaluate(() => rangeDebug.getMatchState().actors.every((a) => a.alive)));
  assert.equal(await timedPage.evaluate(() => rangeDebug.getMatchState().rule), 'tdm');
  await timedPage.evaluate(() => {
    const d = rangeDebug;
    d.startBattle('hard');
    d.step(2);
    const red = d.getMatchState().actors.find((a) => a.team === 'red');
    d.damageActor(red.id, 1, 25);
    d.damageActor(red.id, 0, 150);
  });
  assert.equal(await timedPage.evaluate(() => rangeDebug.getScoreboard().find((a) => a.id === 1).assists), 1);
  await timedPage.evaluate(()=>{rangeDebug.damageActor(0,7,70);rangeDebug.step(.12);});
  assert.equal(await timedPage.locator('.battle-health label:first-child meter').evaluate(el=>el.value),80);
  await timedPage.evaluate(()=>rangeDebug.step(300));
  const timed=await timedPage.evaluate(()=>rangeDebug.getMatchState());
  assert.ok(timed.result && Math.abs(timed.time-300)<.02 && timed.goal===null);
  await timedPage.close();
  const controls = await browser.newPage();
  controls.on('pageerror', error => errors.push(error.message));
  await controls.goto(new URL('./play.html?mode=training&quality=performance&debug=1',base).href);
  await controls.locator('#range[data-loading=false]').waitFor({timeout:460000});
  await controls.bringToFront();
  await controls.locator('#action').click();
  await controls.waitForFunction(() => {
    const {fullscreen,pointerLocked} = rangeDebug.getInputState();
    return fullscreen && pointerLocked;
  });
  const locked = await controls.evaluate(() => !!navigator.keyboard?.lock);
  if (locked) {
    await controls.waitForFunction(()=>rangeDebug.getInputState().keyboardLocked);
  }
  await controls.evaluate(() => {
    window.handledKeys = [];
    window.addEventListener('keydown', event => {
      if (event.code === 'Tab' || (event.code === 'KeyW' && event.ctrlKey)) {
        handledKeys.push([event.code,event.defaultPrevented]);
      }
    });
  });
  await controls.keyboard.press('Tab');
  await controls.keyboard.press('Control+w');
  assert.deepEqual(await controls.evaluate(()=>handledKeys), [['Tab',true],['KeyW',true]]);
  await controls.keyboard.press('Escape');
  await controls.waitForFunction(() => rangeDebug.stats().state === 'paused');
  assert.equal(await controls.evaluate(()=>rangeDebug.getInputState().keyboardLocked),false);
  if(await controls.locator('#exit-confirm').isVisible())await controls.locator('#exit-cancel').click();
  await controls.locator('#fullscreen').uncheck();
  await controls.waitForFunction(() => !rangeDebug.getInputState().fullscreen);
  await controls.locator('#action').click();
  await controls.waitForFunction(() => rangeDebug.getInputState().pointerLocked);
  assert.equal(await controls.evaluate(()=>rangeDebug.getInputState().fullscreen),false);
  await controls.close();
  assert.deepEqual(errors, []);
  console.log({ output, result: end.result, score: end.scores, time: end.time });
} finally {
  await browser.close();
}
