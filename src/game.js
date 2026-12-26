import { Gait } from './gait.js';
import {forecasts} from './weather-state.js';
import { createFramePacer } from './frame-pacing.js';
import {shotRange} from './world-scale.js';
import {waitForGpuFence} from './gpu-lifecycle.js';
import {createEffectBudget,renderHeadroom} from './effect-budget.js';
import {areas} from './areas.js';
import {inTrench,trenchHeight} from './arena.js';
import {createWarmRegistry} from './warm-registry.js';
import {handling,reloadTime,movementPenalty,newBurst,footstepRadius} from './handling.js';
import {createRenderDiagnostics} from './render-diagnostics.js';
import {installShaderUpgrades} from './shader-upgrades.js';
import {firstPersonFall} from './character-motion.js';
import {createFrameProfiler} from './performance-profiler.js';
import {world, firstPerson, weaponLightLayer} from './world-scale.js';
import {boltProgress, pumpProgress, shotSound, meleeWeapons} from './weapons.js';
import { shotMotion } from './frontline-motion.js';
import {createKillerView} from './battle-killcam.js';
import {battleTeamSize, describeRule, resolveBattle} from './battle-rules.js';
import {operations} from './battle-rules.js';
import {readLastReplay} from './battle-archive.js';
import {dailyTarget,saveSession,career} from './local-records.js';
import {weekly} from './career-review.js';
import {fieldMenu} from './field-menu.js';
import {interfacePanel,prefs,cue,read} from './field-ui.js';
import {equipped,compatible} from './attachments.js';
import {issueOrder, spectator, radio} from './demolition.js';
import {createBattleMode} from './battle-mode.js';
import {createBattleHud} from './battle-hud.js';
import {createKillFeedback} from './kill-feedback.js';
import * as THREE from 'three';
import { RangeAudio, decodeGunshots } from './synth-audio.js';
import { createPresence } from './presence.js';
import { createDockReflection, directViewLayer } from './dock-reflection.js';
import { createViewmodel } from './viewmodel.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { createDock, dockBounds } from './dock-scene.js';
import { createAcoustics } from './acoustics.js';
import { createTargetFragments } from './target-fragments.js';
import { createTrainingTarget } from './training-target.js';
import { createDroneExplosions } from './drone-explosions.js';
import { createThrowables } from './throwables.js';
import { createImpacts } from './impacts.js';
import { createDebrisPhysics } from './debris-physics.js';
import { selectQuality, createPipeline } from './render-quality.js';
import { loadDockSoldiers } from './dock-soldiers.js';
import { createMission, missionSeconds, weapons } from './mission.js';
import { createMissionGuide } from './mission-guide.js';
import { letBrowserPaint } from './loading-frame.js';
import {
  applyGameplaySettings, createSettingRow, crosshairColors, gameplayDefaults, gameplayFields,
  readGameplaySettings,
} from './game-settings.js';
import { saveSettings } from './launch-settings.js';
import { readCheatSettings } from './cheat-mode.js';
import {
  assignKeybind, keybindActions, keybindDefaults, keyLabel, readKeybinds, saveKeybinds,
} from './keybinds.js';
import { levelColors, profileSummary, unlockedCrosshair } from './progression.js';
import { nextSniperScope, sniperFov, sniperLookScale, sniperScopeLabel } from './sniper-scope.js';

const range = document.querySelector('#range');
const overlay = document.querySelector('#overlay');
const title = document.querySelector('#title');
const result = document.querySelector('#result');
const action = document.querySelector('#action');
const settlement = document.querySelector('#settlement');
const settlementTitle = document.querySelector('#settlement-title');
const settlementReason = document.querySelector('#settlement-reason');
const settlementKicker = document.querySelector('#settle-kicker');
const settlementMode = document.querySelector('#settle-mode');
const settlementClock = document.querySelector('#settle-clock');
const settlementGrade = document.querySelector('#settle-grade');
const nextRound = document.querySelector('#next-round');
const settlementError = document.querySelector('#settlement-error');
const finalStats = ['score', 'hits', 'shots', 'accuracy']
  .map(name => document.querySelector(`#final-${name}`));
const timer = document.querySelector('#timer');
const scoreLabel = document.querySelector('#score');
const missionHud = document.querySelector('#mission-hud');
const missionTask = document.querySelector('#mission-task');
const missionHint = document.querySelector('#mission-hint');
const waveLabel = document.querySelector('#mission-wave'), clockLabel = document.querySelector('#mission-clock');
const extractMeter = document.querySelector('#extract-meter'), supplyHint = document.querySelector('#supply-hint');
const missionFeedback = document.querySelector('#mission-feedback');
const healthBar = document.querySelector('#health-bar');
const armorBar = document.querySelector('#armor-bar');
const healthValue = document.querySelector('#health-value');
const armorValue = document.querySelector('#armor-value');
const reloadHint = document.querySelector('#reload-hint');
const ammoMode = document.querySelector('#ammo-mode');
const leaveMission = document.querySelector('#leave-mission');
const exitConfirm = document.querySelector('#exit-confirm');
const exitCancel = document.querySelector('#exit-cancel');
const exitAccept = document.querySelector('#exit-accept');
const damageFx = document.querySelector('#damage');
const reserveLabel = document.querySelector('#reserve');
const ammoLabel = document.querySelector('#ammo');
const hit = document.querySelector('#hit');
const hurtDir = document.querySelector('#hurt-dir');
const impactFx = document.querySelector('#impact-fx');
const flashbangFx = document.querySelector('#flashbang');
const lightningFx = document.querySelector('#lightning');
const throwablesPanel = document.querySelector('#throwables');
const throwableKey = document.querySelector('#throwable-key');
const throwableName = document.querySelector('#throwable-name');
const throwableCount = document.querySelector('#throwable-count');
const throwableCycle = document.querySelector('#throwable-cycle');
const tutorialEl = document.querySelector('#tutorial');
const tutorialText = document.querySelector('#tutorial-text');
const tutorialProgress = document.querySelector('#tutorial-progress');
const tutorialRestart = document.querySelector('#tutorial-restart');
const roundLength = 60_000;
const flashDuration = 42;
const fixedStep = 1 / 60;
const switchDuration = 390;
const stowDuration = 165;
const debugEnabled = import.meta.env.DEV && new URLSearchParams(location.search).has('debug');
const crosshair = document.querySelector('#crosshair');
const scopeView = document.querySelector('#scope-view');
const scopeMag = scopeView?.querySelector('.scope-mag');
const scopeHint = scopeView?.querySelector('.scope-hint');
const standingHeight = world.eye;
const crouchingHeight = world.crouchEye;
const jumpSpeed = 5.2;
const gravity = 16;

function showMenu(heading, button, detail = '') {
  title.textContent = heading;
  action.textContent = button;
  result.textContent = detail;
  result.hidden = !detail;
}

