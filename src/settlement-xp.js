import {cue} from './field-ui.js';
import { earnedCards,levelProgress, profileSummary, xpStep,levelColors } from './progression.js';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const nextFrame = () => new Promise(resolve => requestAnimationFrame(() => resolve()));
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const totalXp = () => {
  try { return profileSummary().xp; } catch { return 0; }
};

/**
 * 赛后经验：把等级进度做成一段可读的“结算演出”。
 * 经验来源仍是 progression.js 的既有规则；这里只负责把本局增量可视化。
 */
export function initSettlementXp() {
  const settlement = document.querySelector('#settlement');
  const panel = document.querySelector('#settle-xp');
  if (!settlement || !panel) return;
  settlement.querySelector('.settle-shell').append(settlement.querySelector('.settle-actions'));
  const gainEl = document.querySelector('#settle-xp-gain');
  const breakdown=document.createElement('div');
  breakdown.className='xp-parts';
  panel.querySelector('.settle-xp-head').after(breakdown);
  const levelEl = document.querySelector('#settle-xp-level');
  const nextEl = document.querySelector('#settle-xp-next');
  const track = document.querySelector('#settle-xp-track');
  const fill = document.querySelector('#settle-xp-fill');
  const countEl = document.querySelector('#settle-xp-count');
  const remainEl = document.querySelector('#settle-xp-remain');
  const badge = document.querySelector('#settle-xp-badge');
  const badgeLevel = badge?.querySelector('b');
  const modeEl = document.querySelector('#settle-mode');

  const skip=document.createElement('button');
  skip.type='button';skip.textContent='跳过演出';skip.className='menu-link';
  settlement.querySelector('.settle-actions').prepend(skip);
  const stage=settlement.querySelector('.settle-card');
  const unlocks=document.createElement('small');unlocks.className='new-unlocks';panel.append(unlocks);
  let skipped=false;
  skip.onclick=()=>{
    skipped=true;skip.hidden=true;stage.dataset.phase='summary';
    for(const anim of stage.getAnimations({subtree:true}))if(Number.isFinite(anim.effect.getTiming().iterations))anim.finish();
  };
  let baseline = totalXp();
  let existingCards=earnedCards(profileSummary()).filter(c=>c.unlocked).map(c=>c.id);
  let revealed = false;
  let run = 0;
  let badgeTimer = 0;

  function covered() {
    const viewer = document.querySelector('.battle-viewer');
    const range = document.querySelector('#range');
    return Boolean((viewer && !viewer.hidden)
      || range?.classList.contains('watching-killcam')
      || range?.classList.contains('player-falling'));
  }

  async function waitForReveal(id) {
    for (let attempt = 0; attempt < 70; attempt++) {
      if (id !== run || settlement.hidden) return false;
      if (!covered()) return true;
      await wait(200);
    }
    return id === run;
  }

  function setLevels(level, pop = false) {
    levelEl.textContent = 'LV ' + level;
    nextEl.textContent = 'LV ' + (level + 1);
    if (pop) {
      for (const element of [levelEl, nextEl]) {
        element.classList.remove('pop');
        void element.offsetWidth;
        element.classList.add('pop');
      }
    }
  }

  function setProgress(value, duration = 0) {
    const width = Math.max(0, Math.min(1, value)) * 100;
    fill.style.transition = duration > 0
      ? 'width ' + duration + 'ms cubic-bezier(.22,.61,.36,1)'
      : 'none';
    fill.style.width = width.toFixed(2) + '%';
    track.setAttribute('aria-valuenow', String(Math.round(width)));
  }

  function setCount(state) {
    const inside = Math.max(0, Math.round(state.xp - state.floor));
    const span = Math.max(1, state.next - state.floor);
    countEl.textContent = inside + ' / ' + span + ' XP';
  }

  function finishGain(total) {
    if (gainEl.dataset.total !== String(total)) gainEl.dataset.total = String(total);
    gainEl.textContent = '+' + total + ' XP';
  }

  function countUp(total, duration, id) {
    const started = performance.now();
    const step = now => {
      if (id !== run) return;
      const p = Math.min(1, (now - started) / Math.max(1, duration));
      const eased = 1 - Math.pow(1 - p, 3);
      gainEl.textContent = '+' + Math.round(total * eased) + ' XP';
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function flashLevel(level, id) {
    if (!badge || !badgeLevel || id !== run) return;
    cue('rare');badgeLevel.textContent = 'LV ' + level;
    badge.hidden = false;
    badge.classList.remove('show');
    void badge.offsetWidth;
    badge.classList.add('show');
    panel.classList.add('is-levelup');
    clearTimeout(badgeTimer);
    badgeTimer = setTimeout(() => {
      if (id !== run) return;
      badge.classList.remove('show');
      badge.hidden = true;
      panel.classList.remove('is-levelup');
    }, 1300);
  }

  async function play(id) {
    const fromXp = Number.isFinite(baseline) ? baseline : totalXp();
    const toXp = totalXp();
    baseline = toXp;
    const start = levelProgress(fromXp);
    const end = levelProgress(toXp);
    const gained = Math.max(0, Math.round(toXp - fromXp));
    const training = /训练/.test(modeEl?.textContent ?? '');

    const rewards=Object.entries(levelColors).filter(([,required])=>required>start.level&&required<=end.level);
    unlocks.textContent=rewards.length?'新解锁 · '+rewards.map(([color])=>({green:'绿色',amber:'琥珀',cyan:'青色',magenta:'品红'})[color]+'准星').join(' / '):'';
    const now=earnedCards(profileSummary()).filter(c=>c.unlocked);
    const cards=now.filter(c=>!existingCards.includes(c.id));
    existingCards=now.map(c=>c.id);
    if(cards.length)unlocks.textContent+='　解锁名片 · '+cards.map(c=>c.name).join(' / ');
    cue(settlement.dataset.tone==='defeat'?'cancel':'confirm');
    const match=settlement.querySelector('.battle-report:not([hidden])');
    const sequence=match?['result','star','performance']:['result','performance'];
    if(!reduceMotion())for(const phase of sequence){
      if(id!==run||skipped)break;
      stage.dataset.phase=phase;
      for(let i=0;i<8&&!skipped&&id===run;i++)await wait(90);
    }
    if(id!==run)return;
    stage.dataset.phase='summary';skip.hidden=true;
    breakdown.replaceChildren();
    const points=Object.entries(JSON.parse(settlement.dataset.points||'{}')).filter(([,value])=>value>0);
    const total=points.reduce((n,[,v])=>n+v,0);
    let credited=0,remaining=gained;
    for(const [name,value] of points){
      credited+=value;
      const next=gained-Math.floor(credited*gained/total);
      const amount=remaining-next;
      remaining=next;
      if(!amount)continue;
      const part=document.createElement('span');
      part.textContent=name+'　+'+amount;
      if(!skipped&&!reduceMotion())part.style.animationDelay=breakdown.childElementCount*180+'ms';
      breakdown.append(part);
    }
    panel.hidden = false;
    panel.dataset.empty = gained === 0 ? 'true' : 'false';
    badge && (badge.hidden = true);
    panel.classList.remove('is-running', 'is-levelup');
    setLevels(start.level);
    setProgress(start.progress);
    setCount(start);
    finishGain(0);
    remainEl.textContent = training
      ? '训练模式不计经验'
      : end.toNext > 0 ? '距下一级 ' + end.toNext + ' XP' : '本级已满';

    if (gained === 0) {
      setProgress(end.progress);
      setCount(end);
      setLevels(end.level);
      finishGain(0);
      return;
    }

    if (skipped||reduceMotion()) {
      setLevels(end.level);
      setProgress(end.progress);
      setCount(end);
      finishGain(gained);
      return;
    }

    panel.classList.add('is-running');
    const levels = Math.max(0, Math.min(5, end.level - start.level));
    const countDuration = 700 + levels * 620 + (end.level === start.level ? 480 : 320);
    countUp(gained, countDuration, id);
    await wait(90);

    let level = start.level;
    if (level === end.level) {
      setProgress(end.progress, 980);
      await wait(1000);
    } else {
      // 逐级填满、闪烁升级、归零后继续，避免大额经验直接跳到终点。
      let progress = start.progress;
      for (let index = 0; index <= levels && level <= end.level; index++) {
        if (id !== run) return;
        const finalLevel = level === end.level;
        const target = finalLevel ? end.progress : 1;
        setProgress(target, 620);
        await wait(650);
        if (id !== run) return;
        if (!finalLevel) {
          level += 1;
          flashLevel(level, id);
          setLevels(level, true);
          setProgress(0);
          setCount(levelProgress((level - 1) ** 2 * xpStep));
          await wait(420);
        } else {
          break;
        }
      }
    }

    if (id !== run) return;
    setLevels(end.level, end.level !== start.level);
    setProgress(end.progress);
    setCount(end);
    remainEl.textContent = end.toNext > 0 ? '距下一级 ' + end.toNext + ' XP' : '本级已满';
    finishGain(gained);
    panel.classList.remove('is-running');
  }

  const observer = new MutationObserver(() => {
    if (settlement.hidden) {
      if (revealed) run += 1;
      revealed = false;
      return;
    }
    if (revealed) return;
    revealed = true;
    skipped=false;skip.hidden=reduceMotion();stage.scrollTop=0;
    stage.dataset.phase='result';panel.hidden=true;
    const id = ++run;
    waitForReveal(id).then(visible => {
      if (visible && id === run) play(id);
    });
  });
  observer.observe(settlement, { attributes: true, attributeFilter: ['hidden'] });
}
