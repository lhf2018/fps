import {voicePriority} from './handling.js';

const pick = values => values[Math.floor(Math.random() * values.length)];
const jitter = amount => (Math.random() * 2 - 1) * amount;

const recordings = {
  'shot-ax': ['ax-report-1.wav','ax-report-2.wav','ax-report-3.wav'],
  'shot-m4a1': ['frontline/g_rifle_pov-1.mp3','frontline/g_rifle_pov-2.mp3'],
  'shot-sniper': ['frontline/g_sniper_pov-1.mp3'],
  'shot-shotgun': ['frontline/g_shotgun_pov-1.mp3','frontline/g_shotgun_pov-2.mp3'],
  // Synthesised service reports. Empty sample lists keep the local-shot route
  // and the fallback synthesis in one place.
  'shot-dmr': [],
  'shot-doublebarrel': [],
  'shot-lmg': [],
  'shot-rpg': [],
};

export async function decodeGunshots(context) {
  const samples = new Map();
  const failures = [];
  let ir = null;
  const irPromise = fetch(new URL('./audio/ir-dock.mp3', document.baseURI))
    .then(response => response.ok ? response.arrayBuffer() : Promise.reject(new Error('IR unavailable')))
    .then(data => context.decodeAudioData(data))
    .catch(() => null);
  await Promise.all(Object.entries(recordings).map(async ([id, files]) => {
    const decoded = await Promise.allSettled(files.map(async file => {
      const response = await fetch(new URL('./audio/' + file, document.baseURI));
      if (!response.ok) throw new Error('Unable to load gunshot: ' + file);
      return await context.decodeAudioData(await response.arrayBuffer());
    }));
    const buffers = [];
    decoded.forEach((result, i) => {
      if (result.status === 'fulfilled') buffers.push(result.value);
      else failures.push(files[i]);
    });
    if (buffers.length) samples.set(id, buffers);
  }));
  ir = await irPromise;
  return {samples, failures, ir};
}

export class RangeAudio {
  constructor(context, destination = context.destination) {
    this.context = context;
    this.version = 'v3-drive-ir';
    this.output = context.createGain();
    this.output.gain.value = 1.12;
    this.noise = this.makeNoise(2);
    this.ir = this.makeImpulse(1.4);
    this.delay = context.createDelay(1);
    this.delay.delayTime.value = .12;
    this.feedback = context.createGain();
    this.delayFilter = context.createBiquadFilter();
    this.delayFilter.type = 'lowpass';
    this.delayFilter.frequency.value = 2350;
    this.feedback.gain.value = .19;
    this.delay.connect(this.delayFilter);
    this.delayFilter.connect(this.feedback);
    this.feedback.connect(this.delay);
    this.delay.connect(this.output);
    this.compressor = context.createDynamicsCompressor();
    this.compressor.threshold.value = -10;
    this.compressor.knee.value = 15;
    this.compressor.ratio.value = 3.1;
    this.compressor.attack.value = .006;
    this.compressor.release.value = .12;
    this.output.connect(this.compressor);
    this.convolver = context.createConvolver();
    this.convolver.buffer = this.ir;
    this.wet = context.createGain();
    this.wet.gain.value = .6;
    this.convolver.connect(this.wet);
    this.wet.connect(this.compressor);
    this.master = context.createGain();
    this.master.gain.value = .96;
    this.volume = context.createGain();
    this.volume.gain.value = 1;
    this.volume.connect(destination);
    this.compressor.connect(this.master);
    this.master.connect(this.volume);
    // Player reports are close-mic and 20 dB quieter than a finished mix.
    // Drive them into a soft clipper, lift the low shelf and make up the level
    // instead of playing the dry take at unity.
    this.playerReports = context.createGain();
    this.playerReports.gain.value = 3;
    this.playerShelf = context.createBiquadFilter();
    this.playerShelf.type = 'lowshelf';
    this.playerShelf.frequency.value = 150;
    this.playerShelf.gain.value = 2.5;
    this.playerDrive = context.createWaveShaper();
    const curve = new Float32Array(2048);
    for (let i = 0; i < curve.length; i++) {
      const x = i / (curve.length - 1) * 2 - 1;
      curve[i] = Math.tanh(x * 1.4);
    }
    this.playerDrive.curve = curve;
    this.playerDrive.oversample = '2x';
    this.playerOut = context.createGain();
    this.playerOut.gain.value = .9;
    this.playerClip = context.createWaveShaper();
    const clipCurve = new Float32Array(1024);
    for (let i = 0; i < clipCurve.length; i++) {
      const x = i / (clipCurve.length - 1) * 2 - 1;
      clipCurve[i] = Math.max(-.95, Math.min(.95, x));
    }
    this.playerClip.curve = clipCurve;
    this.playerReports.connect(this.playerShelf).connect(this.playerDrive).connect(this.playerOut).connect(this.playerClip);
    this.playerClip.connect(this.volume);
    // Tap the space after the drive, like a finished weapon bus: the dry
    // recording is far too quiet for a pre-drive reverb send to be audible.
    this.playerSend = context.createGain();
    this.playerSend.gain.value = 1.1;
    this.playerClip.connect(this.playerSend).connect(this.convolver);
    this.playerEcho = context.createGain();
    this.playerEcho.gain.value = .12;
    this.playerClip.connect(this.playerEcho).connect(this.delay);
    this.echoSend = context.createGain();
    this.echoSend.gain.value = .12;
    this.echoSend.connect(this.delay);
    this.ambience = context.createGain();
    this.ambience.connect(this.output);
    this.lowMusic = null;
    this.highMusic = null;
    this.rainSource = null;
    this.rainGain = null;
    this.rainFilter = null;
    this.musicTimer = 0;
    this.musicStep = 0;
    this.nextWave=this.nextHorn=this.nextDrip=0;
    this.coastPlaying=false;
    this.samples = new Map();
    this.voices = [];
    this.voiceLimit = 24;
    this.decodeError = null;
    this.lastRecording = null;
    this.lastShot = null;
    this.duckUntil = 0;
    this.lastPlayerVoice = null;
  }

  setSpace(openness) {
    const value = Math.min(1, Math.max(0, Number(openness) || 0));
    const now = this.context.currentTime;
    this.wet.gain.setTargetAtTime(.34 + .42 * value, now, .25);
    this.playerSend.gain.setTargetAtTime(.62 + .58 * value, now, .25);
  }