export async function startGame(settings, progress) {
  const primary = settings.get('primary');
  const pistolModel = settings.get('pistol');
  const selectedMelee = meleeWeapons.includes(settings.get('melee')) ? settings.get('melee') : 'knife';
  const selectedMode = settings.get('mode');
  const teamSize = settings.get('battleType')==='chapter'?1:battleTeamSize(settings.get('battleSize'));
  const selectedDifficulty = settings.get('difficulty');
  const daylightMode = settings.get('light');
  const gameplay = readGameplaySettings(settings);
  applyGameplaySettings(gameplay, range);
  const cheat = readCheatSettings(settings);
  const binds = readKeybinds();
  const battleSpec = resolveBattle(settings.get('battleType'), settings.get('battleType')==='demolition'?settings.get('format'):settings.get('battleGoal'), settings.get('battleTime'));
  const demolition=battleSpec.type==='demolition';
  const area=selectedMode==='battle' && !demolition ? settings.get('sector') : 'yard';
  const belowDeck=area==='factory'?inTrench:null;
  const event=weekly();
  const challenge=selectedMode==='battle' && battleSpec.type==='tdm' && !cheat.enabled &&
    new URLSearchParams(location.search).get('weekly')===event.id?event.id:null;
  const pistolOnly=challenge==='pistol';
  const preview=selectedMode==='training'?new URLSearchParams(location.search).get('preview'):null;
  const guns=Object.fromEntries(Object.entries(weapons).map(([id,base])=>[
    id,equipped(id,base,id===primary && preview!==null?preview.split(','):read('mods.'+id,[])),
  ]));
  const classic=demolition && battleSpec.goal===7;
  const gear=career().gear??{};
  for(const id of compatible){
    const kills=gear[id]?.kills??0;
    if(kills>=20)guns[id]={...guns[id],mastery:Math.min(3,Math.floor(kills/20))};
  }
  battleSpec.hardcore = settings.get('rules') === 'hardcore';
  const missionTitle = selectedMode === 'battle' ? (classic?'经典爆破':demolition ? '休闲爆破' : operations[battleSpec.type]?.label??(battleSpec.type === 'hardpoint' ? '码头热点' : '团队竞技')) : selectedMode === 'mission' ? '码头撤离' : '悬浮靶场';
  await progress(12, '正在初始化 3D 渲染');
  const renderer = new THREE.WebGLRenderer({ antialias: false });
  // ACES keeps the filmic shoulder; the vivid look switches to the Neutral curve, which
  // keeps far more saturation in the highlights. ?tm=aces / ?tm=neutral / ?tm=agx force one.
  const quality = selectQuality(renderer, settings);
  // Must run before any material compiles: Three caches programs by final source.
  installShaderUpgrades(quality);
  renderer.toneMapping = {neutral: THREE.NeutralToneMapping, agx: THREE.AgXToneMapping}[quality.tonemap]
    ?? THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = quality.exposure;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.info.autoReset = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const canvas = renderer.domElement;
  range.prepend(canvas);
  const scene = new THREE.Scene();
  let baseFov = gameplay.fov;
  const camera = new THREE.PerspectiveCamera(baseFov, 1, world.near, world.far);
  camera.rotation.order = 'YXZ';
  scene.add(camera);
  let completed = 15;
  function stage(weight, message) {
    completed += weight;
    return progress(completed, message);
  }
  await progress(completed, '正在读取场景、武器和人物素材');
  const offlineAudio = window.OfflineAudioContext && new OfflineAudioContext(1, 128, 48000);
  const preloadedReports = offlineAudio ? decodeGunshots(offlineAudio) : undefined;
  const [dock, viewmodel, soldiers] = await Promise.all([
    createDock(renderer, scene, quality, daylightMode,
      async () => stage(11, '纹理已就绪，正在搭建场景'),area)
      .then(async value => { await stage(25, '场景已就绪'); return value; }),
    createViewmodel(primary, selectedMode !== 'training' || debugEnabled,guns)
      .then(async value => { await stage(11, '武器和手部已就绪'); return value; }),
    (selectedMode !== 'training' || debugEnabled ? loadDockSoldiers(daylightMode === 'night')
      : Promise.resolve([]))
      .then(async value => {
        if (selectedMode !== 'training' || debugEnabled) await stage(10, '人物资源已就绪');
        else completed += 10;
        return value;
      }),
    preloadedReports,
  ]);
  const { weather, ground, obstacles, lamps, targetMaterial, rainTime, updateHarbor, disposeEnvironment } = dock;
  // One segment test per positional sound; boxes are shared with collision and shooting.
  const acoustics = createAcoustics(obstacles);
  soldiers.setSupport?.((x,z,y)=>weather.support(x,z,y));
  const { model: blaster, setVariant, setPistolVariant, setWeapon, poseReload, meleeStrike,
    startThrow, cancelThrow, throwReleaseTime, throwOrigin, setRigDebug, rig, sightCenter, dot, flash } = viewmodel;
  await progress(76, '正在组装任务和界面');

  const gait=new Gait();
  const presence = createPresence(scene, lamps, daylightMode === 'day',gait);
  let sheltered = false, exertion = 0, nextBreath = 0;
  const target = createTrainingTarget(targetMaterial);

  const transient = new THREE.Group();
  const advanceDebris = createDebrisPhysics(obstacles, ground.position.y,belowDeck);
  const impacts = createImpacts(transient, advanceDebris,weather);
  const explosions = createDroneExplosions(transient, advanceDebris);
  const throwables = createThrowables(scene, obstacles, {
    belowDeck,
    onExplode(kind, x, y, z, owner) { throwableExploded(kind, x, y, z, owner); },
    onFlash(x, y, z) { flashbangBurst(x, y, z); },
    onRocketProximity(x, y, z, owner) {
      return activeMode === 'battle' && battle ? battle.rocketProximity(x, y, z, owner) : false;
    },
    onBounce(x, y, z, kind) {
      const dx = x - player.x, dz = z - player.z;
      const distance = Math.hypot(dx, dz);
      if (distance > 26) return;
      const pan = THREE.MathUtils.clamp(
        (dx * Math.cos(camera.rotation.y) - dz * Math.sin(camera.rotation.y)) / Math.max(1, distance), -1, 1);
      playSound('grenade-bounce', .55 / (1 + distance * .13), pan, kind === 'smoke' ? .9 : 1, false, { x, y, z });
    },
  });
  const fragments = createTargetFragments(transient, target, advanceDebris);
  transient.add(target, flash.light, ...flash.smoke);
  // Keep flashes in all three light lists. Only their geometry is camera-specific.
  transient.traverse(object => object.layers.set(object.isLight ? weaponLightLayer : directViewLayer));
  scene.add(transient);

  blaster.traverse(part => part.layers.set(1));
  const weaponView = new THREE.Group();
  weaponView.add(blaster);
  camera.add(weaponView);
  const viewmodelLight = new THREE.PointLight(0xd7e6f1, quality.lighting ? .075 : 0, 1.25);
  viewmodelLight.position.set(-0.20, 0.13, -0.32);
  // The mirror camera does not enable this layer, so reflections stay free of the
  // studio key that lights the first-person weapon.
  viewmodelLight.layers.set(weaponLightLayer);
  camera.layers.enable(1);
  camera.layers.enable(weaponLightLayer);
  camera.add(viewmodelLight);
  // A dedicated three-point rig for the first-person weapon and hands. These lights
  // live on their own layer, so the mirror keeps its own daylight; the killer replay
  // camera enables the same layer so both cameras compile the same light configuration.
  const weaponKey = new THREE.PointLight(0xfff2dd, quality.lighting ? .14 : 0, 1.20, 2);
  weaponKey.position.set(-.27, .17, -.22);
  weaponKey.layers.set(weaponLightLayer);
  camera.add(weaponKey);
  const weaponFill = new THREE.PointLight(0xb9d6ee, quality.lighting ? .065 : 0, 1.30, 2);
  weaponFill.position.set(.29, .015, -.34);
  weaponFill.layers.set(weaponLightLayer);
  camera.add(weaponFill);
  const weaponRim = new THREE.PointLight(0xffe2bc, quality.lighting ? .10 : 0, 1.05, 2);
  weaponRim.position.set(.02, .17, -.62);
  weaponRim.layers.set(weaponLightLayer);
  camera.add(weaponRim);
  // A soft area source gives black oxide and polymer the broad, photographic
  // highlight that point lights cannot: this is the specular shape the eye reads
  // as a light source reflected on the steel.
  // A soft front fill reads the flats of the receiver without bleaching the
  // blued steel to chrome.
  const weaponFace = new THREE.PointLight(0xd9e6f3, quality.lighting ? .028 : 0, 1.55, 2);
  weaponFace.position.set(-.075, .085, .045);
  weaponFace.layers.set(weaponLightLayer);
  camera.add(weaponFace);
  RectAreaLightUniformsLib.init();
  const weaponSoftbox = new THREE.RectAreaLight(0xfff0d9, quality.lighting ? 3.55 : 1.15, .48, .26);
  weaponSoftbox.position.set(-.32, .12, -.16);
  weaponSoftbox.lookAt(.08, -.08, -.36);
  weaponSoftbox.layers.set(weaponLightLayer);
  camera.add(weaponSoftbox);
  const weaponSoftboxCool = new THREE.RectAreaLight(0xc9e0ff, quality.lighting ? 1.35 : .25, .22, .42);
  weaponSoftboxCool.position.set(.44, .10, -.30);
  weaponSoftboxCool.lookAt(0, 0, -.52);
  weaponSoftboxCool.layers.set(weaponLightLayer);
  camera.add(weaponSoftboxCool);
  // Night starts dim and brightens only when the player walks under a practical
  // lamp; this keeps the weapon inside the scene's exposure instead of pasted on.
  const weaponLightRig = [viewmodelLight, weaponKey, weaponFill, weaponRim, weaponFace, weaponSoftbox, weaponSoftboxCool];
  const weaponLightBase = weaponLightRig.map(light => light.intensity);
  camera.layers.enable(directViewLayer);
  let reflection = createDockReflection(renderer, scene, ground, quality,weather);
  let pipeline = createPipeline(renderer, scene, camera, quality);
  const debug = document.createElement('output');
  debug.className = 'render-stats';
  debug.hidden = true;
  range.append(debug);
  window.addEventListener('keydown', event => {
    if (event.ctrlKey || event.altKey || event.metaKey || battleHud?.watchingKillcam) return;
    if (event.code === 'F3') { event.preventDefault(); debug.hidden = !debug.hidden; }
    if (debugEnabled && event.code === 'F4' && !event.repeat) {
      event.preventDefault();
      rigVisible = !rigVisible;
      setRigDebug(rigVisible);
      needsRender = true;
    }
  });
  let rigVisible = false;
  const profiler=createFrameProfiler(renderer.getContext());
  const diagnostics = createRenderDiagnostics(renderer, profiler, () => ({
    scale:renderer.getPixelRatio(),width:canvas.width,height:canvas.height,msaa:quality.msaa,
    effects:{...pipeline.effects,reflection:reflection.enabled},reflection:reflection.status,
  }), new URLSearchParams(location.search).get('diagnostics') === '1');
  window.rangeDiagnostics = diagnostics;
  if (new URLSearchParams(location.search).get('diagnostics') === '1') diagnostics.start('loading/warmup');
  let rendererContextLost=false,warmupDegraded=false,resizePending=false;
  let resizeInFlight=false;
  quality.renderBlocked=()=>rendererContextLost || resizePending || resizeInFlight;
  quality.renderDegraded=()=>warmupDegraded;
  let lastFrame=performance.now();
  let animationLoop=null,previousState='ready',lossAt=-Infinity,recoveryGeneration=0;
  const recovery=document.createElement('div');
  recovery.style.cssText='position:fixed;inset:0;z-index:10000;background:#121822;color:white;display:none;place-content:center;text-align:center';
  const recoveryText=document.createElement('p'),retry=document.createElement('button');
  retry.textContent='降低特效重试';retry.hidden=true;
  recovery.append(recoveryText,retry);document.body.append(recovery);
  retry.onclick=()=>{const url=new URL(location.href);for(const [k,v] of Object.entries({quality:'PERFORMANCE',reflection:'0',bloom:'0',ssao:'0',grade:'0'}))url.searchParams.set(k,v);location.replace(url.href);};
  function degrade(reason) {
    warmupDegraded=true;reflection.enabled=false;
    for(const name of ['bloom','ao','grade'])pipeline.setEffect(name,false);
    diagnostics.record({type:'degraded',reason});
  }
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault();const repeated=performance.now()-lossAt<30000;lossAt=performance.now();
    recoveryGeneration++;rendererContextLost=true;renderer.setAnimationLoop(null);
    // Retire old-context handles before Three installs the restored GL caches.
    pipeline.dispose();reflection.dispose();
    scene.traverse(node=>{if(node.shadow){node.shadow.map?.dispose();node.shadow.mapPass?.dispose();node.shadow.map=null;node.shadow.mapPass=null;}});
    previousState=state;state='paused';clearControls();battleHud?.suspendReplay();document.exitPointerLock?.();
    void audio?.suspend().catch(()=>{});
    recovery.style.display='grid';recoveryText.textContent='正在恢复图形设备';
    if(repeated){degrade('repeated-context-loss');Object.assign(quality,selectQuality(renderer,new URLSearchParams('quality=PERFORMANCE&reflection=0&bloom=0&ssao=0&grade=0')));scale=quality.scale;retry.hidden=false;}
    const generation=recoveryGeneration;
    setTimeout(()=>{if(rendererContextLost && generation===recoveryGeneration){
      degrade('restore-event-timeout');Object.assign(quality,selectQuality(renderer,new URLSearchParams('quality=PERFORMANCE&reflection=0&bloom=0&ssao=0&grade=0')));scale=quality.scale;
      recoveryText.textContent='图形设备未能自动恢复';retry.hidden=false;
    }},5000);
  });
  canvas.addEventListener('webglcontextrestored',()=>{void restoreGraphics();});
  async function restoreGraphics() {
    const generation=recoveryGeneration;
    try {
      degrade('context-restored');profiler.restore();
      pipeline=createPipeline(renderer,scene,camera,{...quality,msaa:0,samplesForPixels:()=>0});
      degrade('recovery-warmup');
      reflection=createDockReflection(renderer,scene,ground,quality,weather);
      scene.traverse(node=>{if(node.shadow){node.shadow.map?.dispose();node.shadow.map=null;node.shadow.needsUpdate=true;}});
      rendererContextLost=false;resize();renderer.shadowMap.needsUpdate=true;pipeline.validate();
      const gl=renderer.getContext(),sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);gl.flush();
      const result=await waitForGpuFence(gl,sync,{record:diagnostics.record});
      if(generation!==recoveryGeneration)return;
      if(result.degraded || result.error!==gl.NO_ERROR)throw Error('Recovery pipeline did not complete');
      diagnostics.record({type:'resources-rebuilt',reason:'context-restored'});
      state=previousState==='playing' && !simulatedInput?'paused':previousState;needsRender=true;
      if(state==='paused')overlay.hidden=false;
      if(state==='playing' && audio?.state==='suspended')void audio.resume().catch(()=>{});
      retry.hidden=true;
      battleHud?.resumeReplay();
      lastFrame=performance.now();accumulator=0;recovery.style.display='none';
      if(animationLoop)renderer.setAnimationLoop(animationLoop);
    } catch(error) {
      rendererContextLost=true;renderer.setAnimationLoop(null);degrade('restore-failed');quality.name='PERFORMANCE';
      recoveryText.textContent='图形设备恢复失败';retry.hidden=false;diagnostics.record({type:'fatal',message:String(error)});
    }
  }
  let sampledAt = 0;
  let scale = quality.scale;
  let stats = {};
  const frameSamples = [],cpuSamples=[],gpuSamples=[];
  function draw(now, frameMs = 0) {
    if (battleHud?.killerFrame) {
      try { renderKillerView(activeMode === 'battle' ? battle : null,battleHud.killerFrame,battleHud.viewRect); }
      catch(error) { console.error(error); battleHud.close(); pipeline.render(); }
      needsRender=true;
    } else pipeline.render();
    // The fall, the killcam and a hidden tab all produce frames far slower than gameplay.
    // Feeding them to the resolution controller made it ratchet the render scale down and
    // then take a dozen fast samples to climb back, which is what read as "sometimes the
    // resolution looks low".
    const unstable = !!deathTransition || !!battleHud?.watchingKillcam || document.hidden;
    if (unstable) {frameSamples.length=cpuSamples.length=gpuSamples.length=0;}
    else if(frameMs>0) {
      frameSamples.push(frameMs);cpuSamples.push(profiler.cpuMs);
      if(Number.isFinite(profiler.gpuMs))gpuSamples.push(profiler.gpuMs);
    }
    if (now - sampledAt < 1000 || frameSamples.length < 2) return;
    const samples = frameSamples.splice(0).sort((a, b) => a - b);
    const median=list=>{const values=list.splice(0).sort((a,b)=>a-b);return values.length?values[Math.floor(values.length*.5)]:null;};
    const cpuBudgetMs=median(cpuSamples) ?? 0,gpuBudgetMs=median(gpuSamples);
    const { calls, triangles } = renderer.info.render;
    const p50 = samples[Math.floor((samples.length - 1) * .5)];
    const p95 = samples[Math.floor((samples.length - 1) * .95)];
    const fps = 1000 * samples.length / samples.reduce((sum, ms) => sum + ms, 0);
    stats = { calls, triangles, p50, p95, fps, shaders: renderer.info.programs.length,
      scale: renderer.getPixelRatio(), reflection: reflection.status, gpu: quality.gpu,
      effects: pipeline.effects,
      cpuMs:profiler.cpuMs,gpuMs:profiler.gpuMs,quality:quality.name,width: canvas.width, height: canvas.height };
    if (!debug.hidden) debug.textContent = [
      quality.name, Math.round(fps) + ' FPS', p50.toFixed(1) + '/' + p95.toFixed(1) + ' ms',
      'CPU '+stats.cpuMs.toFixed(1)+' ms　GPU '+(stats.gpuMs?.toFixed(1) ?? '—')+' ms',
      calls + ' calls', triangles + ' tris', stats.shaders + ' shaders',
      'mirror ' + stats.reflection, 'scale ' + stats.scale.toFixed(2),
      'fx ' + (Object.keys(stats.effects).filter(key => stats.effects[key]).join('+') || 'none'),
      'wrist/elbow ' + (rig.wristError * 100).toFixed(1) + '/' + (rig.elbowError * 100).toFixed(1) + ' cm',
      'audio ' + (sound?.diagnostics().version ?? 'off'),
    ].join('  |  ');
    sampledAt = now;
    if (state === 'playing' && !unstable) adjustResolution(p50, p95,cpuBudgetMs,gpuBudgetMs);
  }

  const positions = [[0, 2, -8], [-3.7, 2.5, -11], [4.3, 1.4, -10],
    [-5.4, 1.35, -13], [2.2, 3.1, -14], [-1.7, 2.8, -12], [6, 2.7, -13]];
  const ray = new THREE.Raycaster();
  const impactRayPoint = new THREE.Vector3();
  const candidate = new THREE.Vector3();
  const obstacleRay = new THREE.Ray();
  const levelForward = new THREE.Vector3();
  let weaponClearance = 0;
  const hitNormal = new THREE.Vector3();
  const hitObject = { userData: { surface: 'ground' } };
  const boxHit = { object: hitObject, point: impactRayPoint, normal: hitNormal, distance: 0 };
  const targetSphere = new THREE.Sphere(target.position, .52);
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -ground.position.y);
  // Chain-link runs stay solid for movement but let bullets and grenades pass
  // through their visible gaps; only true solid volumes occlude a shot.
  const shotBoxes = obstacles.filter(bounds => bounds.shots !== false)
    .map(bounds => ({ bounds, surface: bounds.surface ?? 'metal' }));
  const targetHitPoint = new THREE.Vector3();
  const baseObstacleCount = obstacles.length;
  const baseShotBoxCount = shotBoxes.length;
  const mission = createMission(scene, obstacles, staticHit, () => {
    damageFx.getAnimations().forEach(animation => animation.cancel());
    damageFx.animate([{ opacity: .78 }, { opacity: 0 }], { duration: 380, easing: 'ease-out' });
    shakeTrauma = Math.min(1, shakeTrauma + .5);
  }, (point, size) => {
    explosions.burst(point, size);
    if (point.distanceToSquared(player) < 38 ** 2) playSound('drone-break', 1, 0, 1, false, point);
  }, point => {
    const dx = point.x-player.x, dz = point.z-player.z;
    const distance = Math.hypot(dx,dz);
    if (distance < 36) playSound(shotSound('carbine','near'), .54/(1+distance*.10),
      (dx*Math.cos(camera.rotation.y)-dz*Math.sin(camera.rotation.y))/Math.max(1,distance));
  }, refillReserves, () => random(), soldiers, dock.concrete, cheat);
  const guide = createMissionGuide(mission, obstacles);
  const pelletRay = new THREE.Ray();
  const cameraRight = new THREE.Vector3(), cameraUp = new THREE.Vector3();
  const targetContact = { object: { userData: { surface: 'metal' } },
    point: targetHitPoint, normal: new THREE.Vector3() };
  let nextHurtSound = 0;
  let shakeTrauma = 0;
  let nextHeartbeat = 0;
  let lowHealth = false;
  let battleHud;
  let combatFeedback;
  let battle;
  let renderKillerView;
  let nextMissionWeapon = '';
  let deathTransition = null;
  // Death releases pointer lock so the respawn loadout can be clicked. The
  // flag tells pointerlockchange that this unlock is deliberate, not the pause
  // menu's "lock was lost" path.
  let loadoutCursorUnlocked = false;
  // Incremented on every death and every skip, so a killcam scheduled for one
  // death can never open after the player already skipped it.
  let deathSequence = 0;
  const sampleFall = firstPersonFall.sampler();
  const fallFrame = [];
  function releasePointerForLoadout() {
    if (document.pointerLockElement !== canvas) return;
    loadoutCursorUnlocked = true;
    document.exitPointerLock();
  }
  function resumePointerLockFromGesture() {
    if (state !== 'playing' || document.pointerLockElement === canvas) return;
    try {
      const pending = canvas.requestPointerLock();
      pending?.catch?.(() => {});
    } catch { /* The click-to-resume hint remains as a fallback. */ }
  }
  const field=fieldMenu(range,()=>battle,()=>{clearControls();releasePointerForLoadout()},resumePointerLockFromGesture,id=>{
        slots[0]=weaponId=id;
        slotIndex=0;
        weapon=guns[weaponId];
        pendingWeapon=queuedWeapon=nextWeapon='';
        pendingSlotTransition=false;
        switchStarted=boltStarted=-Infinity;
        refilledAt=reloadProgress=0;
        ammo=magazines[weaponId]=weapon.capacity;
        reserves[weaponId]=weapon.reserve;
        setWeapon(weaponId);
        updateAmmo();
  });
  function beginDeath(clip, side) {
    field.close(false);
    clearControls();
    // The respawn picker lives under the mouse cursor. Holding pointer lock
    // hides it and routes every click to the canvas, which made the cards
    // impossible to choose by mouse.
    releasePointerForLoadout();
    deathSequence++;
    throwAction = null;
    cancelThrow();
    resetThrowables();
    deathTransition = {
      started: performance.now(),
      eye: camera.position.y,
      floor: player.y - eyeHeight - Math.max(0,jumpHeight),
      pitch: camera.rotation.x, yaw: camera.rotation.y, fov: camera.fov, aim,
      side: side < 0 ? -1 : 1,
      clip,
    };
    flash.setStrength(0);
    flash.clearSmoke();
    range.classList.add('player-falling');
    battleHud.showDeath(clip);
    needsRender = true;
  }

  function updateDeath(now) {
    if (!deathTransition) return;
    const death = deathTransition;
    const sequence = deathSequence;
    const age = (now - death.started) / 1000;
    if (age >= firstPersonFall.duration + .09) {
      deathTransition = null;
      // Close the death overlay first: removing .player-falling re-applies its styles, and
      // the killcam's first frame should not share a task with the layout flip either.
      battleHud.hideDeath();
      range.classList.remove('player-falling');
      if (death.outcome) finish(death.outcome);
      else requestAnimationFrame(() => {
        // The player may have skipped during the fall; do not open the killcam
        // after they already asked to move on.
        if (sequence !== deathSequence) return;
        battleHud.startKillcam(typeof death.clip === 'function' ? death.clip() : death.clip);
        needsRender = true;
      });
      if (!battleHud.watchingKillcam) needsRender = true;
      return;
    }
    const [drop, pitch, roll, gunDrop] = sampleFall(Math.max(0, age), fallFrame);
    camera.position.set(player.x, Math.max(death.floor + .36, THREE.MathUtils.lerp(death.eye, death.floor + .42, drop)), player.z);
    camera.rotation.set(death.pitch * (1 - drop * .5) + pitch, death.yaw - roll * death.side * .18, roll * death.side);
    blaster.position.y -= gunDrop;
    blaster.rotation.x -= gunDrop * .65;
    blaster.rotation.z -= gunDrop * death.side * .38;
    poseReload(reloadProgress, aim, 0, elapsed / 1000);
  }
  // F / Space skips the whole death sequence, including the fall before the
  // killcam exists. Previously those keys were ignored while falling, which
  // read as the game hanging at the black/fallen camera.
  function skipDeathSequence() {
    if (deathTransition) {
      const death = deathTransition;
      deathTransition = null;
      deathSequence++;
      battleHud.hideDeath();
      range.classList.remove('player-falling');
      if (death.outcome) {
        finish(death.outcome);
      } else if (activeMode === 'battle' && battle) {
        // Clear the respawn deferral immediately; the next simulation tick puts
        // the player back on the deck with the normal spawn transition.
        battle.player.reviveAt = Math.min(battle.player.reviveAt ?? 0, battle.match.time);
      }
      needsRender = true;
      return;
    }
    if (battleHud.watchingKillcam) {
      battleHud.close();
      needsRender = true;
    }
  }
  if (selectedMode !== 'training' || debugEnabled) {
    const replayGun = await createViewmodel(primary, true);
    replayGun.setVariant(settings.get('rifle'));
    replayGun.setPistolVariant(settings.get('pistol'));
    renderKillerView = createKillerView(renderer, scene, id => soldiers.createSoldier(viewmodel.worldWeapon(id)), replayGun,mission.makeDrone,selectedMode === 'battle' ? 2*teamSize : 1, weaponLightRig, view=>pipeline.renderReplay(view));
  }
  function prepareBattle() {
    return battle ??= createBattleMode({scene, demolition,sector:settings.get('sector'), concrete:dock.concrete, obstacles, route:mission.walkingRoute,
      staticHit, makeSoldier:(weapon, team)=>soldiers.createSoldier(
        weapon === 'shotgun' ? viewmodel.worldWeapon(weapon) : null, team,
      ), worldWeapon: viewmodel.worldWeapon, random:()=>random(), cheat,
      onTrace(ray,limit){dock.props?.hit(ray,limit,propImpact);},
      groundHeight:belowDeck?trenchHeight:null,
      blocksSight:dock.props?.blocksSight,
      onFootstep(bot){
        if(!battle.player.alive || battleHud.watchingKillcam)return;
        const x=bot.x-player.x,z=bot.z-player.z,d=Math.hypot(x,z);
        if(d>=12)return;
        const pan=(x*Math.cos(camera.rotation.y)-z*Math.sin(camera.rotation.y))/Math.max(.5,d);
        const gain=.35*(1-d/12)*(bot.team===battle.player.team ? .35 : .85);
        const feet=bot.groundY??0;
        playSound('step-'+footstepSurface(bot.x,bot.z,feet),gain,pan,.97,false,{x:bot.x,y:feet+.15,z:bot.z});
      },
      onBotGrenade(bot, x, z, kind) {
        const origin = new THREE.Vector3(bot.x, 1.3+(bot.groundY??0), bot.z);
        const direction = new THREE.Vector3(x - bot.x, 1.4, z - bot.z).normalize();
        return Boolean(throwables.throwable(kind, origin, direction, bot.id));
      },
      onNearMiss(dx, dz, strength) {
        const d = Math.max(.12, Math.hypot(dx, dz));
        const pan = THREE.MathUtils.clamp(
          (dx * Math.cos(camera.rotation.y) - dz * Math.sin(camera.rotation.y)) / d, -1, 1,
        );
        playSound('whiz', .25 + strength * .55, pan);
        suppression = Math.min(1, suppression + strength * .55);
      },
      onSpawn(a) {
        if (demolition) {
          deathSequence++;
          deathTransition=null;
          battleHud.hideDeath();
          battleHud.close();
          range.classList.remove('player-falling');
          clearControls();
          throwables.clear();
          slots=[a.owned||'','pistol',selectedMelee];
          lookYaw=a.yaw;
          recoilYaw=0;
        }
        if (battleHud.respawnWeapon) {
          slots[0] = battleHud.respawnWeapon;
          battleHud.clearLoadout();
        }
        if(pistolOnly)slots=['','pistol',''];
        slotIndex = slots[0]?0:1;
        weaponId = slots[slotIndex];
        weapon = guns[weaponId] ?? UNARMED;
        setWeapon(weaponId);
        a.weapon = weaponId;
        nextHurtSound = 0;
        shakeTrauma = 0;
        range.classList.remove('low-hp');
        lowHealth = false;
        camera.position.set(a.x,standingHeight,a.z);
        player.copy(camera.position);
        previousPlayer.copy(player);
        camera.rotation.set(0,a.yaw,0);
        lookPitch = recoilPitch = jumpHeight = verticalSpeed = 0;
        grounded = true; eyeHeight = standingHeight;
        pendingWeapon = queuedWeapon = '';pendingSlotTransition=false;
        burstHeat = burstShots = movePenalty = bufferedTriggerUntil = kick = kickVelocity = 0;
        lastShotTime=-Infinity;
        switchStarted = -Infinity;
        boltStarted = -Infinity;
        nextShot = refilledAt = reloadProgress = sprint = aim = weaponClearance = 0;
        for (const id of slots) {
          if (!id) continue;
          magazines[id] = guns[id].capacity;
          reserves[id] = challenge==='limited'?guns[id].capacity:weapons[id].reserve;
        }
        ammo = weaponId ? magazines[weaponId] : 0;
        updateAmmo();
        resetThrowables();
      },
      onEvent(e,clip) {
        if(e.type === 'death' && e.actor === 0){
          playSound('battle-death');
          if (!demolition&&!battle.match.wave&&!pistolOnly) battleHud.openLoadout(slots[0] || weaponId);
          battleHud.callout('蓝队：玩家阵亡');
          beginDeath(clip, battle.player.hitSide);
        }
        if (e.type === 'kill') {
          const killer = battle.match.actors[e.actor];
          if (e.value?.grenade) {
            const victim = battle.match.actors[e.target];
            if (victim) {
              // A second, smaller detonation on the body reads as the charge
              // finishing the target rather than a stray distant explosion.
              explosions.burst(new THREE.Vector3(victim.x, .85, victim.z), .55);
            }
            if (e.actor === 0) {
              hit.dataset.result = 'grenade-kill';
              hitUntil = elapsed + 460;
              hit.getAnimations().forEach(animation => animation.cancel());
              hit.animate([{scale:1.9},{scale:1}],{duration:260,easing:'ease-out'});
              battleHud.callout('高爆手雷 · 目标清除');
            }
          }
          if (killer && killer.id !== 0 && killer.team === battle.player.team) {
            battleHud.callout(killer.name + '：目标清除');
            if (killer.stats.streak > 1 && killer.stats.streak % 3 === 0) {
              battleHud.callout('侦察在线 · 全队 6 秒');
            }
          }
        }
        if(e.type === 'damage' && e.target === 0) {
          damageFx.animate([{opacity:.7},{opacity:0}],{duration:240});
          shakeTrauma = Math.min(1, shakeTrauma + .5);
          const src = battle.match.actors[e.actor];
          if (src) {
            const dx = src.x - player.x, dz = src.z - player.z;
            const fx = -Math.sin(camera.rotation.y), fz = -Math.cos(camera.rotation.y);
            const rx = Math.cos(camera.rotation.y), rz = -Math.sin(camera.rotation.y);
            const angle = Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz);
            hurtDir.style.setProperty('--hurt-angle', (angle * 180 / Math.PI).toFixed(1) + 'deg');
            hurtDir.getAnimations().forEach(animation => animation.cancel());
            hurtDir.animate([{ opacity: .85 }, { opacity: 0 }], { duration: 520, easing: 'ease-out' });
          }
          if (battle.player.hp > 0 && e.time >= nextHurtSound) {
            playSound('hurt', .55);
            nextHurtSound = e.time + .35;
          }
        }
        if (e.actor === 0 && (e.type === 'kill' || e.type === 'assist')) {
          battleHud.award(e, battle.match.actors[e.target]);
          if (e.type === 'kill') playKillSting(e.value ?? {});
        }
        if (e.type === 'shot' && e.actor !== 0 && !battleHud.watchingKillcam) {
          const source = battle.match.actors[e.actor];
          const dx = source.x - player.x, dz = source.z - player.z;
          const distance = Math.hypot(dx, dz);
          if (distance < 40) {
            const pan = (dx * Math.cos(camera.rotation.y) - dz * Math.sin(camera.rotation.y)) / Math.max(1, distance);
            playSound(shotSound(e.weapon,distance < 18 ? 'near' : 'far'), .48 * (1 - distance / 40), pan * .88, 1, false,
              { x: source.x, y: 1.35, z: source.z });
          }
        }
      }});
  }
  function staticHit(shotRay,limit=shotRange) {
    let distance = Math.min(shotRange,limit);
    let found = false;
    if (shotRay.intersectPlane(groundPlane, candidate) && !belowDeck?.(candidate.x,candidate.z) && shotRay.origin.distanceToSquared(candidate) < distance ** 2) {
      distance = shotRay.origin.distanceTo(candidate);
      found = true;
      impactRayPoint.copy(candidate);
      hitNormal.set(0, 1, 0);
      hitObject.userData.surface = 'ground';
    }
    // A short AI sight segment can reject most of the dock before ray testing.
    const {origin,direction}=shotRay;
    const endX=origin.x+direction.x*distance,endZ=origin.z+direction.z*distance;
    const left=Math.min(origin.x,endX),right=Math.max(origin.x,endX);
    const near=Math.min(origin.z,endZ),far=Math.max(origin.z,endZ);
    for (const { bounds, surface } of shotBoxes) {
      if(bounds.max.x<left || bounds.min.x>right || bounds.max.z<near || bounds.min.z>far)continue;
      if (!shotRay.intersectBox(bounds, candidate)) continue;
      const squared = shotRay.origin.distanceToSquared(candidate);
      if (squared >= distance ** 2) continue;
      distance = Math.sqrt(squared);
      found = true;
      impactRayPoint.copy(candidate);
      hitNormal.set(
        Math.abs(candidate.x - bounds.min.x) < .001 ? -1 : Number(Math.abs(candidate.x - bounds.max.x) < .001),
        Math.abs(candidate.y - bounds.min.y) < .001 ? -1 : Number(Math.abs(candidate.y - bounds.max.y) < .001),
        Math.abs(candidate.z - bounds.min.z) < .001 ? -1 : Number(Math.abs(candidate.z - bounds.max.z) < .001),
      ).normalize();
      hitObject.userData.surface = surface;
    }
    boxHit.distance = distance;
    return found ? boxHit : null;
  }
  const center = new THREE.Vector2();
  const keys = new Set();
  const movement = new THREE.Vector2();
  ray.far = camera.far;
  const playerRadius = world.radius;
  const crouchKeys = () => [binds.crouch, 'ControlLeft', 'ControlRight'].filter(Boolean);
  const wantsToCrouch = () => crouchKeys().some(code => keys.has(code));
  let heldKeys = new Set();
  let eyeHeight = standingHeight;
  let jumpHeight = 0;
  let grounded = true;
  let verticalSpeed = 0;
  let state = 'ready';
  let exitConfirmPending = false;
  let activeMode = selectedMode;
  let activeDifficulty = selectedDifficulty;
  let elapsed = 0;
  let accumulator = 0;
  let nextJump = false;
  let nextReload = false;
  let nextInteract = false;
  let nextDrop = false;
  let nextPickup = false;
  let nextWeaponAction = false;
  let autoPickupContact = -1;
  let nextWeapon = '';
  let pendingWeapon = '';
  let pendingSlotTransition=false;
  let queuedWeapon = '';
  let switchStarted = -Infinity;
  let sprint = 0;
  let mouseX = 0;
  let mouseY = 0;
  const previousPlayer = new THREE.Vector3();
  const player = new THREE.Vector3();
  let simulatedInput = false;
  let random = Math.random;
  function seedRandom(seed){
    let state=seed >>> 0;
    random=()=>{
      state=(Math.imul(state,1664525)+1013904223)>>>0;
      return state/4294967296;
    };
  }
  let worstWristError = 0;
  let score = 0;
  let best = null;
  const drill=document.createElement('aside');drill.className='drill';drill.hidden=true;range.querySelector('.hud').append(drill);
  let trainingStart=0,chainBest=0,reactionTotal=0,targetSince=0,holdFireUntil=0,identified=0;
  const drillTime=()=>tutorialEl.hidden?elapsed-trainingStart:0;
  let trainingChain = 0, trainingLastKill = -Infinity;
  let slots = [primary, 'pistol', selectedMelee];
  let slotIndex = 0;
  let weaponId = primary;
  let weapon = guns[primary];
  const magazines = {}, reserves = {}; // Filled from the equipped loadout at round start.
  let ammo = weapon.capacity;
  const UNARMED = { label:'空手', melee:true, range:0, damage:0, interval:400, spread:0, recoil:0,
    capacity:0, reserve:0, reload:1, pellets:1, automatic:false, adsRate:18, adsSpread:.3, movingSpread:.8, falloffStart:1, falloffLength:1 };
  let confirmedHits = 0;
  let shots = 0;
  let lockRequest;
  let lookPitch = 0;
  let lookYaw = 0;
  let recoilPitch = 0;
  let recoilYaw = 0;
  let shotFresh = false;
  let lastShotTime = -Infinity;
  let suppression = 0;
  let refilledAt = 0;
  let reloadMs=0,movePenalty=0;
  let nextShot = 0;
  let meleeLockedUntil = 0;
  let boltStarted = -Infinity;
  let pumpStarted = -Infinity;
  let pumpSoundStage = 0;
  let fireHeld = false;
  let firePressed = false;
  let aimHeld = false;
  let rightHeld = false;
  let sniperScope = 0; // 0 = hip, 2 = 2x optic, 4 = 4x optic. Never 6x.
  let scopeZoom = 1;
  let aim = 0;
  const aimedPosition = new THREE.Vector3();
  let hitUntil = 0;
  let lastImpactTime = -Infinity;
  let impactCombo = 0;
  let kick = 0;
  let flashStarted = -Infinity;
  let kickVelocity = 0;
  let burstHeat = 0, burstShots = 0, bufferedTriggerUntil = 0;
  // Six barrels take time to accelerate; the motor coasts down after the
  // trigger is released. This value also drives the rotor and the motion blur.
  let gatlingSpin = 0, gatlingMotorWasLive = false, gatlingLatchUntil = 0;
  const throwableOrder = ['frag', 'smoke', 'flash'];
  // One of each per life. Respawn refills all three (see onSpawn and beginDeath).
  const throwableCounts = { frag: 1, smoke: 1, flash: 1 };
  let throwableIndex = 0;
  let throwAction = null;
  let nextThrowable = false, nextCycleThrowable = false;
  let nextLightning = 7000 + Math.random() * 12000;
  let nextSpaceCheck = 0;
  let nextRipple = 0;
  const ripplePoint = new THREE.Vector3(), rippleNormal = new THREE.Vector3(0, 1, 0);
  const muzzleMotion = {};
  const turnLag = new THREE.Vector2();
  let breath = 0;
  let landing = 0;
  let stride = 0;
  let strideWeight = 0;
  let reloadProgress = 0;
  let targetIndex = 0;
  let shadowTick = -1;
  let audio;
  let sound;
  let thunderAt=Infinity;
  let roomBlend=0;
  let reloadSoundsPlayed = 0;
