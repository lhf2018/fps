import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const browser=await chromium.launch({args:['--use-angle=d3d11','--enable-gpu','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
try {
  const p=await browser.newPage({viewport:{width:1024,height:670}});
  const errors=[]; p.on('console',msg=>{if(msg.text().includes('failed'))console.log(msg.text())});
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.stack)});
  const base=process.env.RANGE_URL||'http://localhost:5173/';
  await p.goto(base+'?debug=1&quality=performance&fullscreen=0');
  await p.locator('[data-mission=demolition]').click();
  console.log(await p.locator('#dcSummary').innerText());
  await p.locator('#deploy').click();
  await p.waitForURL('**/play.html?**');
  await p.waitForFunction(()=>!!window.rangeDebug || !document.querySelector('#load-error').hidden,undefined,{timeout:300000});
  const state=()=>p.evaluate(()=>rangeDebug.getMatchState());
  console.log('ready', (await state()).demolition);
  await p.evaluate(()=>rangeDebug.reset('battle','easy'));
  await p.evaluate(()=>{rangeDebug.step(.2);});

  const bSite=await p.evaluate(()=>{
    rangeDebug.reset('battle','easy');
    rangeDebug.place(13,-24);
    rangeDebug.move('KeyE',true);
    rangeDebug.step(3.1);
    return rangeDebug.getMatchState().demolition.planted;
  });
  assert.equal(bSite?.code,'B');
  await p.evaluate(()=>{rangeDebug.reset('battle','easy');rangeDebug.step(.2);});
  const result=await p.evaluate(()=>{
    const d=rangeDebug;
    const placed=d.place(-14,-12);
    d.move('KeyE',true);
    d.step(3.1);
    const after=d.getMatchState();
    return {placed,round:after.demolition,alive:after.actors[0].alive};
  });
  console.log(result);
  assert.equal(result.round.planted?.code,'A');
  assert.equal((await state()).actors.length,10);
  await p.screenshot({path:join(tmpdir(),'demolition.jpg'),timeout:150000});

  const defense=await p.evaluate(()=>{
    const d=rangeDebug;
    for (let i=0;i<5;i++) d.forceKill(i);
    d.step(1);
    const after=d.getMatchState();
    if(after.demolition.winner) throw Error('Unexpected early end');
    for(let i=0;i<40 && !d.getMatchState().demolition.winner;i++) d.step(1);
    return d.getMatchState().demolition;
  });
  console.log('AI defense',defense);
  assert.doesNotMatch(defense.contribution,/NaN/);
  assert.equal(defense.reason,'拆除成功');
  const handoff=await p.evaluate(()=>{
    const d=rangeDebug;
    d.reset('battle','easy');

    d.step(.1);
    d.forceKill(0);
    for(let i=0;i<60 && !d.getMatchState().demolition.carrier;i++) d.step(.2);
    return d.getMatchState().demolition;
  });
  console.log('handoff',handoff);
  assert.ok(handoff.carrier>0);
  await p.keyboard.press('f');
  await p.waitForTimeout(600);
  const watching=await p.locator('.demolition-info').innerText();
  console.log(watching);
  assert.match(watching,/观战/);
  await p.evaluate(()=>rangeDebug.reset('battle','normal'));
  for(let i=0;i<4;i++){
    await p.evaluate(()=>{
      const d=rangeDebug;
      for(const a of d.getMatchState().actors.filter(a=>a.team==='red')) d.forceKill(a.id);
      d.step(4.2);
    });
    const s=await state();
    console.log(s.scores,s.demolition.round,s.demolition.attack,s.result);
    if(i===2) assert.equal(s.demolition.attack,'red');
    if(i<3) await p.evaluate(()=>{
      const d=rangeDebug;
      d.step(d.getMatchState().countdown+.1);
      if(d.getMatchState().countdown>0)throw Error('Preparation did not end');
    });
  }
  assert.equal((await state()).result,'blue');
  assert.deepEqual(errors,[]);
} finally {await browser.close()}