  setVolume(value) {
    const gain = Math.min(1, Math.max(0, Number(value) || 0));
    this.volume.gain.setTargetAtTime(gain, this.context.currentTime, .03);
  }

  makeNoise(seconds) {
    const buffer = this.context.createBuffer(1, Math.ceil(this.context.sampleRate * seconds), this.context.sampleRate);
    const data = buffer.getChannelData(0);
    let brown = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      brown = (brown + .018 * white) / 1.018;
      data[i] = .72 * white + 5.5 * brown;
    }
    return buffer;
  }

  makeImpulse(seconds) {
    const rate = this.context.sampleRate;
    const length = Math.ceil(rate * seconds);
    const buffer = this.context.createBuffer(2, length, rate);
    // Open-air range response: a handful of early slap-backs, then a dark
    // diffuse tail. White-noise reverb reads as a hiss stuck behind the shot.
    const taps = [[.0045,.34],[.0079,.27],[.0136,.23],[.0215,.19],[.033,.145],[.051,.11],[.076,.085],[.112,.06],[.16,.042]];
    let energy = 0;
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel);
      let lowpassed = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const white = Math.random() * 2 - 1;
        // The tail gets darker as it decays, like distance and air absorption.
        lowpassed += (white - lowpassed) * (.46 - .3 * t);
        data[i] = lowpassed * Math.pow(1 - t, 3.4) * .5;
      }
      for (const [delay, level] of taps) {
        const start = Math.round(delay * rate) + channel * Math.round(rate * .0007);
        if (start >= length) continue;
        data[start] += level * (channel ? .82 : 1);
        if (start + 1 < length) data[start + 1] += level * .4;
      }
      const fade = Math.min(length, Math.round(rate * .06));
      for (let i = 0; i < fade; i++) data[length - 1 - i] *= i / fade;
      for (let i = 0; i < length; i++) energy += data[i] * data[i];
    }
    // Normalize by energy, not by peak: a peak-normalized impulse puts the
    // whole tail 25 dB below the dry report, so the space in front of the
    // shot disappears and every gun sounds like a click.
    if (energy > 0) {
      const scale = Math.sqrt(1 / energy);
      for (let channel = 0; channel < 2; channel++) {
        const data = buffer.getChannelData(channel);
        for (let i = 0; i < length; i++) data[i] *= scale;
      }
    }
    return buffer;
  }

  envelope(node, time, peak, attack, release) {
    node.gain.setValueAtTime(.0001, time);
    node.gain.exponentialRampToValueAtTime(Math.max(.0002, peak), time + attack);
    node.gain.exponentialRampToValueAtTime(.0001, time + attack + release);
  }

  shotBodyLite(id, when, pan, destination, gain = 1) {
    const shotgun = id.includes('shotgun') || id === 'shot-doublebarrel';
    const sniper = id === 'shot-sniper' || id === 'shot-dmr' || id === 'shot-rpg';
    const heavy = shotgun || sniper;
    // Fill the 20-120 ms gap the close mic leaves without turning the shot
    // into a synthetic cannon. Runs before the player drive.
    this.filteredNoise(shotgun ? .2 : sniper ? .24 : .15, (heavy ? .24 : .18) * gain,
      280, 80, when + .001, pan * .5, .72, destination);
    this.oscillator(shotgun ? 92 : sniper ? 78 : 108, 38, shotgun ? .22 : .17,
      (heavy ? .16 : .12) * gain, 'sine', when, pan * .6, destination);
  }

  duckAmbience(now) {
    // Retriggering a hard gain step on every automatic round pumps rain and
    // music at the cyclic rate. Hold the dip and let it breathe back slowly.
    if (now < this.duckUntil) return;
    this.duckUntil = now + .14;
    const gain = this.ambience.gain;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(.72, now, .018);
    gain.setTargetAtTime(1, now + .12, .28);
  }

  oscillator(frequency, endFrequency, duration, volume, type = 'sine', when = (this.renderAt ?? this.context.currentTime), pan = 0, destination = this.output) {
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    const stereo = this.context.createStereoPanner();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(18, frequency), when);
    if (endFrequency) osc.frequency.exponentialRampToValueAtTime(Math.max(18, endFrequency), when + duration * .77);
    this.envelope(gain, when, volume, Math.min(.009, duration * .16), duration * .84);
    stereo.pan.setValueAtTime(pan, when);
    osc.connect(gain).connect(stereo).connect(destination);
    osc.start(when);
    osc.stop(when + duration + .025);
    return osc;
  }

  filteredNoise(duration, volume, low, high, when = (this.renderAt ?? this.context.currentTime), pan = 0, q = .65, destination=this.output) {
    const source = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    const stereo = this.context.createStereoPanner();
    source.buffer = this.noise;
    source.playbackRate.value = .84 + Math.random() * .36;
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(low, when);
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, high), when + duration * .7);
    filter.Q.value = q;
    this.envelope(gain, when, volume, .002 + Math.random() * .004, duration * (.75 + Math.random() * .3));
    stereo.pan.setValueAtTime(pan, when);
    source.connect(filter).connect(gain).connect(stereo).connect(destination);
    source.start(when, Math.random() * .8, duration + .03);
    source.stop(when + duration + .04);
  }

  echoNoise(duration, volume, low, high, when, pan = 0) {
    const source = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    const stereo = this.context.createStereoPanner();
    source.buffer = this.noise;
    source.playbackRate.value = .55 + Math.random() * .35;
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(low, when);
    filter.frequency.exponentialRampToValueAtTime(high, when + duration * .7);
    this.envelope(gain, when, volume, .018, duration);
    stereo.pan.setValueAtTime(pan, when);
    source.connect(filter).connect(gain).connect(stereo).connect(this.delay);
    source.start(when, Math.random(), duration + .05);
    source.stop(when + duration + .08);
  }

  rifle(indoor = false, pan = 0) {
    const now = (this.renderAt ?? this.context.currentTime);
    const variant = Math.floor(Math.random() * 3);
    const body = [1, .93, 1.08][variant];
    this.filteredNoise(.042, .72 * body, 5100, 1650, now, pan, .48);
    this.filteredNoise(.038 + Math.random() * .019, .82 * body, 520 + Math.random() * 150, 110 + Math.random() * 55, now, pan, 1.15);
    this.filteredNoise(.21 + Math.random() * .08, .22, 2400 + Math.random() * 1000, 500 + Math.random() * 300, now + .002, pan * .45, .38);
    this.filteredNoise(.14, .85 * body, 230, 145, now, pan, .52);
    const reflections = indoor ? [[.035,.28],[.064,.22],[.108,.16],[.19,.10],[.34,.075]]
      : [[.075,.17],[.16,.14],[.29,.105],[.51,.075],[.82,.052]];
    const scale = [.83,1,1.15][variant];
    for (const [delay, level] of reflections) {
      const time = now + delay * (.9 + Math.random() * .2);
      this.filteredNoise(.035 + delay * .075, level * scale, 1400 - delay * 900, 230 + delay * 100, time, pan * .36, .42);
    }
  }

  gatlingReport() {
    const now = (this.renderAt ?? this.context.currentTime);
    const pan = jitter(.06);
    // A six-barrel gun is still one 7.62 mm report at a time: a hard crack, a
    // very short mechanical cycle, and a low chest thump. The chain drive adds
    // a dry metallic tick between rounds when the rate is high.
    this.filteredNoise(.055, .86, 6100, 1550, now, pan, .44);
    this.filteredNoise(.050 + Math.random() * .012, .94, 680 + Math.random() * 110,
      95 + Math.random() * 40, now, pan, 1.08);
    this.filteredNoise(.185, .30, 2300 + Math.random() * 600, 410, now + .003, pan * .4, .38);
    this.filteredNoise(.12, .92, 250, 120, now, pan, .56);
    this.oscillator(104 + Math.random() * 8, 41, .13, .58, 'sine', now, pan * .5);
    this.filteredNoise(.036, .24, 4200, 1100, now + .020, pan * .25, .7);
    this.filteredNoise(.018, .12, 7400, 3600, now + .031, pan * -.2, .55);
  }

  gatlingMotor(up = true) {
    const now = (this.renderAt ?? this.context.currentTime);
    const duration = up ? .52 : .66;
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    const filter = this.context.createBiquadFilter();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(up ? 44 : 210, now);
    osc.frequency.exponentialRampToValueAtTime(up ? 218 : 38, now + duration * .82);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(up ? 260 : 640, now);
    filter.frequency.exponentialRampToValueAtTime(up ? 900 : 180, now + duration * .7);
    filter.Q.value = 1.6;
    this.envelope(gain, now, up ? .12 : .10, .05, duration);
    osc.connect(filter).connect(gain).connect(this.output);
    osc.start(now);
    osc.stop(now + duration + .04);
    // Gear whine rides a fifth above the motor and fades in with speed.
    this.oscillator(up ? 132 : 610, up ? 620 : 118, duration * .86, up ? .045 : .032,
      'triangle', now + .02, -.04);
    this.filteredNoise(duration, up ? .075 : .055, up ? 420 : 1800, up ? 2600 : 340, now, 0, .78);
  }

  reloadStep(step) {
    const now = (this.renderAt ?? this.context.currentTime);
    const variation = Math.random();
    if (step === 0) {
      this.filteredNoise(.16, .40, 980, 2700, now + .035, -.08, .85);
      this.filteredNoise(.065 + variation * .026, .34, 3100 + variation * 1100, 450, now, -.08);
      this.oscillator(420 + variation * 90, 150 + variation * 35, .048 + variation * .02, .23, 'triangle', now, -.08);
      this.oscillator(138 + variation * 31, 82, .12, .15, 'sine', now + .018, -.08);
    } else if (step === 1) {
      this.filteredNoise(.035, .65, 3800, 1350, now + .012, .04, .65);
      this.filteredNoise(.043 + variation * .02, .29, 2200 + variation * 700, 300, now, .04);
      this.oscillator(244 + variation * 66, 105 + variation * 24, .08, .3, 'triangle', now, .04);
      this.oscillator(93 + variation * 17, 56, .13, .2, 'sine', now + .005, .04);
      this.filteredNoise(.10, .10, 7000, 2800, now + .026, .03, .4);
    } else {
      this.filteredNoise(.042, .62, 5200, 1200, now + .085, .09, .55);
      this.oscillator(395, 115, .065, .38, 'triangle', now + .087, .09);
      this.filteredNoise(.09 + variation * .02, .25, 4100 + variation * 1000, 360, now, .09);
      this.oscillator(720 + variation * 120, 125 + variation * 25, .085, .31, 'triangle', now, .09);
      this.oscillator(176 + variation * 29, 52, .17, .29, 'sine', now + .008, .07);
      this.filteredNoise(.045, .10, 1600, 500, now + .025, .08);
    }
  }

  casing() {
    const now = (this.renderAt ?? this.context.currentTime);
    const pan = jitter(.72);
    const pitch = .9 + Math.random() * .23;
    for (let i = 0; i < 3; i++) {
      const t = now + i * (.062 + Math.random() * .025);
      this.oscillator((2900 - i * 550) * pitch, 1300 - i * 180, .028 + Math.random() * .018, .09 / (i + 1), 'sine', t, pan * (1 - i * .18));
      this.filteredNoise(.018 + i * .006, .055 / (i + 1), 8000 - i * 900, 1900 - i * 250, t, pan);
    }
    this.oscillator(340 * pitch, 110, .10, .085, 'triangle', now + .19, pan);
  }

  footstep(surface = 'concrete') {
    const now = (this.renderAt ?? this.context.currentTime);
    const side = Math.random() < .5 ? -.16 : .16;
    const strength = .82 + Math.random() * .33;
    if (surface === 'water') {
      this.filteredNoise(.19, .31 * strength, 1800 + Math.random() * 1300, 240 + Math.random() * 140, now, side, .42);
      this.oscillator(190 + Math.random() * 60, 74 + Math.random() * 25, .14, .19 * strength, 'sine', now, side);
      this.filteredNoise(.13, .14, 900 + Math.random() * 600, 4800 + Math.random() * 1700, now + .025, side * -1, .5);
      this.filteredNoise(.12, .06, 2400, 750, now + .09, side, .6);
    } else if (surface === 'metal') {
      this.oscillator(118 + Math.random() * 22, 47, .17, .39 * strength, 'sine', now, side);
      this.oscillator(475 + Math.random() * 150, 260 + Math.random() * 100, .28, .23, 'triangle', now + .008, side);
      this.oscillator(1160 + Math.random() * 420, 440, .19, .105, 'sine', now + .014, side);
      this.filteredNoise(.072, .18, 2300, 310, now, side, .54);
    } else if (surface === 'wood') {
      // Hollow slats: a shorter, duller thump with a little board resonance.
      this.oscillator(96 + Math.random() * 18, 62, .11, .30 * strength, 'sine', now, side);
      this.oscillator(232 + Math.random() * 40, 168, .10, .10, 'triangle', now + .004, side);
      this.filteredNoise(.07, .16, 1400 + Math.random() * 300, 260, now, side, .72);
    } else if (surface === 'concrete-wet') {
      // Wet concrete keeps the body of the step but trades the hard click for a hiss.
      this.filteredNoise(.11, .26 * strength, 1700 + Math.random() * 500, 210 + Math.random() * 60, now, side, .58);
      this.oscillator(104 + Math.random() * 22, 48, .13, .30 * strength, 'sine', now, side);
      this.filteredNoise(.10, .10, 3600, 1500, now + .028, side, .48);
    } else {
      this.filteredNoise(.095, .28 * strength, 2100 + Math.random() * 700, 190 + Math.random() * 75, now, side, .6);
      this.oscillator(112 + Math.random() * 25, 48, .13, .34 * strength, 'sine', now, side);
      this.oscillator(520 + Math.random() * 130, 120, .055, .085, 'triangle', now, side);
      this.filteredNoise(.06, .075, 3200, 1000, now + .035, side, .5);
    }
  }

  bulletPass() {
    const now = (this.renderAt ?? this.context.currentTime) + .055;
    const pan = pick([-.46, .46]) + jitter(.12);
    this.filteredNoise(.16, .53, 6500 + Math.random() * 1700, 1250, now, pan, .58);
    this.oscillator(1550 + Math.random() * 320, 420, .115, .17, 'sine', now + .008, pan * .9);
    this.oscillator(75 + Math.random() * 32, 43, .24, .10, 'triangle', now + .085, -pan * .4);
  }

  ricochet() {
    const now = (this.renderAt ?? this.context.currentTime);
    const pan = jitter(.45);
    this.filteredNoise(.036, .21, 4800, 2600, now + .045, pan, .75);
    this.filteredNoise(.065, .13, 1250, 850, now + .047, pan, 1.6);
  }

  heartbeat() {
    const now = (this.renderAt ?? this.context.currentTime);
    const thump = (t, volume, frequency) => {
      this.oscillator(frequency, frequency * .58, .15, volume, 'sine', t);
      this.oscillator(frequency * 1.5, frequency * .9, .07, volume * .34, 'sine', t + .012);
      this.filteredNoise(.05, volume * .16, 240, 60, t, 0, .9);
    };
    thump(now, .55, 72);
    thump(now + .165, .40, 66);
  }

  shelterRain(inside) {
    if (!this.rainSource || this.inside === inside) return;
    this.inside = inside;
    const now = this.context.currentTime;
    this.rainFilter.frequency.setTargetAtTime(inside ? 960 : 7900, now, .19);
    this.rainGain.gain.setTargetAtTime(this.rainLevel * (inside ? .42 : 1), now, .24);
  }

  startRain(level = .14) {
    if (this.rainSource) return;
    this.rainLevel = level;
    this.inside = false;
    const source = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    source.buffer = this.noise;
    source.loop = true;
    source.playbackRate.value = .73;
    filter.type = 'lowpass';
    filter.frequency.value = 7900;
    gain.gain.value = .0001;
    source.connect(filter).connect(gain).connect(this.ambience);
    // A new storm can begin during this voice's fade. Retire its own chain.
    source.onended=()=>{
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
    source.start();
    gain.gain.setTargetAtTime(level, (this.renderAt ?? this.context.currentTime) + .03, .8);
    this.rainSource = source;
    this.rainGain = gain;
    this.rainFilter = filter;

  }

  stopRain() {
    if (!this.rainSource) return;
    const now = (this.renderAt ?? this.context.currentTime);
    this.rainGain.gain.cancelScheduledValues(now);
    this.rainGain.gain.setTargetAtTime(.0001, now, .2);
    this.rainSource.stop(now + 1.1);
    this.rainSource = null;
    this.rainFilter=this.rainGain=null;
  }

  thunder() {
    const now = (this.renderAt ?? this.context.currentTime);
    this.echoNoise(1.7 + Math.random() * 1.7, .40, 260 + Math.random() * 120, 43, now, jitter(.25));
    this.oscillator(48 + Math.random() * 12, 31, 1.3 + Math.random() * .5, .22, 'sine', now + .12);
    for (let i = 0; i < 9; i++) {
      const t = now + .13 + i * (.11 + Math.random() * .16);
      this.filteredNoise(.43 + Math.random() * .5, .15 * (1 - i * .055), 490 + Math.random() * 550, 75 + Math.random() * 75, t, jitter(.45), .22);
    }
  }

  async loadCoast(){
    const clips=await Promise.all([1,2,3,4].map(async n=>{
      const file=await fetch('/audio/wave'+n+'.flac');
      if(!file.ok)throw Error('Wave sample '+n);
      return this.context.decodeAudioData(await file.arrayBuffer());
    }));
    this.samples.set('coast',clips);
  }

  stopCoast(){
    this.coastPlaying=false;
    this.nextWave=this.nextHorn=this.nextDrip=0;
    for(const slot of this.voices)if(slot.coastal && slot.source){
      slot.source.stop();
      slot.source.disconnect();
      slot.source=null;
    }
  }

  weather(state,inside,player){
    const amount=state.rain.value, now=this.context.currentTime;
    if(amount>.003){
      if(!this.rainSource)this.startRain(.046*amount);
      this.rainLevel=.046*amount;
      this.shelterRain(inside);
      this.rainGain.gain.setTargetAtTime(this.rainLevel*(inside?.42:1),now,.22);
    }else this.stopRain();
    if(!player || !this.samples.has('coast'))return;
    const sea=Math.min(1,Math.max(.16,(player.z+42)/55));
    const cutoff=inside?790:16300;
    if(state.coastal!==false && !this.coastPlaying){
      this.coastPlaying=true;
      this.nextHorn=now+14;
    }
    if(inside!==this.room){
      this.room=inside;
      for(const slot of this.voices)if(slot.coastal && slot.source){
        slot.filter.frequency.setTargetAtTime(cutoff,now,.18);
      }
    }
    if(state.coastal!==false && now>=this.nextWave){
      this.nextWave=now+2.75+Math.random()*1.6;
      this.play('coast',(.24+state.wind.value*.17)*sea*(inside?.34:1),jitter(.48),.85+Math.random()*.17,false,now,{cutoff,gain:1,walls:Number(inside)});
    }
    if(state.coastal!==false && now>=this.nextHorn){
      this.nextHorn=now+37+Math.random()*43;
      this.play('harbor',inside?.075:.16,jitter(.62),.93+Math.random()*.13,false,now,{cutoff,gain:1,walls:Number(inside)});
    }
    if(amount>.08 && now>=this.nextDrip){
      this.nextDrip=now+.21+Math.random()*.64;
      let d2=Infinity,pan=0;
      for(const [x,,z] of state.eaves){
        const d=(player.x-x)**2+(player.z-z)**2;
        if(d<d2){d2=d;pan=Math.tanh((x-player.x)*.36);}
      }
      if(inside)this.play('roof',amount*.21,jitter(.55),.75+.5*Math.random());
      if(d2<24)this.play('drip',amount*.34/(1+d2*.23),pan,.8+Math.random()*.4);
    }
  }

  startMusic() {
    if (this.musicTimer) return;
    const now = (this.renderAt ?? this.context.currentTime);
    this.lowMusic = this.context.createGain();
    this.highMusic = this.context.createGain();
    const lowFilter = this.context.createBiquadFilter();
    lowFilter.type = 'lowpass';
    lowFilter.frequency.value = 570;
    const highFilter = this.context.createBiquadFilter();
    highFilter.type = 'lowpass';
    highFilter.frequency.value = 2450;
    this.lowMusic.gain.value = .0001;
    this.highMusic.gain.value = .0001;
    lowFilter.connect(this.lowMusic).connect(this.ambience);
    highFilter.connect(this.highMusic).connect(this.ambience);
    this.lowMusic.gain.setTargetAtTime(.19, now + .2, 2.2);
    this.highMusic.gain.setTargetAtTime(.105, now + .4, 2.8);
    const bpm = 82;
    const stepDuration = 60 / bpm / 2;
    const root = pick([46.25, 51.91, 55]);
    const bass = [0,0,7,0,3,0,10,0,0,5,0,7,3,0,2,0];
    const pulse = [0,0,1,0,0,1,0,0,0,0,1,0,0,1,0,0];
    const droneNotes = [root,root*1.189,root*1.498,root*1.335];
    const schedule = () => {
      if (!this.musicTimer) return;
      const step = this.musicStep % 80;
      const t = (this.renderAt ?? this.context.currentTime) + .06;
      const beat = step % 16;
      if (step % 2 === 0) {
        const note = root * Math.pow(2, bass[beat] / 12);
        this.oscillator(note, note * .996, stepDuration * 1.95, .48, 'triangle', t,0,lowFilter);
        this.oscillator(note * 2.004, note * 1.99, stepDuration * 1.72, .10, 'sine', t,0,lowFilter);
      }
      if (pulse[beat] && Math.random() > .18) {
        this.filteredNoise(.12, .13, 135 + Math.random() * 90, 39, t, 0, .25,lowFilter);
      }
      if (step % 8 === 0) {
        const note = droneNotes[(Math.floor(step / 20) + Math.floor(this.musicStep / 80)) % droneNotes.length];
        this.oscillator(note, note * .995, stepDuration * 15.5, .15, 'sine', t,0,lowFilter);
        this.oscillator(note * 2.003, note * 2, stepDuration * 7.2, .038, 'triangle', t + .018, jitter(.15),highFilter);
      }
      if (step % 4 === 2) {
        const note = root * 4 * pick([1,1.189,1.335,1.498,1.782]);
        this.oscillator(note, note * .997, stepDuration * 2.8, .035 + Math.random() * .03, 'triangle', t + .012, jitter(.4),highFilter);
      }
      this.musicStep++;
      this.musicTimer = setTimeout(schedule, stepDuration * 1000);
    };
    this.musicTimer=setTimeout(schedule,0);
  }

  setUrgency(active) {
    const now=this.context.currentTime;
    this.highMusic?.gain.setTargetAtTime(active?.32:.105,now,.25);
    this.lowMusic?.gain.setTargetAtTime(active?.34:.19,now,.35);
  }

  stopMusic() {
    clearTimeout(this.musicTimer);
    this.musicTimer = 0;
    const now = (this.renderAt ?? this.context.currentTime);
    for (const gain of [this.lowMusic, this.highMusic]) {
      if (!gain) continue;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(.0001, now, .17);
    }
    this.lowMusic = this.highMusic = null;
  }

  async loadGunshots(preloaded) {
    const {samples,failures,ir} = await (preloaded ?? decodeGunshots(this.context));
    for (const [id, buffers] of samples) this.samples.set(id,buffers);
    if (ir && ir.sampleRate === this.context.sampleRate) this.convolver.buffer = ir;
    else if (ir) {
      // A convolver IR is not reliably resampled across contexts; decode the
      // dock response again at the live rate.
      try {
        const response = await fetch(new URL('./audio/ir-dock.mp3', document.baseURI));
        if (response.ok) this.convolver.buffer = await this.context.decodeAudioData(await response.arrayBuffer());
      } catch { /* fall back to the generated room response */ }
    }
    if (failures.length) throw new Error('Gunshot recordings unavailable: ' + failures.join(', '));
  }

  async loadBattleAudio() {
    const clips = {
      'near-carbine': ['g_rifle_near-1'],
      'near-shotgun': ['g_shotgun_near-1'],
      'foley-reload-out': ['f_magout_rifle-1', 'f_magout_rifle-2'],
      'foley-reload-in': ['f_magin_rifle-1', 'f_magin_rifle-2'],
      'foley-reload-bolt': ['f_bolt-1', 'f_bolt-2'],
      'foley-shotgun-in': ['f_shell-1', 'f_shell-2'],
      'foley-shotgun-pump': ['f_pump-1'],
      'foley-weapon-ready': ['f_draw-1'],
      'foley-weapon-stow': ['f_stow-1'],
      'foley-step-concrete': ['s_concrete-1', 's_concrete-2', 's_concrete-3'],
      'foley-step-metal': ['s_metal-1', 's_metal-2'],
      'foley-step-water': ['s_water-1', 's_water-2'],
      'foley-jump': ['s_jump-1'],
      'foley-land': ['s_land-2'],
      'foley-hurt': ['p_hurt-1', 'p_hurt-2'],
      'foley-battle-death': ['p_down'],
      'foley-ui-tab': ['ui_tab-1'],
      'foley-aim-in': ['f_ads-1'],
      'foley-far-carbine': ['g_far_rifle-1'],
      'foley-far-shotgun': ['g_far_shotgun-1'],
      'frontline-head': ['h_head-1'],
      'frontline-kill': ['h_kill-1', 'h_kill-2'],
    };
    await Promise.all(Object.entries(clips).map(async ([id, names]) => {
      const buffers = await Promise.all(names.map(async name => {
        const response = await fetch(new URL('./audio/frontline/' + name + '.mp3', document.baseURI));
        if (!response.ok) throw new Error('Unable to load ' + name);
        return this.context.decodeAudioData(await response.arrayBuffer());
      }));
      this.samples.set(id, buffers);
    }));
  }

  async warmup(battle = false, preloaded) {
    const results = await Promise.allSettled([this.loadGunshots(preloaded), this.cacheEffects(), this.loadCoast(), battle && this.loadBattleAudio()]);
    this.decodeError = results.find(result => result.status === 'rejected')?.reason?.message ?? null;
  }

  async cacheEffects() {
    if (!globalThis.OfflineAudioContext) return;
    const bank = [
      ['land',.35],['jump',.18],['fabric',.15],['sole',.12],['roof',.28],['drip',.2],['harbor',2.5],
      ['impact-wood',.23], ['impact-concrete',.25], ['shot-mechanism',.10], ['shot-thump',.14],
      ['reload-out', .4], ['reload-in', .4],
      ['reload-bolt', .5], ['weapon-stow', .25], ['weapon-ready', .3], ['drone-break', .65], ['enemy-rifle', .45], ['casing', .45], ['step-concrete', .35], ['step-metal', .35], ['step-wood', .35], ['step-concrete-wet', .35],
      ['step-water', .35], ['whiz', .45], ['ricochet', .5], ['grenade-blast', .9], ['smoke-hiss', .7], ['grenade-bounce', .25], ['hit-confirm', .14], ['kill-confirm', .30], ['battle-hit', .16], ['battle-kill', .30],
      ['kill-normal', .35], ['kill-head', .42], ['kill-multikill', .62], ['kill-quad', .8], ['kill-grenade', .9], ['scope-zoom', .24],
    ];
    for(const item of bank.slice())if(item[0].startsWith('step-')||['roof','fabric','drip','land','jump'].includes(item[0]))bank.push(item,item);
    const offsets = [];
    let duration = 0;
    for (const [, length] of bank) {
      offsets.push(duration);
      duration += length;
    }
    const rate = this.context.sampleRate;
    const offline = new OfflineAudioContext(2, Math.ceil(duration * rate), rate);
    const synth = new RangeAudio(offline);
    // Cache dry voices so the live compressor sees the full mix during bursts.
    synth.output.disconnect();
    synth.output.gain.value = 1;
    synth.output.connect(offline.destination);
    // Schedule each effect in its own section of the offline buffer.
    for (let i = 0; i < bank.length; i++) {
      synth.renderAt = offsets[i];
      synth.play(bank[i][0]);
    }
    const rendered = await offline.startRendering();
    for (let i = 0; i < bank.length; i++) {
      const [id, length] = bank[i];
      const frames = Math.floor(length * rate);
      const start = Math.round(offsets[i] * rate);
      const sample = this.context.createBuffer(2, frames, rate);
      for (let channel = 0; channel < 2; channel++) {
        sample.copyToChannel(rendered.getChannelData(channel).subarray(start, start + frames), channel);
      }
      const variations=this.samples.get(id)??[];
      variations.push(sample);
      this.samples.set(id,variations);
    }
  }

  diagnostics() {
    return {rainActive:!!this.rainSource,coastActive:this.coastPlaying,version:this.version,samples:[...this.samples.keys()],activeVoices:this.voices.filter(s=>s.source).length,
      capacity:this.voiceLimit, gain:this.master.gain.value, error:this.decodeError,lastRecording:this.lastRecording,lastShot:this.lastShot,lastSpatial:this.lastSpatial ?? null};
  }

  play(id, gain = 1, pan = 0, pitch = 1, local = false, when = this.context.currentTime, spatial = null) {
    const report = Object.hasOwn(recordings,id);
    if (local && report) this.lastShot = {requested:id, recording:null, route:'fallback'};
    const dry = local && report && this.samples.has(id);
    if (dry) this.duckAmbience(when);
    if (id.startsWith('foley-') && !this.samples.has(id)) {
      id = id.slice(6);
      if (['hurt','ui-tab','aim-in'].includes(id)) return;
      id = ({'shotgun-in':'reload-in','shotgun-pump':'reload-bolt','far-carbine':'enemy-rifle','far-shotgun':'enemy-rifle'})[id] ?? id;
    }
    if (!this.samples.has(id)) id = ({
      'near-carbine':'shot-m4a1', 'near-shotgun':'shot-shotgun',
      'frontline-head':'battle-hit', 'frontline-kill':'battle-kill',
    })[id] ?? id;
    const sample = this.samples.get(id);
    if (sample) {
      const priority = voicePriority(id,dry);
      let slot = this.voices.find(item => !item.source);
      if (!slot && this.voices.length < this.voiceLimit) {
        // Every recorded voice gets its own low-pass so occlusion can darken one
        // gunshot without touching the rest of the mix.
        slot = {volume:this.context.createGain(), pan:this.context.createStereoPanner(),
          filter:this.context.createBiquadFilter()};
        slot.filter.type = 'lowpass';
        slot.filter.frequency.value = 19000;
        slot.filter.Q.value = .55;
        slot.volume.connect(slot.pan);
        slot.pan.connect(slot.filter);
        this.voices.push(slot);
      }
      if (!slot) {
        slot = this.voices.reduce((best,s) => s.priority < best.priority ||
          (s.priority === best.priority && s.start < best.start) ? s : best);
        if (slot.priority > priority) return;
        slot.source.stop();
        slot.source.disconnect();
      }
      const voice = this.context.createBufferSource();
      slot.source = voice;
      slot.coastal=id==='coast'||id==='harbor'||id==='roof'||id==='drip';
      slot.priority = priority;
      slot.start = this.context.currentTime;
      slot.pan.pan.value = Math.max(-1,Math.min(1,pan));
      const gunshot = Object.hasOwn(recordings,id) || /^(near-|foley-far-)/.test(id);
      // A player-held weapon is never occluded: the muffling of your own gunshot is
      // not what sells space, the return from the containers around you is.
      const walls = dry ? null : spatial;
      slot.filter.disconnect();
      slot.filter.frequency.setValueAtTime(walls?.cutoff ?? 19000, when);
      slot.filter.Q.value = .55;
      slot.filter.connect(dry ? this.playerReports : this.output);
      if (gunshot && !dry) {
        if (!slot.send) {
          slot.send = this.context.createGain();
          slot.send.connect(this.convolver);
        }
        slot.send.gain.value = .7 * (walls?.send ?? 1);
        slot.filter.connect(slot.send);
        slot.filter.connect(this.echoSend);
      }
      slot.volume.gain.cancelScheduledValues(this.context.currentTime);
      slot.volume.gain.value = gain * (walls?.gain ?? 1);
      if (walls) this.lastSpatial = { walls: walls.walls, cutoff: Math.round(walls.cutoff), gain: +walls.gain.toFixed(2) };
      voice.buffer = pick(sample);
      voice.playbackRate.value = pitch * (1 + jitter(dry ? .014 : .035));
      voice.connect(slot.volume);
      voice.onended = () => {
        voice.disconnect();
        if (slot.source === voice) slot.source = null;
      };
      voice.start(when);
      if (gunshot && (dry || /^near-/.test(id))) this.shotBodyLite(id, when, pan, dry ? this.playerReports : this.output, gain);
      if (dry) {
        // At the carbine's cyclic rate ten full reports would overlap. Fade the
        // previous one once the new attack is in, like a real automatic burst.
        const previous = this.lastPlayerVoice;
        if (previous && previous.slot !== slot && previous.slot.source===previous.voice) {
          const fadeAt = when + .055;
          previous.slot.volume.gain.setTargetAtTime(.0001, fadeAt, .035);
          try { previous.voice.stop(fadeAt + .16); } catch { /* already ended */ }
        }
        this.lastPlayerVoice = {voice, slot};
      }
      if (gunshot) {
        this.lastRecording = id;
        if (dry) this.lastShot = {requested:id, recording:id, route:'player-direct'};
      }
      return;
    }
    const now = this.renderAt ?? this.context.currentTime;
    switch (id) {
      case 'impact-wood': this.filteredNoise(.11,.48,820,230,now); break;
      case 'impact-concrete': this.filteredNoise(.14,.45,2500,490,now); break;
      case 'shot-mechanism': this.filteredNoise(.045,.32,2400,920,now+.018); break;
      case 'shot-thump': this.oscillator(110,44,.11,.55,'sine',now); break;
      case 'shot-ax':
      case 'shot-m4a1':
      case 'shot-sniper':
      case 'shot-outdoor': this.rifle(false); break;
      case 'shot-shotgun': this.rifle(true); this.filteredNoise(.20, .95, 180, 85, now, 0, .5); break;
      case 'shot-dmr': this.rifle(false); this.filteredNoise(.16, .58, 420, 120, now, 0, .55); break;
      case 'shot-doublebarrel':
        this.rifle(true); this.filteredNoise(.24, 1.05, 170, 78, now, 0, .58); break;
      case 'shot-lmg': this.rifle(false); this.filteredNoise(.14, .42, 620, 190, now, 0, .5); break;
      case 'shot-rpg':
        this.filteredNoise(.32, .85, 900, 180, now, 0, .6);
        this.oscillator(86, 32, .38, .42, 'sine', now, .1);
        break;
      case 'rocket-blast':
        this.filteredNoise(.42, 1.25, 260, 55, now, 0, .7);
        this.oscillator(62, 24, .55, .72, 'sine', now, .12);
        this.filteredNoise(.30, .55, 1500, 300, now + .06, 0, .6);
        break;
      case 'shot-gatling': this.gatlingReport(); break;
      case 'gatling-spin-up': this.gatlingMotor(true); break;
      case 'gatling-spin-down': this.gatlingMotor(false); break;
      case 'shot-indoor': this.rifle(true); break;
      case 'weapon-stow': this.filteredNoise(.08, .17, 1800, 330, now, -.12); break;
      case 'weapon-ready': this.filteredNoise(.06, .23, 2600, 560, now, .12); break;
      case 'melee-swing': this.filteredNoise(.12, .22, 2600, 700, now, 0, .55); break;
      case 'melee-hit': this.filteredNoise(.06, .34, 1700, 380, now, 0, .5); this.oscillator(130, 60, .09, .22, 'sine', now); break;
      case 'battle-death':
        this.oscillator(112,38,.38,.42,'sine',now);
        this.filteredNoise(.26,.30,1050,140,now,0,.58);
        break;
      case 'battle-hit':
        this.filteredNoise(.04,.27,2450,780,now,0,.55);
        this.oscillator(150,82,.064,.18,'sine',now);
        break;
      case 'battle-kill':
        this.filteredNoise(.055,.34,2000,540,now,0,.56);
        this.oscillator(147,57,.14,.30,'sine',now);
        this.filteredNoise(.07,.25,1350,300,now+.065,0,.58);
        break;
      case 'heartbeat': this.heartbeat(); break;
      case 'hit-confirm':
        this.filteredNoise(.038,.24,2280,750,now,0,.5);
        break;
      case 'kill-confirm':
        this.filteredNoise(.058,.28,1860,520,now,0,.54);
        this.filteredNoise(.095,.32,530,230,now+.012,0,.62);
        break;
      case 'kill-normal':
        // A compact "target down" tag: metallic tick plus a short low knock.
        this.filteredNoise(.045,.28,2600,520,now,0,.6);
        this.oscillator(760,380,.17,.19,'triangle',now);
        this.oscillator(1520,900,.09,.08,'sine',now+.012);
        break;
      case 'kill-head':
        // Bright skull-snap: two high chimes over a tight transient.
        this.filteredNoise(.035,.20,5600,1900,now,0,.62);
        this.oscillator(1180,560,.16,.18,'sine',now);
        this.oscillator(1760,880,.15,.12,'sine',now+.028);
        this.oscillator(2340,1170,.11,.07,'triangle',now+.055);
        break;
      case 'kill-multikill':
        // Rising four-note chain motif, pitched up by the caller for longer runs.
        this.filteredNoise(.05,.24,3400,760,now,0,.58);
        this.oscillator(523.25,523.25,.16,.16,'triangle',now);
        this.oscillator(659.25,659.25,.16,.14,'triangle',now+.07);
        this.oscillator(783.99,783.99,.20,.15,'triangle',now+.14);
        this.oscillator(1046.5,1046.5,.28,.13,'sine',now+.21);
        this.oscillator(2093,2093,.18,.055,'sine',now+.24);
        break;
      case 'kill-quad':
        // 四杀：四音上行叠加低频冲击，比三杀更有重量。
        this.filteredNoise(.06,.30,3000,600,now,0,.6);
        this.oscillator(392,392,.18,.16,'triangle',now);
        this.oscillator(523.25,523.25,.18,.16,'triangle',now+.06);
        this.oscillator(659.25,659.25,.22,.15,'triangle',now+.12);
        this.oscillator(783.99,783.99,.36,.14,'sine',now+.18);
        this.oscillator(98,46,.42,.34,'sine',now+.02);
        break;
      case 'kill-grenade':
        // Frag confirmation keeps the low blast weight but adds a clean metal tick.
        this.filteredNoise(.10,.82,3600,260,now,0,.5);
        this.oscillator(112,30,.52,.62,'sine',now);
        this.oscillator(54,24,.90,.42,'triangle',now+.02);
        this.filteredNoise(.42,.26,1400,70,now+.06,0,.7);
        this.filteredNoise(.10,.18,6200,1400,now+.01,0,.45);
        break;
      case 'scope-zoom':
        // AWM 2x -> 4x: a mechanical detent followed by a short glassy slide.
        this.filteredNoise(.05,.19,1500,4200,now,0,.55);
        this.oscillator(360,180,.05,.11,'triangle',now+.025);
        this.filteredNoise(.08,.07,4800,1100,now+.045,0,.5);
        break;
      case 'enemy-rifle':
        this.filteredNoise(.065, .39, 1850, 440, now, 0, .68);
        this.filteredNoise(.20, .10, 760, 185, now + .028, 0, .48);
        break;
      case 'grenade-bounce':
        this.oscillator(430 + Math.random() * 90, 210, .085, .20, 'triangle', now, 0);
        this.oscillator(190 + Math.random() * 40, 85, .12, .14, 'sine', now, 0);
        this.filteredNoise(.07, .16, 3300, 900, now, 0, .5);
        break;
      case 'smoke-hiss':
        this.filteredNoise(.55, .30, 5200, 900, now, 0, .38);
        this.filteredNoise(.42, .16, 2600, 500, now + .12, 0, .5);
        break;
      case 'grenade-blast':
        // Sharp crack, a short body thump and a long low tail: the three layers a
        // close grenade has, without the drone-debris top end.
        this.filteredNoise(.16, .95, 7200, 430, now, 0, .45);
        this.oscillator(138, 36, .52, .92, 'sine', now);
        this.oscillator(66, 25, .92, .68, 'triangle', now + .022);
        this.filteredNoise(.58, .34, 1500, 90, now + .045, 0, .7);
        this.filteredNoise(.23, .22, 3200, 520, now + .02, 0, .5);
        break;
      case 'drone-break':
        this.filteredNoise(.31, .53, 970, 113, now, 0, .6);
        this.filteredNoise(.09, .31, 5200, 930, now, 0, .42);
        this.oscillator(83, 31, .29, .48, 'sine', now);
        break;
      case 'reload-out': this.reloadStep(0); break;
      case 'reload-in': this.reloadStep(1); break;
      case 'reload-bolt': this.reloadStep(2); break;
      case 'casing': this.casing(); break;
      case 'harbor':
        this.oscillator(118,115,2.25,.23,'sine');
        this.oscillator(174,171,1.84,.11,'sine');
        this.filteredNoise(2.1,.043,440,155);
        break;
      case 'jump':
        this.filteredNoise(.09,.14*gain,1250,180,now);
        this.filteredNoise(.08,.06*gain,3200,740,now+.036);
        break;
      case 'land':
        this.oscillator(98+jitter(9),45,.12,.26*gain,'sine',now);
        this.filteredNoise(.15,.31*gain,640+Math.random()*140,78,now);
        this.filteredNoise(.17,.12*gain,2200,350,now+.047);
        break;
      case 'fabric': this.filteredNoise(.12,.075,3100+Math.random()*950,540);break;
      case 'sole': this.filteredNoise(.09,.14,4100,1800);break;
      case 'drip': this.oscillator(640+Math.random()*120,1580,.087,.045,'sine');break;
      case 'roof':
        this.oscillator(315+Math.random()*145,143,.15,.043,'triangle');
        this.filteredNoise(.18,.067,1870,390);
        break;
      case 'step-concrete': this.footstep('concrete'); break;
      case 'step-concrete-wet': this.footstep('concrete-wet'); break;
      case 'step-metal': this.footstep('metal'); break;
      case 'step-wood': this.footstep('wood'); break;
      case 'step-water': this.footstep('water'); break;
      case 'whiz': this.bulletPass(); break;
      case 'ricochet': this.ricochet(); break;
      case 'thunder': this.thunder(); break;
      case 'rain': this.startRain(.22); break;
      case 'music': this.startMusic(); break;
      default: throw new Error('Unknown synthesized sound: ' + id);
    }
  }
}