let shellsInserted = 0;
  const battleFoley = new Set(['reload-out', 'reload-in', 'reload-bolt', 'shotgun-in', 'shotgun-pump', 'weapon-ready', 'weapon-stow', 'jump', 'land', 'hurt', 'battle-death', 'ui-tab', 'aim-in']);

  // The material under the feet is read from the same solid boxes the player stands on:
  // wooden pallets report wood, the rail and the east platform report metal, and the
  // rest is concrete, or wet concrete while the level is raining.
  function footstepSurface(x, z, feet) {
    let surface = null, top = -Infinity;
    for (const box of obstacles) {
      if (!box?.min || !box.surface) continue;
      if (x < box.min.x || x > box.max.x || z < box.min.z || z > box.max.z) continue;
      const y = box.max.y;
      if (y > feet + .09 || y < feet - .45 || y <= top) continue;
      top = y;
      surface = box.surface;
    }
    if (surface === 'metal') return 'metal';
    if (surface === 'wood') return 'wood';
    if (feet<.1 && weather.depth(x,z)>.04) return 'water';
    return weather.wetness(x,z,feet)>.13 ? 'concrete-wet' : 'concrete';
  }

  function playSound(name, gain, pan, pitch, local, source) {
    if ((activeMode === 'battle' || battleHud?.watchingKillcam) && battleFoley.has(name)) name = 'foley-' + name;
    if (audio?.state !== 'running') return;
    // Cost is one box sweep per event, never per frame. Player-held sounds stay dry.
    const spatial = source && !local ? acoustics(player, source) : null;
    sound?.play(name, gain, pan, pitch, local, undefined, spatial);
  }

  function playerFoley(name, gain = 1) {
    if (activeMode === 'battle') {
      battle.recordFoley(name, gain);
      if (battle.player?.alive) {
        if (name === 'jump' || name === 'land') battle.noise(player.x, player.z, name === 'land' ? 16 : 9);
        else if (/^(reload|shotgun-|weapon-)/.test(name)) battle.noise(player.x, player.z, 7);
      }
    }
    playSound(name, gain);
  }

  let scopePulseTimer = 0;
  function resetSniperScope() {
    sniperScope = 0;
    aimHeld = false;
    rightHeld = false;
    delete range.dataset.scope;
  }

  function pulseScope() {
    if (!scopeView) return;
    scopeView.classList.remove('swap');
    void scopeView.offsetWidth;
    scopeView.classList.add('swap');
    clearTimeout(scopePulseTimer);
    scopePulseTimer = setTimeout(() => scopeView.classList.remove('swap'), 520);
  }

  // The AWM is a click-to-toggle optic rather than a hold-to-aim sight:
  // 2x on the first press, 4x on the second, and back to the hip on the third.
  function cycleSniperScope() {
    if (weaponId !== 'l96' || state !== 'playing' || deathTransition || battleHud?.watchingKillcam) return false;
    const next = nextSniperScope(sniperScope);
    sniperScope = next;
    if (next) {
      aimHeld = true;
      if (next === 4) {
        playSound('scope-zoom', .55);
        pulseScope();
      }
    } else {
      aimHeld = false;
    }
    return true;
  }

  function updateScopeHud(scoped) {
    if (!scopeView) return;
    const zoom=weapon.optic?4:sniperScope;
    if (!scoped || !zoom) {
      delete range.dataset.scope;
      return;
    }
    range.dataset.scope = String(zoom);
    writeText(scopeMag, sniperScopeLabel(zoom));
    writeText(scopeHint,weapon.optic?'松开右键退出瞄准':zoom >= 4 ? '右键退出瞄准' : '右键切换 4×');
  }

  function writeText(element, value) {
    if (element.textContent !== value) element.textContent = value;
  }

  const restart=document.createElement('button');restart.type='button';restart.className='menu-link';restart.textContent='重新开始';
  restart.addEventListener('click',requestLock);
  action.after(restart);restart.hidden=true;
  new MutationObserver(()=>{restart.hidden=state!=='paused';if(state==='paused'){result.hidden=false;result.textContent=missionTitle+'　'+Math.floor(elapsed/1000)+' 秒　'+(activeMode==='battle'?battle.match.scores.blue+' ∶ '+battle.match.scores.red:'命中 '+confirmedHits)}}).observe(overlay,{attributes:true,attributeFilter:['hidden']});
  const pauseSettings = document.querySelector('#pause-settings');
  interfacePanel(pauseSettings);
  const settingsGrid = document.querySelector('#pause-settings-grid');
  const settingsReset = document.querySelector('#settings-reset');
  const settingRows = new Map();
  let crosshairSelect;
  function persistGameplay() {
    for (const field of gameplayFields) settings.set(field.key, String(gameplay[field.key]));
    settings.set('crosshair', gameplay.crosshair);
    saveSettings(settings);
  }
  function setGameplay(key, value) {
    gameplay[key] = value;
    if (key === 'fov') {
      baseFov = value;
      if (state !== 'playing') {
        camera.fov = value;
        camera.updateProjectionMatrix();
      }
    }
    if (key === 'masterVolume') sound?.setVolume(value);
    applyGameplaySettings(gameplay, range);
    persistGameplay();
  }
  function syncSettingRow(field, value) {
    const row = settingRows.get(field.key);
    if (!row) return;
    const input = row.querySelector('input');
    const output = row.querySelector('output');
    input.value = value;
    output.textContent = field.percent ? Math.round(value * 100) + '%'
      : Number(value).toFixed(field.digits ?? 0) + (field.suffix ?? '');
  }
  for (const field of gameplayFields) {
    const row = createSettingRow(field, gameplay[field.key], value => setGameplay(field.key, value));
    settingRows.set(field.key, row);
    settingsGrid.append(row);
  }
  {
    const row = document.createElement('label');
    row.className = 'setting-row';
    const caption = document.createElement('span');
    caption.textContent = '准星颜色';
    const select = document.createElement('select');
    const level = profileSummary().level;
    for (const [key, color] of Object.entries(crosshairColors)) {
      const option = document.createElement('option');
      option.value = key;
      const unlocked = unlockedCrosshair(key, level);
      option.disabled = !unlocked;
      option.textContent = color.label + (unlocked ? '' : ' · LV ' + (levelColors[key] ?? 1));
      select.append(option);
    }
    if (!unlockedCrosshair(gameplay.crosshair, level)) {
      gameplay.crosshair = 'white';
      settings.set('crosshair', 'white');
    }
    select.value = gameplay.crosshair;
    select.addEventListener('change', () => {
      crosshairSelect.output.textContent = crosshairColors[select.value].label;
      setGameplay('crosshair', select.value);
    });
    const output = document.createElement('output');
    output.textContent = crosshairColors[gameplay.crosshair].label;
    row.append(caption, select, output);
    crosshairSelect = { select, output };
    settingsGrid.append(row);
  }
  const weatherRow=document.createElement('label');
  weatherRow.className='setting-row';
  weatherRow.textContent='天气过渡';
  const forecast=document.createElement('select');
  const names={clear:'晴朗',overcast:'阴天',storm:'暴雨',afterrain:'雨后'};
  for(const key of Object.keys(forecasts))forecast.add(new Option(names[key],key));
  forecast.value=weather.name;
  forecast.onchange=()=>{weather.set(forecast.value);settings.set('weather',weather.name);saveSettings(settings);};
  weatherRow.append(forecast);
  settingsGrid.append(weatherRow);
  settingsReset.addEventListener('click', () => {
    for (const field of gameplayFields) {
      const value = gameplayDefaults[field.key];
      syncSettingRow(field, value);
      setGameplay(field.key, value);
    }
    crosshairSelect.select.value = gameplayDefaults.crosshair;
    crosshairSelect.output.textContent = crosshairColors[gameplayDefaults.crosshair].label;
    setGameplay('crosshair', gameplayDefaults.crosshair);
  });
  const keybindGrid = document.querySelector('#keybind-grid');
  const keybindReset = document.querySelector('#keybind-reset');
  const keybindButtons = new Map();
  function refreshKeybinds() {
    for (const action of keybindActions) {
      const button = keybindButtons.get(action.key);
      if (button) {
        button.textContent = keyLabel(binds[action.key]);
        button.classList.remove('listening');
      }
    }
    updateThrowables();
  }
  function listenForKey(action) {
    keybindListening = action;
    const button = keybindButtons.get(action);
    button.textContent = '按下新键…';
    button.classList.add('listening');
  }
  for (const action of keybindActions) {
    const row = document.createElement('div');
    row.className = 'keybind-row';
    const caption = document.createElement('span');
    caption.textContent = action.label;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'keybind-key';
    button.textContent = keyLabel(binds[action.key]);
    button.addEventListener('click', () => listenForKey(action.key));
    keybindButtons.set(action.key, button);
    row.append(caption, button);
    keybindGrid.append(row);
  }
  window.addEventListener('keydown', event => {
    if (!keybindListening) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.code !== 'Escape' && assignKeybind(binds, keybindListening, event.code)) {
      saveKeybinds(binds);
      rebuildHeldKeys();
      refreshKeybinds();
    } else {
      refreshKeybinds();
    }
    keybindListening = null;
  }, true);
  keybindReset.addEventListener('click', () => {
    Object.assign(binds, keybindDefaults);
    saveKeybinds(binds);
    rebuildHeldKeys();
    refreshKeybinds();
  });
  function showExitConfirm() {
    exitConfirm.hidden = false;
    exitCancel.focus({ preventScroll: true });
  }
  function hideExitConfirm() {
    exitConfirm.hidden = true;
  }
  leaveMission.addEventListener('click', showExitConfirm);
  exitCancel.addEventListener('click', hideExitConfirm);
  exitAccept.addEventListener('click', () => { window.location.assign('./'); });
  exitConfirm.addEventListener('click', event => { if (event.target === exitConfirm) hideExitConfirm(); });
  pauseSettings.hidden = false;

  function updateAmmo() {
    const name = !weaponId ? '空手' : activeMode !== 'training' ? weapon.label : '弹匣';
    writeText(ammoLabel.previousElementSibling, name);
    const mode = !weaponId || weapon.melee ? '近战'
      : weapon.boltCycle ? '栓动' : weapon.pumpCycle ? '泵动' : weapon.spinUp ? '电动' : weapon.automatic ? '自动' : '半自动';
    writeText(ammoMode, mode);
    const low = Boolean(weaponId) && !weapon.melee && ammo <= Math.ceil(weapon.capacity * .25);
    ammoLabel.closest('.ammo')?.classList.toggle('low-ammo', low);
    if (weaponId) viewmodel.setAmmo?.(weaponId, ammo);
    if (!weaponId || weapon.melee) {
      writeText(ammoLabel, '—');
      writeText(reserveLabel, '');
      return;
    }
    writeText(ammoLabel, refilledAt ? '…' : String(ammo).padStart(2, '0'));
    writeText(reserveLabel, ' / ' + (cheat.infiniteAmmo ? '∞'
      : activeMode !== 'training' ? reserves[weaponId] : weapon.capacity));
  }

  const tutorialSteps = [
    { text: '用 WASD 移动，走到掩体后再继续。', done: () => player.distanceTo(tutorialOrigin) > 1.6 },
    { text: '向靶子射击：鼠标左键开火。', done: () => shots > 0 },
    { text: '按住鼠标右键瞄准；AWM 为点按切换 2× / 4× 倍镜。', done: () => aim > .72 },
    { text: '按 R 换弹；实战中弹匣打空会自动换弹。', done: () => tutorialReloads > 0 },
    { text: '击碎 3 个悬浮靶，完成本轮基础训练。', done: () => score >= 3 },
  ];
  let tutorialDone = false;
  try { tutorialDone = localStorage.getItem('range60.tutorial.v1') === 'done'; } catch { /* defaults */ }
  let tutorialStep = 0, tutorialReloads = 0;
  const tutorialOrigin = new THREE.Vector3();
  function renderTutorial() {
    const step = tutorialSteps[tutorialStep];
    tutorialEl.hidden = !step;
    if (!step) return;
    tutorialText.textContent = step.text;
    tutorialProgress.textContent = (tutorialStep + 1) + ' / ' + tutorialSteps.length;
  }
  function startTutorial() {
    tutorialStep = 0;
    renderTutorial();
  }
  function finishTutorial() {
    trainingStart=targetSince=elapsed;
    shots=confirmedHits=score=trainingChain=chainBest=reactionTotal=identified=holdFireUntil=0;
    trainingLastKill=-Infinity;scoreLabel.textContent='00';
    tutorialDone = true;
    tutorialEl.hidden = true;
    try { localStorage.setItem('range60.tutorial.v1', 'done'); } catch { /* session only */ }
  }
  function updateTutorial() {
    if (tutorialDone || activeMode !== 'training' || tutorialEl.hidden) return;
    const step = tutorialSteps[tutorialStep];
    if (!step?.done()) return;
    tutorialStep++;
    if (tutorialStep >= tutorialSteps.length) finishTutorial();
    else renderTutorial();
  }
  tutorialRestart.addEventListener('click', () => {
    tutorialDone = false;
    try { localStorage.removeItem('range60.tutorial.v1'); } catch { /* session only */ }
    tutorialStep = 0;
    if (activeMode === 'training') startTutorial();
  });

  function updateThrowables() {
    const kind = throwableOrder[throwableIndex];
    const count = throwableCounts[kind] ?? 0;
    throwableName.textContent = throwables.labels[kind];
    throwableCount.textContent = cheat.infiniteGrenades && count > 0 ? '∞' : '×' + count;
    throwableKey.textContent = keyLabel(binds.throwable) || '—';
    if (throwableCycle) throwableCycle.textContent = (keyLabel(binds.cycleThrowable) || '4') + ' 切换';
    throwablesPanel.hidden = activeMode !== 'battle' || !weaponId || pistolOnly;
    throwablesPanel.classList.toggle('empty', count <= 0);
  }
  function resetThrowables() {
    throwableCounts.frag = throwableCounts.smoke = throwableCounts.flash = pistolOnly?0:1;
    throwableIndex = 0;
    throwAction = null;
    cancelThrow();
    updateThrowables();
  }
  function cycleThrowable() {
    for (let i = 1; i <= throwableOrder.length; i++) {
      const next = (throwableIndex + i) % throwableOrder.length;
      if (throwableCounts[throwableOrder[next]] > 0) {
        throwableIndex = next;
        updateThrowables();
        return;
      }
    }
  }
  function throwGrenade() {
    if (state !== 'playing' || deathTransition || activeMode !== 'battle' || !weaponId || weapon.melee) return false;
    if (battle?.match?.demolition && (battle.match.countdown || battle.match.demolition.winner || battle.match.demolition.action?.id===0)) return false;
    if (refilledAt || sprint > .55 || !battle?.player.alive || throwAction) return false;
    const kind = throwableOrder[throwableIndex];
    if (!throwableCounts[kind]) return false;
    throwAction = { kind, start: elapsed, released: false };
    aim = 0;
    startThrow(kind, elapsed / 1000);
    playerFoley('weapon-stow', .25);
    return true;
  }
  function releaseThrow() {
    const action = throwAction;
    if (!action || action.released) return;
    action.released = true;
    if (!throwableCounts[action.kind]) return;
    const direction = new THREE.Vector3();
    camera.getWorldDirection(direction);
    // Released from the extended hand. The viewmodel palm is in camera space, so its
    // world position already includes the current camera transform.
    const origin = new THREE.Vector3();
    throwOrigin(origin);
    if (!Number.isFinite(origin.x) || origin.lengthSq() < .01 || origin.distanceToSquared(camera.position) > 4) {
      origin.copy(camera.position).addScaledVector(direction, .5);
      origin.y -= .03;
    }
    origin.addScaledVector(direction, .08);
    playerFoley('melee-swing', .3);
    if (!throwables.throwable(action.kind, origin, direction, 0)) return;
    if (!cheat.infiniteGrenades) {
      throwableCounts[action.kind]--;
      if (!throwableCounts[action.kind]) cycleThrowable();
    }
    updateThrowables();
  }
  function throwableExploded(kind, x, y, z, owner = 0) {
    if(kind==='frag'||kind==='rocket')dock.props?.blast(new THREE.Vector3(x,y,z),kind==='frag'?3:5,propImpact);
    const dx = x - player.x, dz = z - player.z;
    const distance = Math.hypot(dx, dz);
    const pan = THREE.MathUtils.clamp(
      (dx * Math.cos(camera.rotation.y) - dz * Math.sin(camera.rotation.y)) / Math.max(1, distance), -1, 1);
    if (kind === 'frag') {
      // Debris chunks on top of the layered blast in throwables.js.
      explosions.burst(new THREE.Vector3(x, y, z), .5);
      shakeTrauma = Math.min(1, shakeTrauma + .95 * Math.max(0, 1 - distance / 34));
      playSound('grenade-blast', 1.15 / (1 + distance * .08), pan, 1, false, { x, y, z });
      if (activeMode === 'battle') battle?.explode(x, y, z, 8.5, 210, owner);
    } else if (kind === 'rocket') {
      explosions.burst(new THREE.Vector3(x, y, z), 1.15);
      shakeTrauma = Math.min(1, shakeTrauma + 1.25 * Math.max(0, 1 - distance / 42));
      playSound('rocket-blast', 1.35 / (1 + distance * .07), pan, 1, false, { x, y, z });
      if (activeMode === 'battle') battle?.explode(x, y, z, weapons.rpg.rocketRadius, weapons.rpg.rocketDamage, owner, 'rpg');
      if (mission.active) {
        mission.explode(x, y, z, weapons.rpg.rocketRadius, weapons.rpg.rocketDamage);
        flushMissionKills();
      }
    } else if (kind === 'smoke') {
      playSound('smoke-hiss', .75 / (1 + distance * .1), pan, 1, false, { x, y, z });
    }
  }
  function flashbangBurst(x, y, z) {
    if (activeMode !== 'battle' || !battle?.player.alive) return;
    const toBlast = new THREE.Vector3(x, y, z).sub(camera.position);
    const distance = toBlast.length();
    if (distance > 14) return;
    const facing = new THREE.Vector3();
    camera.getWorldDirection(facing);
    const exposure = Math.max(0, toBlast.normalize().dot(facing));
    if (exposure <= .05) return;
    const strength = Math.min(1, (1 - distance / 14) * (.35 + exposure * .65));
    flashbangFx.getAnimations().forEach(animation => animation.cancel());
    flashbangFx.animate([
      { opacity: strength },
      { opacity: strength * .7, offset: .35 },
      { opacity: 0 },
    ], { duration: 900 + strength * 900, easing: 'ease-out' });
    shakeTrauma = Math.min(1, shakeTrauma + strength * .5);
    playSound('ui-tab', .6);
  }

  function refillReserves() {
    let received = false;
    for (const id of slots) {
      if (!id || weapons[id].melee) continue;
      const total = Math.min(weapons[id].reserve, reserves[id] + Math.ceil(weapons[id].reserve * .55));
      received ||= total !== reserves[id];
      reserves[id] = total;
    }
    updateAmmo();
    return received;
  }

  function requestWeapon(id, time) {
    if (activeMode === 'training' || !slots.includes(id)) return;
    if (throwAction) { throwAction = null; cancelThrow(); }
    if (time < switchStarted + switchDuration || time < boltStarted + (weapon.boltCycle ?? 0)) {
      queuedWeapon = id;
      return;
    }
    if (id === weaponId) return;
    pendingWeapon = id;
    switchStarted = time;
    refilledAt = reloadProgress = reloadSoundsPlayed = 0;
    updateAmmo();
    playerFoley('weapon-stow');
  }

  function updateWeaponSwitch(time) {
    if ((pendingWeapon || pendingSlotTransition) && time + .01 >= switchStarted + stowDuration) {
      if (weaponId) magazines[weaponId] = ammo;
      weaponId = pendingWeapon;
      pendingSlotTransition=false;
      pendingWeapon = '';
      weapon = guns[weaponId] ?? UNARMED;
      slotIndex = Math.max(0,slots.indexOf(weaponId));
      lastShotTime=-Infinity;
      burstHeat=burstShots=0;
      ammo = weaponId ? (magazines[weaponId] ?? weapon.capacity) : 0;
      setWeapon(weaponId);
      resetSniperScope();
      if(mission.active) mission.history.event('weapon',0,null,null,weaponId);
      if(activeMode==='battle') battle.replay.record({type:'weapon',time:battle.match.time,actor:0,weapon:weaponId});
      updateAmmo();
      playerFoley('weapon-ready');
    }
    if (time + .01 >= switchStarted + switchDuration && time >= boltStarted + (weapon.boltCycle ?? 0) && queuedWeapon) {
      const id = queuedWeapon;
      queuedWeapon = '';
      requestWeapon(id, time);
    }
  }

  function slotForWeapon(id) {
    if (weapons[id]?.melee) return 2;
    if (id === 'pistol') return 1;
    return 0;
  }
  function switchToSlot(index) {
    // Inventory mutations use the same replacement boundary as keyboard switching.
    pendingWeapon=slots[index] ?? '';
    pendingSlotTransition=true;queuedWeapon='';
    switchStarted=elapsed;
    refilledAt=reloadProgress=reloadSoundsPlayed=0;
    burstShots=0;
    shotFresh=true;
    slotIndex=index;updateAmmo();
  }
  function dropCurrentWeapon() {
    if(challenge==='limited'||pistolOnly)return;
    if (activeMode !== 'battle' || !weaponId || !battle || elapsed < switchStarted + switchDuration) return;
    if (weapon.melee) {
      // The fighting knife is part of the operator's kit, not a disposable
      // pickup. G still picks up a nearby gun, but it can never shed the blade.
      meleeLockedUntil = elapsed + 1100;
      playerFoley('ui-tab', .45);
      return;
    }
    if (weaponId) magazines[weaponId] = ammo;
    battle.dropWeapon(weaponId, player.x, player.z, false);
    slots[slotIndex] = '';
    playerFoley('weapon-stow', .7);
    const next = slots.findIndex(id => id);
    switchToSlot(next >= 0 ? next : slotIndex);
  }
  function takePickup(pickup) {
    if(challenge==='limited'||pistolOnly)return false;
    if (!pickup || weapons[pickup.weapon]?.melee) return false;
    const target = slotForWeapon(pickup.weapon);
    const old = slots[target];
    if (old && old !== pickup.weapon) {
      if (old === weaponId && weaponId) magazines[weaponId] = ammo;
      // A weapon dropped during a swap must not be picked up by the automatic
      // pickup on the next frame, or the player would swap back and forth.
      battle.dropWeapon(old, player.x, player.z, false);
    }
    battle.removePickup(pickup.id);
    slots[target] = pickup.weapon;
    magazines[pickup.weapon] = guns[pickup.weapon].capacity;
    reserves[pickup.weapon] = weapons[pickup.weapon].reserve;
    if (!weaponId || slotIndex === target) switchToSlot(target);
    updateAmmo();
    playSound('weapon-ready', .55);
    return true;
  }
  function pickUpWeapon() {
    if (activeMode !== 'battle' || !battle) return;
    const pickup = battle.nearestPickup(player.x, player.z);
    if (pickup && pickup.dist <= 1.8) takePickup(pickup);
  }
  function weaponAction() {
    if (activeMode !== 'battle' || !battle) return;
    const pickup = battle.nearestPickup(player.x, player.z, true);
    // G is the single ground-weapon key: pick up or swap when a weapon is in
    // reach, otherwise drop the current weapon. Weapons just dropped by the
    // player stay inert until they step away.
    if (pickup && pickup.dist <= 1.8) takePickup(pickup);
    else dropCurrentWeapon();
  }
  function autoPickup() {
    if (activeMode !== 'battle' || !battle || !battle.player.alive) return;
    const pickup = battle.nearestPickup(player.x, player.z, true);
    if (!pickup || pickup.dist > 1.4) {
      autoPickupContact = -1;
      return;
    }
    // Auto pickup only fires when entering a weapon's radius. If the player
    // already stood next to a gun, dropping the last weapon with G must not
    // turn that same gun into an accidental pickup until they leave and return.
    if (pickup.id === autoPickupContact) return;
    autoPickupContact = pickup.id;
    // Fill an empty slot automatically, even while another weapon is in hand.
    // Occupied slots are swapped deliberately with G.
    if (slots[slotForWeapon(pickup.weapon)]) return;
    takePickup(pickup);
  }
  function meleeSwing(time) {
    if (activeMode==='battle' && demolition && (battle.match.countdown || battle.match.demolition.action?.id===0)) return false;
    if (time + .01 < nextShot || time + .01 < switchStarted + switchDuration) return false;
    nextShot = time + weapon.interval;
    playSound('melee-swing', .6, 0, 1, true);
    camera.updateMatrixWorld(true);
    ray.setFromCamera(center, camera);
    const reach = weapon.range ?? 2.1;
    let point = null, killed = false;
    if (activeMode === 'battle' && battle.player.alive) {
      battle.player.weapon = weaponId;
      meleeStrike(time / 1000);
      const result = battle.meleeHit(ray.ray, reach, weapon);
      if (result) { point = result.point; killed = result.killed; }
    } else if (mission.active) {
      meleeStrike(time / 1000);
      const result = mission.shoot(ray.ray, reach, weapon);
      if (result) { point = result.point; killed = result.killed; }
    } else {
      meleeStrike(time / 1000);
      const contact = ray.ray.intersectSphere(targetSphere, targetHitPoint);
      if (contact && ray.ray.origin.distanceTo(contact) < reach) {
        point = targetHitPoint;
        score++; confirmedHits++;
        scoreLabel.textContent = String(score).padStart(2, '0');
        fragments.breakTarget(target, targetHitPoint, ray.ray.direction);
        targetIndex = (targetIndex + 1) % positions.length;
        updateTarget(time);
        playSound('ricochet');
      }
    }
    if (point) {
      playSound('melee-hit', .6);
      confirmedHits++;
      impactFeedback(point, time);
      hit.dataset.result = killed ? 'kill' : 'hit';
      hitUntil = time + (killed ? 390 : 200);
      if (activeMode === 'training') trainingKill(time);
      flushMissionKills();
    }
    return true;
  }

  function updateTarget(time) {
    const [x, y, z] = positions[targetIndex];
    const angle = time / 1_000 * (1.1 + time / 30_000) + targetIndex;
    target.position.set(x + Math.sin(angle) * Math.min(2, time / 20_000),
      y + Math.sin(angle * 1.3) * 0.36, z);
    target.lookAt(camera.position);
    target.updateMatrixWorld(true);
  }

  function canStandAt(x, z, feet = 0, head = standingHeight + .08) {
    return (activeMode !== 'battle' || !battle?.match.actors.some(a=>a.id && a.alive && feet < a.y+.1 && Math.hypot(x-a.x,z-a.z)<.4))
      && (!mission.active || !mission.blocksPlayer(x, z, feet))
      && obstacles.every(({ min, max }) => head <= min.y || feet >= max.y ||
      x <= min.x - playerRadius || x >= max.x + playerRadius ||
      z <= min.z - playerRadius || z >= max.z + playerRadius);
  }

  function overlapsFeet(box, x, z) {
    return x > box.min.x-playerRadius && x < box.max.x+playerRadius
      && z > box.min.z-playerRadius && z < box.max.z+playerRadius;
  }

  function supportAt(x, z, highest) {
    let top = belowDeck?.(x,z)?-3.2:0;
    for (const box of obstacles) {
      if (box.max.y > top && box.max.y <= highest+.0001 && overlapsFeet(box,x,z)) top = box.max.y;
    }
    return top;
  }

  function movePlayerAxis(x, z) {
    const top = grounded ? supportAt(x,z,jumpHeight+.24) : jumpHeight;
    const feet = Math.max(jumpHeight,top);
    if (!canStandAt(x,z,feet,feet+eyeHeight+.09)) return;
    jumpHeight = feet;
    camera.position.set(x,eyeHeight+feet,z);
  }

  function reset(mode = selectedMode, difficulty = selectedDifficulty, startingWeapon = primary) {
    dock.props?.reset();
    clearControls();
    autoPickupContact = -1;
    deathTransition = null;
    field.close(false);
    loadoutCursorUnlocked = false;
    range.classList.remove('player-falling');
    pendingWeapon = queuedWeapon = '';pendingSlotTransition=false;
    switchStarted = -Infinity;
    resetSniperScope();
    aim = weaponClearance = 0;
    flash.clearSmoke();
    fragments.clear();
    impacts.clear();
    explosions.clear();
    throwables.clear();
    resetThrowables();
    nextThrowable = nextCycleThrowable = false;
    reflection.invalidate();
    boltStarted = -Infinity;
    lookPitch = lookYaw = recoilPitch = recoilYaw = shots = elapsed = score = refilledAt = nextShot = hitUntil = kick = targetIndex = 0;
    trainingStart=chainBest=reactionTotal=targetSince=holdFireUntil=identified=0;
    trainingChain = 0;
    trainingLastKill = -Infinity;
    gatlingSpin = 0;
    gatlingMotorWasLive = false;
    gatlingLatchUntil = 0;
    suppression = 0;
    shotFresh = false;
    lastShotTime = -Infinity;
    lastImpactTime = -Infinity;
    impactCombo = 0;
    shownHit = false;
    hudSecond = -1;
    stride = strideWeight = movePenalty = reloadProgress = kickVelocity = landing = breath = 0;
    presence.reset();
    sheltered = false;
    nextSpaceCheck = nextBreath = exertion = 0;
    renderer.toneMappingExposure = quality.exposure;
    nextLightning=7000+Math.random()*12000;
    nextRipple=0;
    thunderAt=Infinity;
    weather.flash=roomBlend=0;
    reloadSoundsPlayed = 0;
    accumulator = sprint = worstWristError = 0;
    turnLag.set(0, 0);
    burstHeat = 0;
    burstShots = 0;
    flashStarted = -Infinity;
    flash.setStrength(0);
    eyeHeight = standingHeight;
    jumpHeight = verticalSpeed = 0;
    grounded = true;
    activeMode = mode;
    activeDifficulty = difficulty;
    if(mode === 'battle' && !simulatedInput) seedRandom(Math.random()*4294967296);
    mission.reset(mode === 'mission', difficulty);
    obstacles.length = baseObstacleCount;
    shotBoxes.length = baseShotBoxCount;
    if (mission.active) {
      obstacles.push(...mission.covers.map(cover => cover.bounds));
      shotBoxes.push(...mission.covers);
    }
    missionHud.hidden = !mission.active;
    guide.reset();
    const trainingStats = timer.closest('.stats');
    drill.hidden=trainingStats.hidden = mode !== 'training';
    target.visible = mode === 'training';
    confirmedHits = 0;
    nextMissionHud = -1;
    slots = startingWeapon === 'pistol' ? [primary, 'pistol', selectedMelee] : [startingWeapon, 'pistol', selectedMelee];
    slotIndex = Math.max(0, slots.indexOf(startingWeapon));
    weaponId = startingWeapon;
    weapon = guns[weaponId] ?? UNARMED;
    setWeapon(weaponId);
    nextMissionWeapon = '';
    for (const id of slots) {
      if (!id) continue;
      magazines[id] = guns[id].capacity;
      reserves[id] = weapons[id].reserve;
    }
    ammo = weapon.capacity;
    shadowTick = -1;
    camera.position.set(0, standingHeight, 3.3);
    previousPlayer.copy(camera.position);
    player.copy(camera.position);
    tutorialOrigin.copy(camera.position);
    tutorialReloads = 0;
    tutorialStep = 0;
    if (mode === 'training' && !tutorialDone && !debugEnabled) startTutorial();
    else tutorialEl.hidden = true;
    camera.rotation.set(0, 0, 0);
    // One kill-feedback layer for every mode. The battle HUD and the mission
    // both render through it, so the glyphs and flashes cannot drift apart.
    combatFeedback ??= createKillFeedback(document.querySelector('#range .hud'));
    combatFeedback.reset();
    if(mode !== 'training') battleHud ??= createBattleHud(obstacles, playSound, clearControls, combatFeedback, binds, text=>{
      if (!sound || !prefs.radio || !gameplay.masterVolume || !window.speechSynthesis) return;
      if(speechSynthesis.speaking){if(!/安装|拆除|阵亡|最后|掉落/.test(text))return;speechSynthesis.cancel()}
      const voice=speechSynthesis.getVoices().find(v=>v.localService && /^zh/i.test(v.lang));
      if(!voice) return;
      const line=new SpeechSynthesisUtterance(text);
      line.voice=voice;
      line.volume=gameplay.masterVolume*prefs.radio;
      speechSynthesis.speak(line);
    });
    battleHud?.reset(mode === 'battle');
    if(mode === 'battle'){
      const arena=prepareBattle();
      obstacles.push(...arena.covers.map(c=>c.bounds));
      shotBoxes.push(...arena.covers);
    }
    battleSpec.countdown = simulatedInput ? 0 : demolition ? (classic?18:12) : 3.0;
    battle?.resetBattle(mode === 'battle',difficulty,battleSpec,teamSize);
    if(mode==='battle'){
      Object.assign(battle.match,{
        area:demolition?'port':area,challenge,
        ranked:!cheat.enabled&&!simulatedInput&&['tdm','demolition','control','hardpoint'].includes(battleSpec.type),
        weekly:challenge&&!simulatedInput?event.stamp:null,
      });
      if(challenge)battleHud.callout('每周挑战 · '+event.label);
    }
    if (battle?.match) battle.match.smokes = throwables.smokes;
    // Soldier and corpse rigs are deliberately left out of the puddle mirror; a 6v6
    // line-up would otherwise double the draw calls of any frame that refreshes it.
    reflection.setMirrorHidden(mode === 'battle' && battle?.match?.actors
      ? [...battle.match.actors.filter(actor => actor?.model?.root).map(actor => actor.model.root),
        battle.bodies].filter(Boolean)
      : []);
    updateThrowables();
    document.querySelector('#mission-replay').hidden=true;
    if(mode === 'battle') battleHud.update(battle);
    timer.textContent = '60';
    scoreLabel.textContent = '00';
    hit.style.opacity = '0';
    delete hit.dataset.result;
    hurtDir.getAnimations().forEach(animation => animation.cancel());
    hurtDir.style.opacity = '0';
    range.classList.remove('low-hp');
    lowHealth = false;
    shakeTrauma = 0;
    nextHeartbeat = 0;
    meleeLockedUntil = 0;
    updateAmmo();
    updateTarget(0);
    nextRound.textContent = '开始下一局';
  }

  document.querySelector('#mission-replay').onclick=()=>battleHud.startKillcam(mission.history.clip);

  function finish(outcome = 'time') {
    if (state !== 'playing') return;
    if (activeMode === 'battle' && deathTransition) {
      deathTransition.outcome = outcome;
      return;
    }
    field.close(false);
    state = 'finished';
    needsRender = true;
    sound?.stopMusic();
    sound?.stopRain();
    sound?.stopCoast();
    clearControls();
    timer.textContent = '00';
    hit.style.opacity = '0';
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    const ratio = shots ? confirmedHits / shots : 0;
    const accuracy = shots ? (100 * ratio).toFixed(1) + '%' : '—';
    delete settlement.dataset.points;
    settlement.dataset.outcome = outcome;
    const battleResult = activeMode === 'battle' ? battle.match?.result : null;
    const tone = activeMode === 'battle'
      ? battleResult === 'blue' ? 'team-blue' : battleResult === 'draw' ? 'draw' : 'defeat'
      : outcome === 'won' ? 'win' : outcome === 'dead' ? 'defeat' : outcome === 'timeout' ? 'warn' : 'win';
    settlement.dataset.tone = tone;
    settlementGrade.hidden = true;
    const kicker = activeMode === 'battle'
      ? '比赛结束'
      : activeMode === 'training'
        ? '训练结算'
        : outcome === 'won'
          ? '撤离成功'
          : outcome === 'dead'
            ? '行动终止'
            : '行动超时';
    settlementKicker.textContent = kicker;
    settlementMode.textContent = activeMode === 'battle'
      ? (classic?'经典爆破 · 港区':demolition ? '休闲爆破 · 港区' : missionTitle+' · '+areas[area])
      : activeMode === 'mission' ? '码头撤离 · 单人行动' : '60 秒训练';
    settlementClock.textContent = new Date().toLocaleTimeString('zh-CN', {
      hour12: false, hour: '2-digit', minute: '2-digit',
    });
    settlementReason.hidden = outcome !== 'timeout';
    if(activeMode === 'battle') {
      deathTransition = null;
      range.classList.remove('player-falling');
      battleHud.finish(battle);
    }
    else if (mission.active) {
      if (outcome === 'dead') {
        nextMissionWeapon = weaponId;
        battleHud.openLoadout(weaponId, ['carbine', 'm4a1', 'l96', 'shotgun', 'smg', 'gatling', 'dmr', 'doublebarrel', 'lmg', 'rpg'].includes(weaponId));
        document.querySelector('#mission-replay').hidden = !mission.history.clip;
        beginDeath(mission.history.clip, 1);
      }
      const report = mission.record(ratio);
      settlement.dataset.points=JSON.stringify(report.points);
      const stats = mission.snapshot(player);
      settlementGrade.querySelector('b').textContent = report.rank;
      settlementGrade.hidden = !report.rank || report.rank === '—';
      settlementTitle.textContent = outcome === 'won' ? '撤离成功'
        : outcome === 'dead' ? '行动失败 · 阵亡' : '任务失败 · 超时';
      if (outcome === 'timeout') {
        settlementReason.textContent = '8 分钟行动时限已到，未能撤离。'
          + (stats.objective === 3 ? '未完成撤离区守点。' : '未完成目标：' + stats.task + '。');
      }
      [report.score, confirmedHits, shots, accuracy].forEach((value, i) => { finalStats[i].textContent = value; });
      document.querySelector('#best-score').textContent = report.best;
      document.querySelector('#record-change').textContent = '评级 ' + report.rank + ' · 累计 XP ' + report.xp;
      document.querySelector('.settlement-hint').textContent = '击破 ' + stats.kills + ' · 弱点命中 ' + stats.weakHits
        + ' · 支线 +'+stats.bonus+(stats.early?' · 提前撤离':'')+' · 最长连杀 ' + stats.bestStreak + ' · 撤离记录 ' + report.wins;
    } else {
      settlementTitle.textContent = '训练结算';
      const grade=score>=35?'S':score>=25?'A':score>=15?'B':'C';
      settlementGrade.querySelector('b').textContent=grade;settlementGrade.hidden=false;
      saveSession({rule:'livefire',score,grade,chainBest,identified});
      document.querySelector('.settlement-hint').textContent='最长连击 '+chainBest+'　识别成功 '+identified+'　'+(score>=dailyTarget()?'今日挑战完成 · 可在合约领取奖励':'今日目标 '+(dailyTarget()))+'　平均击靶用时 '+(score?Math.round(reactionTotal/score)+' ms':'—');
      [score, score, shots, accuracy].forEach((value, i) => { finalStats[i].textContent = value; });
      try {
        const stored = localStorage.getItem('range60.personalBest');
        if (stored !== null && /^\d+$/.test(stored) && Number.isSafeInteger(Number(stored))) {
          best = Math.max(best ?? 0, Number(stored));
        }
      } catch { /* Keep the in-memory record when storage is blocked. */ }
      const previous = best;
      best = Math.max(score, best ?? 0);
      if (previous !== best) {
        try { localStorage.setItem('range60.personalBest', String(best)); } catch { /* Session record survives. */ }
      }
      document.querySelector('#best-score').textContent = best;
      document.querySelector('#record-change').textContent = previous === null ? '首次完成'
        : score > previous ? `新纪录，提高 ${score-previous} 分`
        : score === previous ? '追平纪录' : `距纪录 ${previous-score} 分`;
    }
    overlay.hidden = true;
    settlementError.hidden = true;
    nextRound.textContent = outcome === 'timeout' ? '重试任务' : '开始下一局';
    settlement.hidden = false;
    if (outcome === 'timeout') nextRound.focus({ preventScroll: true });
  }

  function reload(time) {
    if (cheat.infiniteAmmo || (activeMode === 'training' && drillTime() >= roundLength) || !weaponId || weapon.melee || time < switchStarted + switchDuration || ammo === weapon.capacity || refilledAt
        || time < boltStarted + (weapon.boltCycle ?? 0)
        || (activeMode !== 'training' && !reserves[weaponId])) return;
    reloadMs=reloadTime(weaponId,weapon,ammo);
    refilledAt = time + reloadMs;
    if (activeMode === 'training') tutorialReloads++;
    updateAmmo();
    reloadSoundsPlayed = 0;
    shellsInserted = 0;
  }

  function fire(time) {
    if (throwAction) return false;
    if ((activeMode === 'training' && drillTime() >= roundLength) || time + .01 < nextShot || time + .01 < switchStarted + switchDuration || refilledAt || sprint > .52) return false;
    if(activeMode === 'battle' && (!battle.player.alive || battle.match.result || battle.match.demolition?.winner || battle.match.demolition?.action?.id===0 || battle.match.countdown > 0)) return false;
    if (!weaponId) return false;
    if (weapon.melee) return meleeSwing(time);
    // The M134 cannot fire until its motor has spun the cluster up to speed.
    // Holding the trigger is the correct way to use it; a quick tap latches the
    // motor briefly so the weapon still feels responsive in training.
    if (weapon.spinUp && gatlingSpin < .955) return false;
    if (cheat.infiniteAmmo) {
      // Keep the magazine topped up: no ammo is consumed and no reload starts.
      ammo = weapon.capacity;
    } else {
      if (!ammo) {
        reload(time);
        return false;
      }
      ammo--;
    }
    shotFresh = newBurst(time,lastShotTime);
    lastShotTime = time;
    if (weapon.boltCycle) boltStarted = time;
    if (weapon.pumpCycle) pumpStarted = time;
    shots++;
    updateAmmo();
    nextShot = (nextShot > 0 && time-nextShot < fixedStep*1000 ? nextShot : time) + weapon.interval;
    // Resolve the shot before adding its recoil to the current aim.
    playSound(shotSound(weaponId),weapon.report??1,0,1,true);
    camera.updateMatrixWorld(true);
    // Hit-scan from the eye, not the muzzle. Re-originating at the muzzle made
    // the gun clip its own cover when peeking: the camera saw open air, but the
    // corrected ray started behind the wall and the shot was eaten by geometry.
    // The tracer still leaves the muzzle through impacts.launch().
    ray.setFromCamera(center, camera);
    if (activeMode === 'battle') {
      battle.player.weapon=weaponId;
      battle.beginShot(battle.player,weapon.report??1);
    }
    if (mission.active) mission.history.event('shot',0,null,null,weaponId);
    if(activeMode==='training'&&time<holdFireUntil){
      trainingChain=0;holdFireUntil=0;targetSince=time;cue('error');return true;
    }
    if (weapon.rocket) return fireRocket(time);
    if (activeMode !== 'training') return fireMission(time);
    const wall = staticHit(ray.ray);
    const contact = ray.ray.intersectSphere(targetSphere, targetHitPoint);
    const targetDistance = contact ? ray.ray.origin.distanceTo(contact) : Infinity;
    const targetHit = targetDistance < (wall?.distance ?? shotRange);
    const impact = targetHit ? targetContact : wall;
    if (targetHit) targetContact.normal.subVectors(targetHitPoint, target.position).normalize();
    impacts.launch(blaster, flash.muzzle, ray.ray, targetHit ? targetDistance : wall?.distance ?? 25,
      !weapon.boltCycle && !weapon.pumpCycle);
    if (impact) impacts.emit(impact, targetHit, ray.ray.direction);
    if (targetHit) {
      impactFeedback(impact.point, time);
      fragments.breakTarget(target, impact.point, ray.ray.direction);
      score++;
      confirmedHits++;
      scoreLabel.textContent = String(score).padStart(2, '0');
      hitUntil = time + 170;
      targetIndex = (targetIndex + 1) % positions.length;
      updateTarget(time);
      playSound('ricochet');
      trainingKill(time);
    } else if (impact) {
      impactSound(impact);
    }
    if (!ammo && !cheat.infiniteAmmo) reload(time);
    return true;
  }

  function fireRocket(time) {
    const direction = new THREE.Vector3();
    camera.getWorldDirection(direction);
    const origin = new THREE.Vector3();
    flash.muzzle.updateMatrixWorld(true);
    flash.muzzle.getWorldPosition(origin);
    if (!Number.isFinite(origin.x) || origin.distanceToSquared(camera.position) > 4) {
      origin.copy(camera.position).addScaledVector(direction, .70);
    }
    origin.addScaledVector(direction, .16);
    if (!throwables.throwable('rocket', origin, direction, 0, { speed: weapon.rocketSpeed })) return false;
    if (activeMode === 'battle') battle.player.lastShot = battle.match.time;
    if (!ammo && !cheat.infiniteAmmo) reload(time);
    return true;
  }

  function propImpact(kind,point,direction){
    if(kind==='can'){
      throwables.spawnSmoke(point);
      playSound('smoke-hiss',.65,0,1,false,point);
    }
    const surface=kind==='wood'?'wood':kind==='lamp'?'metal':'soft';
    const impact={object:{userData:{surface}},broken:kind,point,normal:direction.clone().negate(),distance:point.distanceTo(player)};
    impacts.emit(impact,false,direction);
    impactSound(impact);
  }

  function impactSound(impact) {
    const surface = impact.object.userData.surface;
    const pan = (impact.point.x-player.x)*Math.cos(camera.rotation.y)-(impact.point.z-player.z)*Math.sin(camera.rotation.y);
    playSound(surface==='metal' ? 'ricochet' : surface==='wood' ? 'impact-wood' : 'impact-concrete',
      .48/(1+impact.distance*.08),THREE.MathUtils.clamp(pan/Math.max(1,impact.distance),-1,1));
  }

  function currentSpread() {
    if (cheat.perfectAccuracy) return 0;
    const base = weapon.spread * (1 - aim * (1-weapon.adsSpread));
    if (activeMode !== 'battle') return base;
    const stance = !grounded ? 1.9 : wantsToCrouch() ? .8 : 1;
    const first = shotFresh || newBurst(elapsed,lastShotTime) ? .5 : 1;
    return base * (.72 + movePenalty * weapon.movingSpread + burstHeat * .58) * stance * first;
  }

  function fireMission(time) {
    let bestHit = 0;
    cameraRight.setFromMatrixColumn(camera.matrixWorld, 0);
    cameraUp.setFromMatrixColumn(camera.matrixWorld, 1);
    const spread = currentSpread();
    for (let i = 0; i < weapon.pellets; i++) {
      const angle = random() * Math.PI * 2;
      const radius = Math.sqrt(random()) * spread * (i === 0 && weapon.pellets > 1 ? .3 : 1);
      pelletRay.copy(ray.ray);
      pelletRay.direction.addScaledVector(cameraRight, Math.cos(angle) * radius)
        .addScaledVector(cameraUp, Math.sin(angle) * radius).normalize();
      const wall = staticHit(pelletRay);
      const target = activeMode === 'battle' ? battle.shootPellet(battle.player,pelletRay,wall?.distance ?? shotRange) : mission.shoot(pelletRay, wall?.distance ?? 40, weapon);
      if(mission.active) mission.history.event('ray',0,null,[...pelletRay.origin.toArray(),...pelletRay.direction.toArray(),target?.distance ?? wall?.distance ?? shotRange],weaponId);
      if (i === 0) {
        impacts.launch(blaster, flash.muzzle, pelletRay, target?.distance ?? wall?.distance ?? 25, !weapon.boltCycle);
        if (!target && wall) {
          impacts.emit(wall, false, pelletRay.direction);
          impactSound(wall);
        }
      }
      if (!target) continue;
      if (!bestHit || target.killed) impacts.emit(target, true, pelletRay.direction);
      const priority = (target.killed ? 3 : 1) + Number(target.weak);
      if (priority > bestHit) {
        bestHit = priority;
        targetHitPoint.copy(target.point);
      }
    }
    if (bestHit) {
      if(activeMode === 'battle') battle.player.stats.weapons[weaponId].hits++;
      confirmedHits++;
      const killed = bestHit >= 3;
      // Keep a kill confirmation readable through following automatic fire.
      if (killed || time >= hitUntil || !hit.dataset.result?.includes('kill')) {
        hit.dataset.result = ['','hit','weak','kill','weak-kill'][bestHit];
        hitUntil = time + (activeMode==='battle' && killed ? 390 : killed ? 275 : 135);
        if(activeMode==='battle'){
          hit.getAnimations().forEach(animation=>animation.cancel());
          hit.animate([{scale:killed?'1.8':'1.4'},{scale:'1'}],{duration:killed?230:130,easing:'ease-out'});
        }
      }
      impactFeedback(targetHitPoint, time);
      if(activeMode==='battle') {
        if (bestHit === 2 || bestHit === 4) playSound('frontline-head', .75);
        else if (!killed) playSound('battle-hit');
      } else if (!killed) playSound('hit-confirm');
    }
    flushMissionKills();
    if (!ammo && !cheat.infiniteAmmo) reload(time);
    return true;
  }

  const impactScreen = new THREE.Vector3();
  function impactFeedback(worldPoint, time) {
    impactCombo = time - lastImpactTime < 1_050 ? impactCombo + 1 : 0;
    lastImpactTime = time;
    impactScreen.copy(worldPoint).project(camera);
    const x = THREE.MathUtils.clamp((impactScreen.x * .5 + .5) * 100, 4, 96);
    const y = THREE.MathUtils.clamp((-impactScreen.y * .5 + .5) * 100, 4, 96);
    range.style.setProperty('--impact-x', x + '%');
    range.style.setProperty('--impact-y', y + '%');
    range.style.setProperty('--impact-power', String(Math.min(1.48, 1 + impactCombo * .13)));
    impactFx.getAnimations().forEach(animation => animation.cancel());
    impactFx.animate([{ opacity: .55 }, { opacity: 0 }], { duration: 220, easing: 'ease-out' });
  }

  // All modes share one confirmation language. Battle resolves its own kill
  // events; the mission queues kills per shot so a shotgun blast can produce a
  // single 双杀/三杀 banner, and the range treats each broken target as one kill.
  function playKillSting({chain = 1, head = false, grenade = false} = {}) {
    const pitch = 1 + Math.min(.5, (chain - 1) * .09);
    playSound('frontline-kill', .70, 0, pitch);
    const sting = chain >= 4 ? 'kill-quad'
      : chain > 1 ? 'kill-multikill'
      : grenade ? 'kill-grenade'
      : head ? 'kill-head' : 'kill-normal';
    playSound(sting, sting === 'kill-head' ? .5 : .62, 0,
      chain > 1 ? 1 + Math.min(.24, (chain - 2) * .05) : 1);
  }

  function flushMissionKills() {
    if (!mission.active) return;
    const kills = mission.drainKills();
    if (!kills.length) return;
    const last = kills[kills.length - 1];
    const count = kills.length;
    const chain = Math.max(1, last.streak ?? count);
    const head = kills.some(kill => kill.head);
    const grenade = kills.some(kill => kill.grenade);
    const weak = kills.some(kill => kill.weak);
    const single = count === 1;
    combatFeedback.award({
      head, grenade, chain,
      points: count * 100,
      targetName: single ? last.target : count + ' 个目标',
      // A chained mission kill upgrades to the same 双杀/三杀 wording and
      // glyph tier as team arena; the single-kill wording stays mission-specific.
      headline: single && chain <= 1
        ? grenade ? '高爆手雷 · 击破'
          : weak && !head ? '弱点击破'
          : head ? '爆头击杀' : '击倒敌兵'
        : '',
      label: single && chain <= 1
        ? grenade ? '高爆手雷击破'
          : weak && !head ? '弱点击破'
          : head ? '爆头击杀' : '击杀'
        : '',
      detail: single && chain <= 1 && weak && !head && !grenade ? '弱点命中' : '',
    });
    playKillSting({chain, head, grenade});
  }

  function trainingKill(time) {
    reactionTotal+=Math.max(0,time-targetSince);targetSince=time;
    if(tutorialEl.hidden&&score>0&&score%5===0){holdFireUntil=time+1150;targetSince=holdFireUntil}

    trainingChain = time - trainingLastKill < 4000 ? trainingChain + 1 : 1;
    chainBest=Math.max(chainBest,trainingChain);
    trainingLastKill = time;
    hit.dataset.result = 'kill';
    hitUntil = Math.max(hitUntil, time + 275);
    hit.getAnimations().forEach(animation => animation.cancel());
    hit.animate([{scale: 1.7}, {scale: 1}], {duration: 230, easing: 'ease-out'});
    combatFeedback.award({
      chain: trainingChain,
      points: 1,
      headline: trainingChain > 1 ? '连续击碎' : '靶标击碎',
      label: trainingChain > 1 ? '连续击碎' : '靶标击碎',
      detail: trainingChain > 1 ? trainingChain + ' 连击' : '',
    });
    playKillSting({chain: trainingChain});
  }

  function clearControls() {
    bufferedTriggerUntil = 0;
    fireHeld = firePressed = aimHeld = nextJump = nextReload = nextInteract = nextDrop = nextPickup = nextWeaponAction = nextThrowable = nextCycleThrowable = false;
    rightHeld = false;
    sniperScope = 0;
    delete range.dataset.scope;
    nextWeapon = '';
    mouseX = mouseY = 0;
    keys.clear();
    battleHud?.board(false);
  }
  canvas.addEventListener('contextmenu', event => event.preventDefault());
  // The killcam's own skip button is another mouse gesture that should hand
  // the cursor back immediately, without a second click on the game.
  range.addEventListener('click', event => {
    if (event.target.closest('.skip-killcam,.battle-viewer footer button:last-child')) resumePointerLockFromGesture();
  });
  // If pointer lock was dropped during death we keep the match running so the
  // killcam cannot freeze behind the pause menu. One click on the canvas relocks.
  canvas.addEventListener('click', () => {
    if (field.active || state !== 'playing' || document.pointerLockElement === canvas
        || deathTransition || battleHud?.watchingKillcam) return;
    try { void canvas.requestPointerLock()?.catch?.(() => {}); } catch { /* retry next click */ }
  });
  window.addEventListener('mousedown', event => {
    if (field.active || deathTransition || battleHud?.watchingKillcam) return;
    if(state==='playing'&&activeMode==='battle'&&demolition&&!battle.player.alive&&event.target===canvas&&!document.pointerLockElement){
      battle.match.demolition.watch+=event.button===2?-1:1;return;
    }
    if (state !== 'playing' || document.pointerLockElement !== canvas) return;
    if (activeMode==='battle' && demolition && event.button===1 && battle.player.alive) {
      event.preventDefault();
      const m=battle.match;
      if(m.demolition.winner) return;
      ray.setFromCamera(center,camera);
      const hit=new THREE.Vector3();
      let length=ray.ray.direction.y<-.05 ? Math.min(26,-camera.position.y/ray.ray.direction.y):18;
      for(const box of obstacles) if(ray.ray.intersectBox(box,hit)) length=Math.min(length,camera.position.distanceTo(hit));
      ray.ray.at(Math.max(0,length-.7),hit);
      issueOrder(m,0);
      m.demolition.ping={x:hit.x,z:hit.z,until:m.time+8};
      radio(m,'收到，前往标记点');
      return;
    }
    if (activeMode==='battle' && demolition && !battle.player.alive) {
      battle.match.demolition.watch+=event.button===2?-1:1;
      return;
    }
    if (event.button === 2) {
      rightHeld = true;
      if (weaponId === 'l96') cycleSniperScope();
      else aimHeld = true;
    }
    if (event.button === 0) fireHeld = firePressed = true;
  });
  window.addEventListener('mouseup', event => {
    if (event.button === 2) {
      rightHeld = false;
      // Rifles and pistols are hold-to-aim; the AWM optic stays latched.
      if (weaponId !== 'l96') aimHeld = false;
    }
    if (event.button === 0) fireHeld = false;
  });

  const fullscreen = document.querySelector('#fullscreen');
  const fullscreenStatus = document.querySelector('#fullscreen-status');
  const keyboard = navigator.keyboard;
  let keyboardRequest = 0;
  let keyboardLocked = false;
  let wasFullscreen = document.fullscreenElement === range;
  fullscreen.checked = settings.get('fullscreen') !== '0';
  document.querySelector('#fullscreen-option').hidden = !document.fullscreenEnabled;
  fullscreen.addEventListener('change', () => {
    if (!fullscreen.checked && document.fullscreenElement === range) {
      void document.exitFullscreen().catch(() => {});
    }
    fullscreenStatus.hidden = true;
  });

  async function syncKeyboardLock() {
    const attempt = ++keyboardRequest;
    const active = () => document.fullscreenElement === range && document.pointerLockElement === canvas && state === 'playing';
    keyboardLocked = false;
    if (!active()) {
      keyboard?.unlock?.();
      return;
    }
    try {
      if (!keyboard?.lock) throw new Error('Keyboard Lock unavailable');
      await keyboard.lock();
      if (attempt === keyboardRequest && active()) {
        keyboardLocked = true;
        fullscreenStatus.hidden = true;
      } else if (!active()) keyboard.unlock();
    } catch {
      if (attempt === keyboardRequest && active()) {
        fullscreenStatus.textContent = '浏览器未启用快捷键锁定，部分组合键仍由浏览器处理。';
        fullscreenStatus.hidden = false;
      }
    }
  }

  document.addEventListener('fullscreenchange', () => {
    const entered = document.fullscreenElement === range;
    if (wasFullscreen && !entered && document.pointerLockElement === canvas) document.exitPointerLock();
    wasFullscreen = entered;
    void syncKeyboardLock();
  });

  function lockFailed(request) {
    if (!request || lockRequest !== request) return;
    lockRequest = undefined;
    request.button.disabled = false;
    const message = request.state === 'finished' ? settlementError : result;
    message.textContent = '鼠标未锁定。请点击窗口并重试，或在独立浏览器中打开游戏。';
    message.hidden = false;
  }

  async function requestLock(event) {
    const button = event.currentTarget;
    if (rendererContextLost || !event.isTrusted || lockRequest || deathTransition || state === 'playing' ||
        (button === nextRound) !== (state === 'finished')) return;
    const request = { button, state };
    if (window.AudioContext) {
      audio ??= new AudioContext();
      void audio.resume().catch(() => {});
    }
    lockRequest = request;
    button.disabled = true;
    try {
      // Request pointer lock before fullscreen consumes the click's transient activation.
      const pointer = canvas.requestPointerLock();
      if (fullscreen.checked && document.fullscreenEnabled && !document.fullscreenElement) {
        void range.requestFullscreen().catch(() => {
          fullscreenStatus.textContent = '此浏览器窗口暂时无法进入全屏。';
          fullscreenStatus.hidden = false;
        });
      }
      await pointer;
      if (document.pointerLockElement !== canvas) {
        window.setTimeout(() => {
          if (document.pointerLockElement !== canvas) lockFailed(request);
        }, 1200);
      }
    } catch {
      lockFailed(request);
    }
  }
  action.addEventListener('click', requestLock);
  nextRound.addEventListener('click', requestLock);
  document.addEventListener('pointerlockerror', () => lockFailed(lockRequest));
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement === canvas) {
      if (!lockRequest || lockRequest.state !== state || document.hidden) {
        if (state !== 'playing') document.exitPointerLock();
        return;
      }
      const restarting=lockRequest.button===restart;
      lockRequest.button.disabled = false;
      lockRequest = undefined;
      simulatedInput = false;
      if (state !== 'paused'||restarting) {
        const retryWeapon = state === 'finished' && activeMode === 'mission'
          && (battleHud?.respawnWeapon || nextMissionWeapon);
        reset(activeMode, activeDifficulty, retryWeapon || primary);
      }
      if(activeMode !== 'battle') random = Math.random;
      settlement.hidden = true;
      state = 'playing';
      accumulator = 0;
      overlay.hidden = true;
      leaveMission.hidden = true;
      exitConfirmPending = false;
      hideExitConfirm();
      if (audio) {
        if (audio.state === 'suspended') void audio.resume().catch(() => {});
        if (!sound) {
          sound = new RangeAudio(audio);
          sound.setVolume(gameplay.masterVolume);
          console.info('[Range 60] audio', sound.version);
          void sound.warmup(activeMode === 'battle', preloadedReports).catch(() => {});
        }
        sound.weather(weather,sheltered);
        sound.startMusic();
      }
    } else if (state === 'playing' && !simulatedInput) {
      if (loadoutCursorUnlocked) {
        // Deliberate release from beginDeath: keep the match alive so the
        // player can point at the respawn cards.
        loadoutCursorUnlocked = false;
        needsRender = true;
        void syncKeyboardLock();
        return;
      }
      // Pointer lock can drop exactly when the death sequence opens (browser
      // focus change, an early Esc, fullscreen transition). Opening the pause
      // menu on top of the fall/killcam left the match stuck behind an overlay,
      // so treat it as a skip and keep the match alive instead.
      if (deathTransition || battleHud?.watchingKillcam
          || (activeMode === 'battle' && battle && !battle.player.alive)) {
        skipDeathSequence();
        needsRender = true;
        void syncKeyboardLock();
        return;
      }
      clearControls();
      state = 'paused';
      sound?.stopMusic();
      showMenu(activeMode === 'battle' ? '比赛暂停' : mission.active ? '行动暂停' : '训练暂停', '继续');
      overlay.hidden = false;
      leaveMission.hidden = false;
      if (exitConfirmPending) {
        exitConfirmPending = false;
        showExitConfirm();
      }
      needsRender = true;
    }
    void syncKeyboardLock();
  });
  document.addEventListener('mousemove', event => {
    if (battleHud?.watchingKillcam || deathTransition) return;
    if (state !== 'playing' || document.pointerLockElement !== canvas) return;
    mouseX += event.movementX;
    mouseY += event.movementY;
  });
  function applyLook() {
    const opticScale = weaponId === 'l96' || weapon.optic
      ? 1 + (sniperLookScale(weapon.optic?4:sniperScope) - 1) * aim
      : 1;
    const sensitivity = .0021 * gameplay.sensitivity * (1 + (gameplay.adsSensitivity - 1) * aim) * opticScale;
    lookYaw -= mouseX * sensitivity;
    camera.rotation.y = lookYaw + recoilYaw;
    lookPitch = THREE.MathUtils.clamp(lookPitch - mouseY * sensitivity, -1.42, 1.42);
    turnLag.x = THREE.MathUtils.clamp(turnLag.x + mouseX * .00075, -.095, .095);
    turnLag.y = THREE.MathUtils.clamp(turnLag.y + mouseY * .0006, -.07, .07);
    mouseX = mouseY = 0;
    updatePitch();
  }
  function updatePitch() {
    const sway = aim * (1 + .9 * (suppression ?? 0)) * (weaponId === 'l96' && sniperScope === 4 ? 1.3 : 1);
    const swayPitch = Math.sin(breath * 1.7) * .0016 * sway;
    const swayYaw = Math.cos(breath * 1.3) * .0010 * sway;
    camera.rotation.x = THREE.MathUtils.clamp(lookPitch + recoilPitch + swayPitch, -1.42, 1.42);
    camera.rotation.y = lookYaw + recoilYaw + swayYaw;
  }

  let keybindListening = null;
  function rebuildHeldKeys() {
    heldKeys = new Set([
      binds.forward, binds.back, binds.left, binds.right, binds.sprint, binds.walk,
      ...crouchKeys(), 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight',
    ].filter(Boolean));
  }
  rebuildHeldKeys();
  window.addEventListener('keydown', event => {
    if (keybindListening) return;
    if(field.active){
      if(event.target.tagName==='SELECT'&&!['Escape','KeyB','KeyZ'].includes(event.code)&&!/^Digit/.test(event.code))return;
      event.preventDefault();field.key(event);return;
    }
    if(event.code==='Escape'&&battleHud?.playing){event.preventDefault();battleHud.close();resumePointerLockFromGesture();return}
    if (event.code === 'Escape' && !exitConfirm.hidden) {
      event.preventDefault();
      hideExitConfirm();
      return;
    }
    if (!event.ctrlKey && !event.altKey && !event.metaKey && battleHud?.selectLoadoutKey(event.code)) {
      event.preventDefault();
      return;
    }
    if (deathTransition || battleHud?.watchingKillcam) {
      event.preventDefault();
      if ((event.code === 'KeyF' || event.code === 'Space') && !event.repeat
          && !event.ctrlKey && !event.altKey && !event.metaKey) {
        skipDeathSequence();
        // Skipping is a keyboard gesture: use its transient activation to take
        // the cursor straight back, instead of making the player click again.
        resumePointerLockFromGesture();
      }
      return;
    }
    if(state==='playing'&&activeMode==='battle'&&demolition&&!battle.player.alive&&event.code==='Space'){event.preventDefault();keys.add(event.code);return}
    if (state !== 'playing' || document.pointerLockElement !== canvas) return;
    // Consume key defaults even in windowed mode when the browser delivers the event.
    event.preventDefault();
    if (event.code === 'Escape') {
      // Esc asks before leaving the match: closing pointer lock opens the pause
      // surface, then the matching confirmation panel takes focus. The pause
      // menu's exit button opens the same panel.
      exitConfirmPending = true;
      document.exitPointerLock();
      return;
    }
    if (event.code === 'KeyT' && !tutorialEl.hidden) {
      finishTutorial();
      return;
    }
    if (event.altKey || event.metaKey || (event.ctrlKey && !heldKeys.has(event.code) && event.code !== binds.jump)) return;
    if (activeMode==='battle' && demolition) {
      const d=battle.match.demolition;
      if (!battle.player.alive && event.code==='Space') keys.add(event.code);
      if (!battle.player.alive || d.winner) return;
      if (event.code==='KeyB'||event.code==='KeyZ') {
        if(!event.repeat)field.open(event.code==='KeyB');
        return;
      }
      if (event.code===binds.interact) keys.add(event.code);
    }
    if(activeMode==='battle'&&battle.match.chapter&&event.code===binds.interact)keys.add(event.code);
    if (activeMode === 'battle' && event.code === 'KeyV' && !event.repeat && battle?.clip){ releasePointerForLoadout();battleHud.startKillcam(battle.clip);return }
    if (heldKeys.has(event.code)) {
      event.preventDefault();
      keys.add(event.code);
    }
    if (event.code === binds.jump) {
      event.preventDefault();
      if (!event.repeat) nextJump = true;
    }
    if (event.repeat) return;
    if (event.code === 'KeyM' && mission.active) {
      guide.toggleMap();
      nextMissionHud = -1;
    }
    if (event.code === binds.reload) nextReload = true;
    if (event.code === binds.interact) nextInteract = true;
    if (event.code === binds.primary) nextWeapon = slots[0];
    if (event.code === binds.secondary) nextWeapon = slots[1];
    if (event.code === binds.melee) nextWeapon = slots[2];
    if (event.code === binds.drop) nextWeaponAction = true;
    if (event.code === binds.throwable) nextThrowable = true;
    // 4 is always the throwable selector, even for players carrying the old X binding.
    if (event.code === binds.cycleThrowable || event.code === 'Digit4' || event.code === 'KeyX') nextCycleThrowable = true;
    if (activeMode !== 'battle') return;
    if (event.code === 'KeyH') battleHud.toggleHelp();
    if (event.code === 'Tab') {
      playSound('ui-tab', .45);
      battleHud.board(true);
      battleHud.update(battle);
    }
  });
  window.addEventListener('wheel',e=>{
    const board=document.querySelector('.battle-board');
    if(!board||board.hidden||!document.pointerLockElement)return;
    e.preventDefault();board.scrollTop+=e.deltaY;
  },{passive:false});
  window.addEventListener('keyup', event => {keys.delete(event.code);if(event.code==='Tab')battleHud?.board(false);});
  window.addEventListener('blur', () => {
    if(field.active){
      field.close(false);state='paused';sound?.stopMusic();showMenu('比赛暂停','继续');
      overlay.hidden=leaveMission.hidden=false;
    }
    clearControls();
    if (document.pointerLockElement === canvas) document.exitPointerLock();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    clearControls();
    lockFailed(lockRequest);
    if (document.pointerLockElement === canvas) document.exitPointerLock();
  });

  let viewportHeight = range.clientHeight;
  let needsRender = true;
  setVariant(settings.get('rifle'));
  setPistolVariant(pistolModel);
  function resize() {
    needsRender = true;
    const { clientWidth, clientHeight } = range;
    viewportHeight = clientHeight;
    // A windowed start that later goes fullscreen must still obey the tier's pixel
    // budget, so the cap is recomputed for the actual canvas size on every resize.
    scale = quality.dynamicResolution
      ? Math.min(scale, quality.capScale(clientWidth, clientHeight))
      : quality.capScale(clientWidth, clientHeight);
    camera.aspect = clientWidth / clientHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1) * scale);
    renderer.setSize(clientWidth, clientHeight, false);
    pipeline.resize(clientWidth, clientHeight, renderer.getPixelRatio());
    reflection.resize(clientWidth, clientHeight);
  }
  let resolutionChangedAt=-Infinity;
  let slowSamples = 0;
  let fastSamples = 0;
  // Shed optional passes before resolution reaches its floor. Restore in reverse
  // order only after sustained headroom and a long cooldown.
  const effectBudget=createEffectBudget({...pipeline.effects,reflection:reflection.enabled},(name,enabled)=>{
    if(warmupDegraded && enabled)return false;
    if(name==='reflection') {reflection.enabled=enabled;return true;}
    return pipeline.setEffect(name,enabled);
  });
  function adjustResolution(p50, p95,cpuMs,gpuMs) {
    const { clientWidth: width, clientHeight: height } = range;
    const cap = quality.capScale(width, height);
    const floor = quality.floorScale(width, height);
    // React before the game is visibly choppy: below ~54 fps for two or three windows is
    // already a bad budget, and a 30 fps window is treated as an emergency. The floor is
    // about a million pixels, which keeps a 4K panel readable instead of a 0.55 smear.
    const severe = p50 > 32 || p95 > 60;
    slowSamples = severe ? slowSamples + 2 : p95 > 24 ? slowSamples + 1 : 0;
    const sample={p95,cpuMs,gpuMs};
    fastSamples=renderHeadroom(sample) ? fastSamples+1 : 0;
    const effectChange=effectBudget.update(performance.now(),sample);
    if(effectChange) {
      slowSamples=fastSamples=0;needsRender=true;
      console.info('[range60] frame budget: '+effectChange.name+' '+(effectChange.enabled?'restored':'disabled'));
      return;
    }
    if(!quality.dynamicResolution)return;
    const now=performance.now();
    if(now-resolutionChangedAt<4000)return;
    if (![pipeline.effects.bloom,pipeline.effects.ao,pipeline.effects.grade,reflection.enabled].some(Boolean) && slowSamples >= (severe ? 2 : 3) && scale > floor + 1e-6) {
      scale = Math.max(floor, scale - .04);

    } else if (fastSamples >= 5 && scale < cap) {
      scale = Math.min(cap, scale + .03);
    } else return;
    slowSamples = fastSamples = 0;
    resolutionChangedAt=now;
    resizePending=true;
  }
  window.addEventListener('resize', ()=>{resizePending=true;needsRender=true;});
  window.addEventListener('pagehide', event => {
    if (event.persisted) return;
    renderer.setAnimationLoop(null);
    reflection.dispose();
    profiler.dispose();
    throwables.dispose();
    battle?.disposePickups();
    diagnostics.dispose();
    sound?.stopMusic(); sound?.stopRain(); sound?.stopCoast();
    void audio?.close().catch(()=>{});
    pipeline.dispose();
    disposeEnvironment();
    const resources = new Set();
    scene.traverse(node => {
      if (node.shadow) node.shadow.dispose();
      if (node.geometry) resources.add(node.geometry);
      if (node.skeleton) resources.add(node.skeleton);
      for (const material of [].concat(node.material || [])) {
        for (const value of Object.values(material)) if(value?.isTexture) resources.add(value);
        for (const uniform of Object.values(material.uniforms || {})) if(uniform.value?.isTexture) resources.add(uniform.value);
        resources.add(material);
      }
    });
    for (const resource of resources) resource.dispose();
    renderer.dispose();
  });
  resize();
  let hudSecond = -1;
  let nextMissionHud = -1;
  let shownHit = false;
  function simulate(dt) {
    previousPlayer.copy(player);
    const time = elapsed += dt * 1000;
    weather.tick(dt);
    if (time >= nextSpaceCheck) {
      nextSpaceCheck = time + 150;
      sheltered = jumpHeight< -2.8 || weather.inside(player.x,player.y,player.z);
      sound?.weather(weather,sheltered,player);
      const inContainerAlley = player.x > -13 && player.x < 14 && player.z > -22 && player.z < -3;
      sound?.setSpace(sheltered ? (player.x>0?.03:.36) : inContainerAlley ? .18 : .92);
    }
    if (weather.rain.value>.05 && time >= nextRipple) {
      nextRipple = time + 170/weather.rain.value;
      for (let i = 0; i < 3; i++) {
        const x = player.x + (Math.random() - .5) * 14;
        const z = player.z + (Math.random() - .5) * 14;
        if (weather.depth(x,z)<=.04) continue;
        ripplePoint.set(x, .012, z);
        impacts.emit({ object: { userData: { surface: 'ground' } }, point: ripplePoint, normal: rippleNormal }, false, rippleNormal);
        break;
      }
    }
    if (time>=thunderAt){
      thunderAt=Infinity;
      if(weather.name==='storm')playSound('thunder',.57+Math.random()*.19,Math.random()*1.2-.6);
    }
    if (weather.name==='storm' && weather.rain.value>.8 && time >= nextLightning) {
      nextLightning = time + 9000 + Math.random() * 14000;
      const strength = .28 + Math.random() * .4;
      lightningFx.getAnimations().forEach(animation => animation.cancel());
      lightningFx.animate([
        { opacity: strength }, { opacity: strength * .25, offset: .12 },
        { opacity: strength * .8, offset: .2 }, { opacity: 0 },
      ], { duration: 520 + strength * 500, easing: 'ease-out' });
      weather.flash=strength;
      thunderAt=time+650+(1-strength)*2300;
    }
    const active = state === 'playing';
    if (active) {
      camera.position.copy(player);
      if (activeMode === 'training' && drillTime() >= roundLength - .01) {
        finish();
        return;
      }
      if(activeMode==='battle' && (!battle.player.alive || battleHud.watchingKillcam || battle.match.demolition?.winner)){
        if (battle.match.demolition && !battle.match.demolition.winner) throwables.update(dt);
        const outcome=battle.tickBattle(dt,{},!!deathTransition || battleHud.watchingKillcam);
        if(outcome)finish(outcome);
        return;
      }
      if (nextWeapon) requestWeapon(nextWeapon, time);
      updateWeaponSwitch(time);
      nextWeapon = '';
      if (nextWeaponAction) { weaponAction(); nextWeaponAction = false; }
      if (nextCycleThrowable) { cycleThrowable(); nextCycleThrowable = false; }
      if (nextThrowable) { throwGrenade(); nextThrowable = false; }
      if (throwAction) {
        const age = time - throwAction.start;
        if (!throwAction.released && age >= throwReleaseTime * 1000) releaseThrow();
        if (age >= 620) throwAction = null;
      }
      if (nextDrop) { dropCurrentWeapon(); nextDrop = false; }
      if (nextPickup) { pickUpWeapon(); nextPickup = false; }
      if (nextReload) reload(time);
      const boltSoundAt = boltStarted + (weapon.boltCycle ?? 0) * .38;
      if (time >= boltSoundAt && time - dt * 1000 < boltSoundAt) {
        impacts.eject(blaster);
        playerFoley('reload-bolt');
      }
      // The empty hull leaves the port as the slide comes back, and the action
      // closes with the second half of the stroke.
      if (weapon.pumpCycle) {
        const cycle = pumpProgress(weapon, time - pumpStarted);
        if (cycle > 0) {
          if (pumpSoundStage === 0 && cycle >= .30) { pumpSoundStage = 1; impacts.ejectHull(blaster); playerFoley('shotgun-pump', .95); }
          if (pumpSoundStage === 1 && cycle >= .78) { pumpSoundStage = 2; playerFoley('shotgun-in', .75); }
        } else pumpSoundStage = 0;
      }
      if (nextJump && grounded && !wantsToCrouch()) {
        playerFoley('jump', .55);
        verticalSpeed = jumpSpeed;
        grounded = false;
      }
      nextJump = nextReload = false;
      throwables.update(dt);
      if (refilledAt && time >= refilledAt) {
        refilledAt = 0;
        const transfer = activeMode !== 'training' ? Math.min(weapon.capacity - ammo, reserves[weaponId]) : weapon.capacity - ammo;
        if (activeMode !== 'training') reserves[weaponId] -= transfer;
        ammo += transfer;
        updateAmmo();
      }
      if (refilledAt) {
        const progress = 1 - (refilledAt - time) / reloadMs;
        if (weapon.reloadPerShell) {
          // One foley hit per shell thumbed through the loading port, then the
          // action is worked once to chamber the first round.
          const inserted = Math.min(weapon.reloadPerShell,
            Math.floor(THREE.MathUtils.clamp((progress - .10) / .72, 0, 1) * weapon.reloadPerShell + .35));
          if (inserted > shellsInserted) {
            shellsInserted = inserted;
            playerFoley('shotgun-in', .82);
          }
          if (reloadSoundsPlayed < 3 && progress >= .915) {
            reloadSoundsPlayed = 3;
            playerFoley('shotgun-pump', .95);
            impacts.ejectHull(blaster);
          }
          if (reloadSoundsPlayed < 4 && progress >= .975) {
            reloadSoundsPlayed = 4;
            playerFoley('shotgun-in', .7);
          }
        } else {
          if (reloadSoundsPlayed === 0 && progress >= .22) {
            reloadSoundsPlayed = 1;
            playerFoley('reload-out');
          }
          if (reloadSoundsPlayed === 1 && progress >= .77) {
            reloadSoundsPlayed = 2;
            playerFoley('reload-in');
          }
          if (reloadMs===weapon.reload && reloadSoundsPlayed === 2 && progress >= .87) {
            reloadSoundsPlayed = 3;
            playerFoley('reload-bolt');
          }
        }
      }
      if (!grounded) {
        const previousFeet = jumpHeight;
        jumpHeight += (verticalSpeed - gravity * dt / 2) * dt;
        verticalSpeed -= gravity * dt;
        const support = supportAt(player.x,player.z,previousFeet);
        if (jumpHeight <= support) {
          landing = Math.min(1, -verticalSpeed / jumpSpeed);
          playerFoley('land', .3 + landing * .4);
          jumpHeight = support;
          verticalSpeed = 0;
          grounded = true;
        } else if (jumpHeight > previousFeet) {
          for (const box of obstacles) {
            const clearance = box.min.y-eyeHeight-.09;
            if (clearance >= previousFeet && clearance < jumpHeight && overlapsFeet(box,player.x,player.z)) {
              jumpHeight = clearance;
              verticalSpeed = 0;
            }
          }
        }
      }
      const airborne = !grounded;
      const crouching = !airborne && wantsToCrouch();
      const desiredEye = THREE.MathUtils.damp(eyeHeight, crouching ? crouchingHeight : standingHeight, 18, dt);
      if (desiredEye <= eyeHeight || canStandAt(player.x,player.z,jumpHeight,jumpHeight+desiredEye+.09)) eyeHeight = desiredEye;
      camera.position.y = eyeHeight + jumpHeight;
      const slowWalk=keys.has(binds.walk) && !crouching;
      const running = !slowWalk && !crouching && !airborne && !aimHeld && !refilledAt && !fireHeld
        && keys.has(binds.sprint) && (keys.has(binds.forward) || keys.has('ArrowUp'));
      sprint = THREE.MathUtils.damp(sprint, Number(running), 13, dt);
      movement.set(
        Number(keys.has(binds.right) || keys.has('ArrowRight')) - Number(keys.has(binds.left) || keys.has('ArrowLeft')),
        Number(keys.has(binds.back) || keys.has('ArrowDown')) - Number(keys.has(binds.forward) || keys.has('ArrowUp')),
      ).normalize().rotateAround(center, -camera.rotation.y)
        .multiplyScalar((crouching ? 2.5 : slowWalk ? 1.55 : 5 + 2.8 * sprint) * dt * cheat.speedMultiplier);
      if (activeMode === 'battle' && battle?.match?.countdown > 0) movement.set(0, 0);
      const x = camera.position.x + movement.x;
      const z = camera.position.z + movement.y;
      const oldX = camera.position.x, oldZ = camera.position.z;
      if (movement.x) movePlayerAxis(x,camera.position.z);
      if (movement.y) movePlayerAxis(camera.position.x,z);
      if (grounded) {
        const support = supportAt(camera.position.x,camera.position.z,jumpHeight);
        const drop = jumpHeight - support;
        if (drop > .24) grounded = false;
        else if (drop > .0001) {
          jumpHeight = support;
          camera.position.y = eyeHeight + support;
        }
      }
      const distance = Math.hypot(camera.position.x - oldX, camera.position.z - oldZ);
      const walking = !airborne && distance > 0.00001;
      const contact=gait.update(camera.position.x-oldX,camera.position.z-oldZ,camera.rotation.y,dt,grounded,crouching,sprint);
      exertion = THREE.MathUtils.damp(exertion, walking ? sprint : 0, walking && running ? .58 : .35, dt);
      if (sound && exertion > .38 && time >= nextBreath) {
        nextBreath = time + 1650 - exertion*670;
        sound.filteredNoise(.39,.045*exertion,1150,480);
      }
      if(contact){
        const yaw=camera.rotation.y,cos=Math.cos(yaw),sin=Math.sin(yaw);
        const fx=camera.position.x+cos*gait.footX()+sin*gait.footZ();
        const fz=camera.position.z-sin*gait.footX()+cos*gait.footZ();
        const surface=footstepSurface(fx,fz,jumpHeight);
        const depth=weather.depth(fx,fz);
        const damp=presence.wet;
        presence.step(surface,fx,fz,jumpHeight,yaw,time);
        if(surface==='water'){
          ripplePoint.set(fx,.012,fz);
          impacts.emit({object:{userData:{surface:'ground'}},point:ripplePoint,normal:rippleNormal},false,rippleNormal);
        }
        const gain=gameplay.stepVolume*(crouching ? .35 : slowWalk ? .46 : .76+sprint*.23);
        if(gain>0){
          playSound('step-'+surface,gain*(.91+.18*Math.random()+depth*.26),gait.side*.13,.91+.021*gait.speed,true);
          if(damp && surface==='concrete')playSound('sole',gain*damp*.4,gait.side*.12,.97,true);
          playSound('fabric',gain*(.41+.27*sprint),-gait.side*.1,.93+.16*Math.random(),true);
        }
        if(activeMode==='battle' && battle?.player?.alive)battle.noise(player.x,player.z,footstepRadius(surface,crouching,slowWalk,sprint));
      }
      strideWeight=gait.weight;
      movePenalty=movementPenalty(weaponId,movePenalty,distance/dt,dt);
      stride=gait.phase;
      reloadProgress = refilledAt ? 1 - (refilledAt - time) / reloadMs : 0;
      player.copy(camera.position);
      if (mission.active) {
        if (nextInteract) mission.interact(player);
        const outcome = mission.tick(dt, player);
        mission.sampleReplay(player,{yaw:camera.rotation.y,pitch:camera.rotation.x,groundY:jumpHeight,
          weapon:weaponId,reloadProgress,aim,gait:stride,movingWeight:strideWeight});
        if (outcome !== 'playing') {
          finish(outcome);
          return;
        }
      } else if(activeMode === 'battle'){
        autoPickup();
        if(demolition) battle.player.owned=slots[0];
        const dx = player.x-oldX, dz = player.z-oldZ;
        const yaw = camera.rotation.y, cos = Math.cos(yaw), sin = Math.sin(yaw);
        const outcome = battle.tickBattle(dt, {
          interacting:keys.has(binds.interact),
          x:player.x, y:player.y, z:player.z, yaw, pitch:camera.rotation.x, weapon:weaponId,
          gait:stride, movingWeight:strideWeight, groundY:jumpHeight, readyWeight:1-sprint, aim, reloadProgress,
          crouch:(standingHeight-eyeHeight)/(standingHeight-crouchingHeight),
          travelX:(cos*dx-sin*dz)/(distance || 1), travelZ:(-cos*dz-sin*dx)/(distance || 1),
        });
        if(outcome){finish(outcome);return;}
      } else updateTarget(time);
      nextInteract = false;
    }
    const [baseInertia,baseReach]=handling(weaponId);
    const inertia=baseInertia*(weapon.inertia??1),reach=baseReach+(weapon.lengthAdded??0);
    let nearestSurface = reach;
    if (active) {
      camera.getWorldDirection(obstacleRay.direction);
      levelForward.set(obstacleRay.direction.z, 0, -obstacleRay.direction.x).normalize();
      obstacleRay.origin.copy(camera.position).addScaledVector(levelForward, -.14);
      obstacleRay.origin.y -= .16;
      for (const { bounds } of shotBoxes) {
        if (!obstacleRay.intersectBox(bounds, candidate)) continue;
        nearestSurface = Math.min(nearestSurface, obstacleRay.origin.distanceTo(candidate));
      }
    }
    const clearanceGoal = 1 - THREE.MathUtils.smoothstep(nearestSurface, .30, reach);
    weaponClearance = THREE.MathUtils.damp(weaponClearance, clearanceGoal, 22, dt);
    const aimGoal = Number(aimHeld && active && !refilledAt && !weapon.melee && !throwAction && time >= boltStarted + (weapon.boltCycle ?? 0) && weaponClearance < .24 && time >= switchStarted + switchDuration);
    if (activeMode === 'battle' && aimGoal && aim === 0) playerFoley('aim-in', .4);
    aim = THREE.MathUtils.damp(aim, aimGoal, weapon.adsRate, dt);
    if (Math.abs(aim - aimGoal) < 0.001) aim = aimGoal;
    // The AWM uses a real optical ladder: the camera FOV is divided by the
    // selected magnification. scopeZoom is damped so 2x -> 4x glides instead
    // of snapping to the narrower view.
    const scopeTarget = weapon.optic?4:weaponId === 'l96' && sniperScope ? sniperScope : 1;
    scopeZoom = THREE.MathUtils.damp(scopeZoom, scopeTarget, 13, dt);
    if (Math.abs(scopeZoom - scopeTarget) < 0.002) scopeZoom = scopeTarget;
    const effectiveZoom = 1 + (scopeZoom - 1) * aim;
    const fov = weaponId === 'l96' || weapon.optic
      ? sniperFov(baseFov, effectiveZoom)
      : baseFov - (weaponId === 'gatling' ? 16 : weaponId === 'lmg' ? 20 : weaponId === 'rpg' ? 14 : weaponId === 'dmr' ? 30 : 24) * aim;
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    breath += dt * (1.65 + (lowHealth ? 1.3 : 0));
    turnLag.multiplyScalar(Math.exp(-11 * dt/inertia));
    landing *= Math.exp(-12 * dt);
    // Exact damped spring step keeps the impulse consistent at different render rates.
    const recoilDt = dt;
    const phase = 24 * recoilDt, decay = Math.exp(-16 * recoilDt);
    const springY = (kickVelocity + 16 * kick) / 24;
    kickVelocity = decay * (kickVelocity * Math.cos(phase) - (24 * kick + 16 * springY) * Math.sin(phase));
    kick = decay * (kick * Math.cos(phase) + springY * Math.sin(phase));
    impacts.update(dt);
    explosions.update(dt);
    const round=activeMode==='battle' && battle.match.demolition;
    if (round?.planted) {
      if (round.remaining<=10 && !round.winner && !round.pulse) {
        round.pulse=true;
        sound?.setUrgency(true);
      }
      if (round.winner && !round.celebrated) {
        round.celebrated=true;
        sound?.setUrgency(false);
        if (round.reason==='爆破成功') {
          const {x,z}=round.planted;
          explosions.burst(new THREE.Vector3(x,.45,z),1.5);
          shakeTrauma=.95;
          playSound('grenade-blast',.9,0,.77,false,{x,y:.45,z});
        }
      }
    }
    const inBattle = activeMode === 'battle';
    burstHeat = Math.max(0, burstHeat - dt*1.9);
    // Preserve a quick tap just before a weapon is ready, including the end of sprint.
    if(inBattle && firePressed) bufferedTriggerUntil=time+95;
    const gatling = weaponId === 'gatling';
    if(gatling && firePressed) gatlingLatchUntil = Math.max(gatlingLatchUntil, time + 900);
    const gatlingTriggered = gatling && active
      && (fireHeld || time < gatlingLatchUntil)
      && !refilledAt && sprint <= .52 && time >= switchStarted + switchDuration;
    if (gatling) {
      const canSpin = gatlingTriggered && ammo > 0 && weaponClearance < .72;
      const rate = canSpin ? 1000 / Math.max(120, weapon.spinUp ?? 420)
        : -1000 / Math.max(160, weapon.spinDown ?? 680);
      gatlingSpin = THREE.MathUtils.clamp(gatlingSpin + dt * rate, 0, 1);
      if (canSpin && !gatlingMotorWasLive) playSound('gatling-spin-up', .55);
      if (!canSpin && gatlingMotorWasLive) playSound('gatling-spin-down', .38);
      gatlingMotorWasLive = canSpin;
    } else if (gatlingSpin > 0) {
      gatlingSpin = Math.max(0, gatlingSpin - dt * 1000 / 680);
      gatlingMotorWasLive = false;
    }
    const fired = active && (firePressed || (inBattle && time<bufferedTriggerUntil) || (fireHeld && weapon.automatic)) && fire(time);
    firePressed = false;
    recoilPitch *= Math.exp(-8 * recoilDt);
    recoilYaw *= Math.exp(-9 * recoilDt);
    suppression = Math.max(0, suppression - recoilDt * .85);
    shakeTrauma = Math.max(0, shakeTrauma - recoilDt * 3.4);
    if (fired) {
      bufferedTriggerUntil=0;
      if(inBattle){
        burstHeat=Math.min(1.6,burstHeat+(weapon.automatic ? .33 : .75));
      }
      const strength = weapon.recoil * (1 - 0.4 * aim) * (inBattle ? .89 + burstHeat*.23 : 1);
      const pattern = weapon.recoilPattern ?? { up: [1], side: [0] };
      const step = shotFresh ? 0 : Math.min(burstShots, pattern.up.length - 1);
      const tail = shotFresh || burstShots < pattern.up.length ? 1 : 1+.13*Math.sin(burstShots*1.7);
      const recoilScale = cheat.perfectAccuracy ? 0 : 1;
      recoilPitch = Math.min(0.19, recoilPitch + 0.0065 * strength * pattern.up[step] * tail * recoilScale);
      recoilYaw = THREE.MathUtils.clamp(
        recoilYaw + 0.0052 * strength * pattern.side[step] * tail * recoilScale, -0.09, 0.09,
      );
      burstShots = shotFresh ? 1 : burstShots + 1;
      kick = Math.min(strength, kick + 0.31 * strength);
      kickVelocity = Math.min(52 * strength, kickVelocity + 32 * strength);
      shakeTrauma = Math.min(1, shakeTrauma + .11 + weapon.recoil * .04);
    }
    updatePitch();
    if (fired && !weapon.melee) {
      flashStarted = time;
      flash.ignite(aim);
    }
    const flashStrength = Math.max(0, 1 - (time - flashStarted) / flashDuration);
    flash.setStrength(flashStrength);
    flash.updateSmoke(dt);
    fragments.update(dt);
  }

  let adsReliefValue = .235;
  function pose(renderReload = reloadProgress, time = elapsed) {
    const projectionScale = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / Math.tan(THREE.MathUtils.degToRad(baseFov/2));
    const grip = firstPerson(weaponId);
    const sightWeight = Math.min(1, aim / .8);
    const framingSize = THREE.MathUtils.lerp(grip.size, grip.aimedSize, sightWeight);
    weaponView.scale.set(projectionScale * framingSize, projectionScale * framingSize, 1);
    const switchAge = time - switchStarted;
    const lowered = THREE.MathUtils.smoothstep(switchAge, 0, stowDuration)
      - THREE.MathUtils.smoothstep(switchAge, stowDuration + 16, switchDuration);
    const cycle = boltProgress(weapon,time-boltStarted) || pumpProgress(weapon,time-pumpStarted);
    const boltTilt = THREE.MathUtils.smoothstep(cycle,.06,.28) * (1-THREE.MathUtils.smoothstep(cycle,.73,1));
    const tilt = THREE.MathUtils.smoothstep(renderReload, 0, 0.22)
      - THREE.MathUtils.smoothstep(renderReload, 0.73, 1);
    const bodyOffset = Math.min(grip.x, camera.aspect * .25);
    const horizontalBob = Math.sin(stride) * strideWeight;
    const verticalBob = Math.sin(stride * 2) * strideWeight;
    blaster.position.set(bodyOffset + horizontalBob * 0.011 - turnLag.x * 0.19 - tilt * 0.045,
      grip.y + verticalBob * 0.009 + Math.sin(breath) * (0.003 + (lowHealth ? 0.0018 : 0)) + tilt * 0.092 - landing * 0.032 - sprint * .18,
      grip.z + kick * 0.058 - tilt * 0.055);
    blaster.rotation.set(grip.pitch + kick * 0.115 + turnLag.y + tilt * 0.14 - landing * 0.065 - sprint * .12,
      grip.yaw + turnLag.x + tilt * 0.14 + sprint * .27, grip.roll + horizontalBob * 0.017 - tilt * 0.36 + kick * 0.014);
    const hipWeight = 1 - sightWeight;
    blaster.rotation.set(blaster.rotation.x * hipWeight + aim * kick * 0.036,
      blaster.rotation.y * hipWeight, blaster.rotation.z * hipWeight);
    const shotgunFraming = weaponId === 'shotgun' || weaponId === 'doublebarrel';
    const gatlingFraming = weaponId === 'gatling';
    if (gatlingFraming) {
      // A hint of muzzle-heavy sag keeps the optic below the horizon at hip.
      blaster.rotation.x -= (1 - aim) * .022;
      // Slow, heavy breathing and a visible inertial lag on turns sell the
      // weight; the values are small enough to keep the dot steady at aim.
      blaster.position.x += Math.sin(breath * .72) * .0024 * hipWeight;
      blaster.position.y += Math.cos(breath * .91) * .0038 * hipWeight - turnLag.y * .004;
      blaster.rotation.z += Math.sin(breath * .72) * .009 * hipWeight;
      blaster.rotation.y += turnLag.x * .055 * hipWeight;
    } else if (weaponId === 'lmg') {
      blaster.position.y += Math.cos(breath * .84) * .0026 * hipWeight;
      blaster.rotation.z += Math.sin(breath * .66) * .007 * hipWeight;
    } else if (weaponId === 'rpg') {
      blaster.position.x += Math.sin(breath * .70) * .0022 * hipWeight;
      blaster.position.y += Math.cos(breath * .88) * .0030 * hipWeight;
    }
    // Rotate around the optic center so the dot stays on the camera's hit ray.
    aimedPosition.copy(sightCenter).applyQuaternion(blaster.quaternion).negate();
    aimedPosition.z -= (shotgunFraming ? adsReliefValue : grip.relief) - kick * 0.058;
    blaster.position.lerp(aimedPosition, sightWeight);
    // Brace the heavy rotary gun below the sight line, including while firing.
    if (gatlingFraming) {
      blaster.position.y -= .025 + kick * .018;
      blaster.rotation.x -= kick * .055;
    }
    if (boltTilt) {
      blaster.position.x -= .025 * boltTilt;
      blaster.position.z -= .05 * boltTilt;
      blaster.rotation.z += .20 * boltTilt;
    }
    if (weapon.boltCycle) {
      blaster.position.z -= .10 * tilt;
      blaster.position.x -= .027 * tilt;
    }
    blaster.position.x -= lowered * .055;
    blaster.position.y -= lowered * .50;
    blaster.position.z += lowered * .16 + weaponClearance * .33;
    blaster.position.y -= weaponClearance * .23;
    blaster.rotation.x -= weaponClearance * .44;
    blaster.rotation.x -= lowered * .45;
    blaster.rotation.z -= lowered * .29;
    if (throwAction) {
      // Roll the weapon out of the throwing arm's path and let it settle back.
      const w = Math.sin(Math.PI * THREE.MathUtils.clamp((time - throwAction.start) / 620, 0, 1));
      blaster.position.x += .050 * w;
      blaster.position.y -= .045 * w;
      blaster.rotation.y += .30 * w;
      blaster.rotation.z -= .12 * w;
    }
    if (activeMode === 'battle' && battle && time >= flashStarted && time - flashStarted < 450) {
      shotMotion(muzzleMotion, weaponId, (time - flashStarted) / 1000, aim, battle.player.lastShot);
      blaster.position.y += muzzleMotion.y;
      blaster.position.z += muzzleMotion.z;
      blaster.rotation.x += muzzleMotion.pitch;
      blaster.rotation.y += muzzleMotion.yaw;
      blaster.rotation.z += muzzleMotion.roll;
    }
    const scoped = !!(weaponId === 'l96'||weapon.optic) && aim >= .85 && (state === 'playing' || deathTransition);
    range.classList.toggle('scoped', scoped);
    updateScopeHud(scoped);
    const interaction=activeMode==='battle' && battle.match.demolition?.action;
    if (interaction?.id===0) {
      const reach=Math.min(1,interaction.elapsed*4);
      blaster.position.y-=reach*(.14+.016*Math.cos(interaction.elapsed*10));
      blaster.rotation.x-=reach*.44;
    }
    blaster.visible = lowered < .96 && !scoped;
    if (!deathTransition) poseReload(renderReload, aim, kick, time / 1000, cycle, lowered, gatlingSpin, interaction?.id===0?interaction:null);
    if (daylightMode === 'day') {
      for (let i = 0; i < weaponLightRig.length; i++) weaponLightRig[i].intensity = weaponLightBase[i];
    } else {
      let lampGlow = 0;
      for (const lamp of lamps) {
        const d2 = (player.x - lamp.x) ** 2 + (player.z - lamp.z) ** 2;
        lampGlow = Math.max(lampGlow, 1 / (1 + d2 / 26));
      }
      const scale = (daylightMode === 'dusk' ? .58 : .34) + .38 * lampGlow;
      for (let i = 0; i < weaponLightRig.length; i++) weaponLightRig[i].intensity = weaponLightBase[i] * scale;
      weaponKey.color.setRGB(.78 + .22 * lampGlow, .78 + .12 * lampGlow, .9 - .2 * lampGlow);
    }
    const tint=roomBlend;
    for(let i=0;i<weaponLightRig.length;i++)weaponLightRig[i].intensity*=1-.42*tint-.12*weather.cloud.value+.38*weather.flash;
    if(daylightMode==='day')weaponKey.color.setRGB(1-.12*tint,.96-.03*tint,.89+.11*tint);
    worstWristError = Math.max(worstWristError, rig.wristError);
  }

  function updateHud() {
    const health = activeMode === 'battle' ? (battle?.player.alive ? battle.player.hp : 101)
      : mission.active ? mission.snapshot(player).health : 101;
    lowHealth = state === 'playing' && health <= 30 && !cheat.noDeath;
    range.classList.toggle('low-hp', lowHealth);
    range.classList.toggle('aiming', state === 'playing' && aim >= .6);
    if (lowHealth) {
      const interval = THREE.MathUtils.lerp(540, 940, THREE.MathUtils.clamp((health - 6) / 24, 0, 1));
      if (elapsed >= nextHeartbeat) {
        playSound('heartbeat', .5);
        nextHeartbeat = elapsed + interval;
      }
    } else {
      nextHeartbeat = elapsed + 400;
    }
    if(field.active)field.paint();
    if(activeMode === 'battle' && state === 'playing') battleHud.update(battle);
    updateTutorial();
    if(activeMode==='training'){
      if(holdFireUntil&&elapsed>=holdFireUntil){identified++;holdFireUntil=0}
      writeText(drill,!tutorialEl.hidden?'教学期间不计时':holdFireUntil?'识别 · 暂停射击':('连击 '+(elapsed-trainingLastKill<4000?trainingChain:0)+'　反应 '+(score?Math.round(reactionTotal/score)+' ms':'—')+'　每日 '+score+' / '+(dailyTarget())));
      drill.style.color=holdFireUntil?'#ff937a':'';
    }
    const canReload = !weapon.melee && (activeMode === 'training' || reserves[weaponId] > 0);
    const spinningUp = weaponId === 'gatling' && ammo > 0 && (fireHeld || elapsed < gatlingLatchUntil)
      && gatlingSpin < .93 && !refilledAt;
    // Death deliberately releases pointer lock for the mouse loadout. Once
    // the killcam is gone the player must be told how to regain mouse look;
    // the canvas click already asks for pointer lock again.
    const pointerPrompt = !field.active && !simulatedInput && state === 'playing'
      && !document.pointerLockElement && !deathTransition && !battleHud?.watchingKillcam
      && (activeMode !== 'battle' || battle?.player?.alive) ? '点击画面继续' : '';
    const cycling = boltProgress(weapon,elapsed-boltStarted);
    const ammoPrompt = pointerPrompt || (elapsed < meleeLockedUntil ? '无法丢弃' : spinningUp ? '预转'
      : refilledAt ? '换弹' : cycling ? '上膛' : state !== 'playing' || !weaponId || weapon.melee || ammo > Math.ceil(weapon.capacity * .2) ? ''
      : canReload ? keyLabel(binds.reload)+'  换弹' : '备弹耗尽');
    const progress = spinningUp ? gatlingSpin : refilledAt ? reloadProgress : cycling;
    if (!pointerPrompt && (spinningUp || refilledAt || cycling)) {
      reloadHint.style.setProperty('--ready', Math.round(progress * 100) + '%');
    } else if (reloadHint.style.length) reloadHint.style.removeProperty('--ready');
    writeText(reloadHint, ammoPrompt);
    const hideReloadHint = !ammoPrompt;
    if (reloadHint.hidden !== hideReloadHint) reloadHint.hidden = hideReloadHint;
    if (mission.active && (elapsed >= nextMissionHud || state === 'finished')) {
      nextMissionHud = elapsed + 100;
      const data = mission.snapshot(player);
      const left = Math.max(0, Math.ceil(missionSeconds - data.time));
      const clock = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
      writeText(waveLabel, '码头撤离　·　第 ' + data.wave + '/3 波');
      writeText(clockLabel, '行动剩余 ' + clock);
      writeText(missionTask, data.task + ' · ' + data.location + (data.atObjective ? ' · 已抵达' : ' · ' + data.distance + ' 米'));
      writeText(missionHint, data.hint.replaceAll(' E ',' '+keyLabel(binds.interact)+' '));
      writeText(supplyHint,data.supplyHint.replaceAll(' E ',' '+keyLabel(binds.interact)+' '));
      extractMeter.hidden = data.objective !== 3;
      extractMeter.max=data.holdSeconds;
      if (!extractMeter.hidden) extractMeter.value = Math.min(data.holdSeconds,data.extraction);
      guide.update(data,player,camera.rotation.y);
      writeText(missionFeedback, data.message || (data.streak > 1 ? data.streak + ' 连杀' : ''));
      if (healthBar.value !== data.health) healthBar.value = data.health;
      if (armorBar.value !== data.armor) armorBar.value = data.armor;
      writeText(healthValue, String(data.health));
      writeText(armorValue, String(data.armor));

    }
    if (mission.active) guide.track(camera,state === 'playing');
    const second = Math.max(0, Math.ceil((roundLength - drillTime()) / 1000));
    if (second !== hudSecond) {
      hudSecond = second;
      timer.textContent = String(second).padStart(2, '0');
    }
    const visibleHit = elapsed < hitUntil;
    if (visibleHit !== shownHit) {
      shownHit = visibleHit;
      hit.style.opacity = visibleHit ? '1' : '0';
    }
  }

  await progress(82, '正在预热灯光、反射和特效');
  reset();
  pose();
  renderer.shadowMap.needsUpdate = true;
  const warmRay = new THREE.Ray(camera.position, new THREE.Vector3(0, -.18, -1).normalize());
  const warmImpact = staticHit(warmRay);
  if (warmImpact) {
    impacts.emit(warmImpact);
    impacts.launch(blaster, flash.muzzle, warmRay, warmImpact.distance);
  }
  impactRayPoint.set(-.8, ground.position.y, -1.9);
  hitNormal.set(0, 1, 0);
  hitObject.userData.surface = 'ground';
  impacts.emit(boxHit, false, warmRay.direction);
  targetContact.point.copy(target.position);
  targetContact.normal.set(0, 0, 1);
  impacts.emit(targetContact, true);
  impacts.emit({ ...targetContact, object: { userData: { surface: 'soft' } }, killed: true }, true);
  fragments.breakTarget(target, target.position, warmRay.direction);
  dot.visible = true;
  flash.ignite(0);
  flash.setStrength(.1);
  mission.warmup(true);
  explosions.burst(targetHitPoint.set(0, 1.7, -5));
  explosions.update(.12);
  setWeapon('shotgun');
  throwables.warm();
  await progress(90, '正在登记武器、战斗和后处理资源');
  throwables.clear(false);
  mission.warmup(false);
  reset();
  const warmRegistry=createWarmRegistry();
  battle?.prewarmBodies?.(Infinity);
  battle?.prewarmPickups?.();
  if(renderKillerView) {
    if(battle?.match?.actors)renderKillerView.prewarm(battle.match.actors);
    else if(activeMode==='mission')renderKillerView.prewarm(mission.replayRoster);
    renderKillerView.prewarmSamples();
  }
  warmRegistry.register('world/enemy/ally/corpse/pickup/death',scene);
  warmRegistry.register('weapons/muzzle/casing/impact/fragments',transient);
  warmRegistry.register('throwables',throwables.root);
  warmRegistry.register('corpses/death-dust',battle?.bodies);
  for(const actor of battle?.match?.actors ?? [])warmRegistry.register('actor-'+actor.id,actor.model?.root);
  warmRegistry.registerStage('HDR/contact-AO/bloom-mask/bloom-mips',()=>pipeline.render());
  warmRegistry.registerStage('reflection-clipping',()=>{
    if(quality.reflection)reflection.render(camera,performance.now(),true);
  });
  warmRegistry.registerStage('replay-camera/all-rigs',()=>renderKillerView?.drawWarm?.());
  const warmPosition=camera.position.clone(),warmQuaternion=camera.quaternion.clone(),warmFov=camera.fov;
  const currentWeapon=weaponId;
  try {
    await progress(92,'正在绘制港区、武器和战斗特效');
    camera.position.set(0,2.2,8);camera.lookAt(0,1,0);camera.updateMatrixWorld(true);
    await warmRegistry.draw(async()=>{
      await pipeline.prepareHDR();
      await progress(93,'正在完成首帧绘制');
      renderer.shadowMap.needsUpdate=true;
      // Every weapon is a child of the viewmodel. The registry has already
      // enabled all of them, including the normally hidden magazine meshes.
      flash.setStrength(.1);
      warmRegistry.run('HDR/contact-AO/bloom-mask/bloom-mips');
      await progress(94,'正在准备水面反射');
      warmRegistry.run('reflection-clipping');
      await progress(96,'正在检查后处理和抗锯齿');
      pipeline.warmFallback();
    });
  } finally {
    setWeapon(currentWeapon);
    camera.position.copy(warmPosition);camera.quaternion.copy(warmQuaternion);camera.fov=warmFov;
    camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
    throwables.clear();
    reflection.invalidate();
  }

  dot.visible = false;
  flash.clearSmoke();
  flash.setStrength(0);
  impacts.clear();
  explosions.clear();
  fragments.clear();
  // Restore normal visibility/light topology, then draw it too: the all-visible
  // registry is a superset of materials, but can have different light defines.
  pose();
  renderer.shadowMap.needsUpdate=true;
  reflection.render(camera,performance.now(),true);
  pipeline.render();
  if(renderKillerView) {
    await progress(97,'正在准备回放视角');
    await warmRegistry.run('replay-camera/all-rigs');
  }
  await progress(98,'正在检查游戏视角和阴影');
  // Three's shadow pass uses the render state's previous light setup. Warm it
  // after a main-camera draw as well as after a reflection-camera draw.
  renderer.shadowMap.needsUpdate=true;
  pipeline.render();
  const gl=renderer.getContext(),fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
  gl.flush();
  await progress(99,'正在等待显卡完成首帧');
  const fenceResult=await waitForGpuFence(gl,fence,{record:diagnostics.record});
  if(fenceResult.degraded)degrade(fenceResult.reason);
  const warmPrograms=renderer.info.programs.length;
  diagnostics.mark('gameplay');
  const reflectionPose=new THREE.Quaternion();
  let reflectionSceneAt=0,reflectionSceneHash=0;
  let renderedSpread;
  const renderFrame = createFramePacer();
  lastFrame = performance.now();
  animationLoop=now => {
    if(rendererContextLost)return;
    if(resizeInFlight)return;
    if(resizePending){
      resizePending=false;resizeInFlight=true;
      const gl=renderer.getContext(),sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);gl.flush();
      void waitForGpuFence(gl,sync,{record:diagnostics.record}).then(result=>{
        if(rendererContextLost)return;
        if(result.degraded){degrade('resize-fence');recovery.style.display='grid';recoveryText.textContent='图形设备响应超时';retry.hidden=false;renderer.setAnimationLoop(null);return;}
        resize();lastFrame=performance.now();needsRender=true;
      }).finally(()=>{resizeInFlight=false;});
      return;
    }
    // Keep simulation at 60 Hz while allowing an independent display budget.
    // Accumulate skipped time; never advance lastFrame on a skipped render.
    const frameLimit = state === 'ready' ? 30 : gameplay.maxFps;
    if (!renderFrame(now, frameLimit, needsRender)) return;
    const frameMs = Math.max(0, now - lastFrame);
    const dt = Math.min(frameMs / 1000, .10);
    lastFrame = now;
    if ((state === 'paused' || state === 'finished') && !needsRender && !deathTransition && !battleHud?.watchingKillcam) return;
    profiler.begin();
    renderer.info.reset();
    if (state === 'playing' && !simulatedInput) {
      accumulator += dt;
      while (accumulator + 1e-8 >= fixedStep && state === 'playing') {
        simulate(fixedStep);
        if (demolition && activeMode==='battle' && keys.has('Space') && !deathTransition && !battleHud.watchingKillcam) {
          for (let i=0;i<3 && !battle.player.alive && !battle.match.demolition.winner;i++) simulate(fixedStep);
        }
        accumulator -= fixedStep;
      }
      camera.position.lerpVectors(previousPlayer, player, THREE.MathUtils.clamp(accumulator / fixedStep, 0, 1));
    }
    // Look is a display-rate operation, not a simulation step. It used to run inside
    // simulate(), so on a high-refresh display the view only changed on 60 Hz ticks
    // (2-3 identical frames, then a jump) even though position was interpolated. Applying
    // the accumulated mouse delta once per rendered frame makes aiming track the mouse.
    if (state === 'playing' && !simulatedInput && !deathTransition && !battleHud?.watchingKillcam) applyLook();
    if (state === 'ready') {
      breath += Math.min(dt, .05) * 1.65;
      updateTarget(0);
      target.position.y += Math.sin(now / 500) * .2;
    }
    if (deathTransition) {
      const lower = THREE.MathUtils.smoothstep((now-deathTransition.started)/1000, 0, .23);
      aim = deathTransition.aim * (1-lower);
      const fov = THREE.MathUtils.lerp(deathTransition.fov,baseFov,lower);
      if (camera.fov !== fov) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
    }
    const renderReload = state === 'playing' && refilledAt
      ? THREE.MathUtils.clamp(1 - (refilledAt - elapsed - accumulator * 1000) / reloadMs, 0, 1)
      : reloadProgress;
    let shakePitch = 0, shakeYaw = 0;
    if (state === 'playing' && shakeTrauma > .001 && !deathTransition) {
      const amp = shakeTrauma * shakeTrauma * .016;
      shakePitch = (Math.random() * 2 - 1) * amp;
      shakeYaw = (Math.random() * 2 - 1) * amp;
      camera.rotation.x += shakePitch;
      camera.rotation.y += shakeYaw;
    }
    pose(renderReload, elapsed + accumulator * 1000);
    updateDeath(now);
    updateHud();
    const aimed = aim >= .8;
    const reticleHidden = aimed || elapsed < switchStarted + switchDuration;
    if (activeMode === 'battle' && !reticleHidden) {
      const focal = viewportHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
      const spread = Math.min(60, 3 + currentSpread() * focal).toFixed(1) + 'px';
      if (spread !== renderedSpread) {
        crosshair.style.setProperty('--spread', spread);
        renderedSpread = spread;
      }
    }
    dot.visible = aimed && !deathTransition && !viewmodel.suppressSightDot;
    if (crosshair.hidden !== reticleHidden) crosshair.hidden = reticleHidden;
    needsRender = false;
    rainTime.value = weather.time;
    updateHarbor(now / 1000);
    if (!deathTransition && !battleHud?.watchingKillcam) {
      if(now-reflectionSceneAt>250 && activeMode==='battle') {
        let hash=0;
        for(const actor of battle.match.actors)hash=(hash*31+Math.round(actor.x*2)*17+Math.round(actor.z*2)*7+(actor.alive?1:0))|0;
        if(hash!==reflectionSceneHash){reflection.invalidate();reflectionSceneHash=hash;}
        reflectionSceneAt=now;
      }
      // Compare the stable aim pose, excluding muzzle recoil and camera shake.
      reflectionPose.copy(camera.quaternion);
      camera.rotation.set(lookPitch,lookYaw,0);
      reflection.render(camera, now, false, frameMs);
      camera.quaternion.copy(reflectionPose);
    }
    const nextShadowTick = activeMode === 'training' ? Math.floor(elapsed / 150) : 0;
    if (nextShadowTick !== shadowTick) {
      renderer.shadowMap.needsUpdate = true;
      shadowTick = nextShadowTick;
    }
    const localView = !deathTransition && !battleHud?.watchingKillcam && state === 'playing';
    roomBlend=THREE.MathUtils.damp(roomBlend,Number(localView && sheltered),3,dt);
    renderer.toneMappingExposure = THREE.MathUtils.damp(renderer.toneMappingExposure,
      quality.exposure * (localView && sheltered ? 1.23 : 1), sheltered ? 2.2 : 4, dt);
    const offset = presence.render(camera,jumpHeight,eyeHeight,grounded,strideWeight,landing,aim,elapsed,localView,sheltered,gameplay.bob);
    if(localView) camera.position.y += offset;
    const watched=localView && activeMode==='battle' && demolition && spectator(battle.match);
    if (watched) {
      const body=watched.model.root;
      const visible=body.visible, armed=blaster.visible;
      body.visible=blaster.visible=false;
      camera.position.set(watched.x,watched.y,watched.z);
      camera.rotation.set(watched.pitch||0,watched.yaw,0);
      draw(now,frameMs);
      body.visible=visible;
      blaster.visible=armed;
    } else draw(now, frameMs);
    if(localView) camera.position.y -= offset;
    if (shakePitch || shakeYaw) {
      camera.rotation.x -= shakePitch;
      camera.rotation.y -= shakeYaw;
    }
    profiler.end();
    diagnostics.frame(frameMs);
  };
  if(!rendererContextLost)renderer.setAnimationLoop(animationLoop);

  if (debugEnabled) {
    window.rangeDebug = {
      stageEncounter(distance=3) {
        if(!simulatedInput || activeMode !== 'battle') return null;
        const enemy=battle.match.actors.find(a=>a.team==='red');
        const p=battle.player;
        p.protectedUntil=Infinity;
        for(const [dx,dz] of [[0,-distance],[distance,0],[0,distance],[-distance,0]]) {
          const x=player.x+dx,z=player.z+dz;
          if(!canStandAt(x,z)) continue;
          const direction=new THREE.Vector3(dx,0,dz).normalize();
          const obstruction=staticHit(new THREE.Ray(player.clone(),direction));
          if(obstruction && obstruction.distance<distance) continue;
          if(!enemy.alive) {enemy.alive=true;enemy.hp=100;enemy.armor=0;enemy.model.reset();}
          enemy.protectedUntil=0;enemy.x=x;enemy.z=z;enemy.y=standingHeight;
          enemy.model.root.visible=true;enemy.model.root.position.set(x,0,z);
          this.lookAt(x,1.3,z);
          return {id:enemy.id,x,z};
        }
        throw Error('No clear encounter lane');
      },
      startBattle(difficulty=selectedDifficulty,seed=42){this.reset('battle',difficulty,seed);},
      spawnBot(team){return activeMode==='battle' && battle.spawnBot(team);},
      forceKill(id){return activeMode==='battle' && battle.forceKill(id);},
      explode(x,y,z,radius=8.5,damage=210,by=0){return activeMode==='battle' && battle?.explode(x,y,z,radius,damage,by);},
      damageActor(id,by,amount,zone,weapon){return activeMode==='battle' && battle.damageActor(id,by,amount,zone,weapon);},
      getScoreboard(){return battle?.getScoreboard();},
      navigation(){return battle?.navigationDebug();},
      getMatchState(){return battle?.getMatchState();},
      getBattleStats(){return battle?.player.stats;},
      getLoadout(){return {slots:[...slots],slotIndex,weapon:weaponId,ammo,magazines:{...magazines},reserves:{...reserves}};},
      getCheat(){return {...cheat, throwableCounts:{...throwableCounts}};},
      getPickups(){return battle?.pickups().map(({id,weapon,x,z,auto})=>({id,weapon,x,z,auto}));},
      kill(id=0){return this.forceKill(id);},
      getInputState(){return {fullscreen:document.fullscreenElement===range,
        pointerLocked:document.pointerLockElement===canvas,keyboardLocked};},
      setWeather(name){weather.set(name);},
      presence(){return {...presence.stats(),sheltered,weather:weather.name,precipitation:weather.rain.value,water:weather.water.value.x,exposure:renderer.toneMappingExposure,rain:sound?.rainFilter?.frequency.value};},
      getAudioState(){return {context:audio?.state ?? 'inactive',...sound?.diagnostics()};},
      getPerformanceStats(){return {warmPrograms,warmRegistry:warmRegistry.names,programs:renderer.info.programs.length,...stats,quality:quality.name,gpu:quality.gpu,maxFps:gameplay.maxFps,
        scale:renderer.getPixelRatio(),width:canvas.width,height:canvas.height,devicePixelRatio:window.devicePixelRatio,
        msaa:quality.msaa,effects:pipeline.effects,reflection:reflection.status};},
      getReplayState(){return {version:1,hz:30,frames:mission.active ? mission.history.replay.length : battle?.replay.length??0,falling:!!deathTransition,fallEye:deathTransition ? camera.position.y : null,playing:battleHud?.playing??false};},
      surfaceAt(x,z,feet=0){return footstepSurface(x,z,feet);},
      getThrowables(){return {kind:throwableOrder[throwableIndex],index:throwableIndex,counts:{...throwableCounts},throwing:!!throwAction,projectiles:throwables.count,playerProjectiles:throwables.playerCount,smokes:throwables.smokes.length,positions:throwables.projectilePositions};},
      killcamRigs(){return renderKillerView?.rigs ?? -1;},
      playKillcam(){if(mission.active && mission.history.clip) battleHud.startKillcam(mission.history.clip); else if(activeMode==='battle' && battle)battleHud.startKillcam(battle.clip??battle.replay.clip(4.5));},
      reset(selected = selectedMode, difficulty = 'normal', seed = 42) {
        simulatedInput = true;
        seedRandom(seed);
        reset(selected, difficulty);
        state = 'playing';
        overlay.hidden = settlement.hidden = true;
          needsRender = true;
      },
      step(seconds = fixedStep) { this.stepTicks(seconds / fixedStep); },
      stepTicks(ticks = 1) {
        if (!simulatedInput) return;
        const count = THREE.MathUtils.clamp(Math.round(ticks), 0, 36000);
        for (let i = 0; i < count && state === 'playing'; i++) {
          simulate(fixedStep);
          pose();
        }
        needsRender = true;
        updateHud();
      },
      fire() { firePressed = true; },
      fireButton(pressed) {
        if(!simulatedInput && document.pointerLockElement!==canvas)return false;
        fireHeld=!!pressed;
        if(pressed)firePressed=true;
        return true;
      },
      jump() { nextJump = true; },
      reload() { nextReload = true; },
      drop() { nextDrop = true; },
      pickup() { nextPickup = true; },
      useWeapon() { nextWeaponAction = true; },
      spawn(kind, x, y, z) { if(activeMode==='battle') return battle.spawnBot(kind ?? 'red'); return mission.active ? mission.spawn(kind, x, y, z) : null; },
      stats() {
        const rendered = renderer.info.render;
        return { ...stats, threeRevision: THREE.REVISION, calls: rendered.calls, triangles: rendered.triangles,
          area,intact:dock.props?.intact,shaders: renderer.info.programs.length, scale: renderer.getPixelRatio(), state, elapsed, aim, scope: sniperScope, scopeZoom, fov: camera.fov, shots,
          confirmedHits, ammo, weapon: weaponId, mods:weapon.mods??[],reserve: reserves[weaponId], reloadProgress,reloadMs,movePenalty,burstShots, boltProgress: boltProgress(weapon,elapsed-boltStarted),
          position: player.toArray(), grounded, feet: jumpHeight, switching: elapsed < switchStarted + switchDuration,
          clearance: weaponClearance, weaponVisible: blaster.visible, target: target.position.toArray(), recoil: kick,
          contact:{palmGap:rig.palmGap,penetration:rig.penetration,wristAngleJump:rig.wristAngleJump,shoulderCompensation:rig.shoulderCompensation,elbowDirection:rig.elbowDirection},
          wrist: rig.wristError, elbow: rig.elbowError, worstWristError, phase: rig.phase, oldMagazine: rig.oldMagazine, spareMagazine: rig.spareMagazine, spin: gatlingSpin,
          light: daylightMode, reflection: reflection.status, antialias: quality.antialias, msaa: quality.msaa,
          killcamRigs: renderKillerView?.rigs ?? 0,
          soldiers: mission.active ? mission.soldierCount : 0, hostileShots: mission.hostileShots, soldierBursts: impacts.soldierBursts, explosions: explosions.ages(), waterImpacts: impacts.waterEffects(), mission: mission.active ? mission.snapshot(player) : null };
      },
      debugViewmodel() { return { model: blaster, scene, camera, renderer, sight: sightCenter, THREE }; },
      setAdsRelief(v) { adsReliefValue = v; },
      move(code, pressed) { if (pressed) keys.add(code); else keys.delete(code); },
      ads(held) {
        if (weaponId === 'l96') {
          if (held && !sniperScope) { sniperScope = 2; aimHeld = true; }
          else if (!held) { sniperScope = 0; aimHeld = false; }
        } else aimHeld = !!held;
      },
      cycleScope() { return cycleSniperScope(); },
      switchWeapon(id) { nextWeapon = id; },
      setMelee(id) {
        if (!simulatedInput || activeMode === 'training' || !meleeWeapons.includes(id)) return false;
        slots[2] = id;
        switchToSlot(2);
        return true;
      },
      interact() { nextInteract = true; },
      enemies() { return mission.enemies(); },
      hurt(amount = 999) { return mission.active ? mission.debugDeath(amount) : false; },
      damage(amount,id=0,by,zone='body') {
        if(activeMode==='battle') return battle.damageActor(id,by ?? teamSize,amount,zone);
        if (simulatedInput && mission.active && Number.isFinite(amount) && amount > 0) mission.debugDamage(amount,by);
      },
      place(x, z) {
        if (!simulatedInput || !Number.isFinite(x) || !Number.isFinite(z) || !canStandAt(x, z)
            || x < dockBounds.left || x > dockBounds.right || z < dockBounds.back || z > dockBounds.front) return false;
        player.set(x, standingHeight, z);
        eyeHeight = standingHeight;
        jumpHeight = verticalSpeed = 0;
        grounded = true;
        previousPlayer.copy(player);
        camera.position.copy(player);
        return true;
      },
      lookAt(x, y, z) {
        if (!simulatedInput || ![x, y, z].every(Number.isFinite)) return;
        camera.position.copy(player);
        camera.lookAt(x, y, z);
        lookPitch = camera.rotation.x;
        lookYaw = camera.rotation.y;
        recoilPitch = recoilYaw = 0;
      },
      pause() {
        if (!simulatedInput || state !== 'playing') return;
        state = 'paused';
        clearControls();
        needsRender = true;
      },
      resume() {
        if (simulatedInput && state === 'paused') state = 'playing';
      },
    };
  }

  await letBrowserPaint();
  if (!canvas.requestPointerLock || matchMedia('(pointer: coarse)').matches) {
    showMenu(missionTitle, '进入游戏', '请使用带键盘和鼠标的桌面浏览器。');
  } else {
    showMenu(missionTitle, '进入游戏', selectedMode === 'battle' ? describeRule(battle.match) : selectedMode === 'mission'
      ? '从西侧终端取得路线。完成两项任务可提前撤离，完成全部目标可获取额外奖励。M 查看支线。'
      : '场景已就绪。点击进入以锁定鼠标。');
    if (selectedMode === 'battle') {
      const keys = document.createElement('span');
      keys.className = 'deploy-keys';
      const shortcuts = demolition
        ? [['B','采购'],['Z','指挥'],[keyLabel(binds.interact),'按住安装 / 拆除']]
        : [['Tab','计分板'],['F','跳过回放']];
      for (const [key, label] of shortcuts) {
        const cap = document.createElement('kbd');
        cap.textContent = key;
        keys.append(cap,label);
      }
      if (demolition) result.textContent = (classic?'十三局七胜':'七局四胜')+' · 每局 2 分钟';
      result.append(keys);
    }
    action.disabled = false;
    if(new URLSearchParams(location.search).has('archive')&&battleHud)battleHud.showArchive(readLastReplay());
  }
}
