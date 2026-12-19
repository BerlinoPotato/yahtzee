import {playResult} from './round-audio.js';
const KEY = 'yahtzee.live.audio';
const defaults = { enabled: true, volume: 0.65, ticks: 'final' };

function normalize(settings) {
  return {
    enabled: typeof settings.enabled === 'boolean' ? settings.enabled : defaults.enabled,
    volume: Number.isFinite(settings.volume) ? Math.max(0, Math.min(1, settings.volume)) : defaults.volume,
    ticks: ['off', 'final', 'throughout'].includes(settings.ticks) ? settings.ticks : defaults.ticks,
  };
}

export function createTimerAudio() {
  let previous = Infinity;
  let warned = false;
  let turn;
  return (turnId, seconds, mode, visible = true) => {
    if (turn !== turnId) { turn = turnId; previous = Infinity; warned = false; }
    if (!Number.isInteger(seconds) || seconds < 0 || seconds >= previous) return [];
    previous = seconds;
    if (!visible || seconds === 0 || mode === 'off') return [];
    const result = [];
    if (seconds <= 10 && !warned) { result.push('warning'); warned = true; }
    if (mode === 'throughout' || (mode === 'final' && seconds <= 10)) result.push('tick');
    return result;
  };
}

const chimes = {
  warning: [440, 370],
  'your-turn': [392, 523, 659],
  turn: [330, 392],
  score: [523, 659, 784],
  'upper-bonus': [659, 784, 988, 1175],
  'yahtzee-scored': [523, 659, 784, 1047, 1319],
  yahtzee: [392, 494, 587, 784, 988],
  accepted: [659, 988],
  winner: [392, 523, 659, 784, 659, 1047],
};

export function createDiceAudio({
  storage,
  audioFactory = () => {
    const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext;
    return AudioContext ? new AudioContext() : null;
  },
  hidden = () => Boolean(globalThis.document?.hidden),
} = {}) {
  let preferences = defaults;
  try { preferences = normalize(JSON.parse(storage?.getItem(KEY)) || defaults); } catch { /* Optional storage. */ }
  let ctx;
  let bus;
  let noise;
  let bounce;
  let promptHost, prompt, promptTimer;
  function updatePrompt() {
    clearTimeout(promptTimer);
    if (!promptHost || !preferences.enabled || !preferences.volume || hidden() || ctx?.state === 'running') {
      prompt?.remove();
      return;
    }
    promptTimer = setTimeout(() => {
      if (!promptHost?.isConnected || canPlay() || hidden()) return;
      if (!prompt) {
        prompt = document.createElement('button');
        prompt.type = 'button';
        prompt.dataset.enableAudio = '';
        prompt.textContent = '♫ Enable sound';
        prompt.onclick = () => recover();
      }
      if (prompt.parentNode !== promptHost) promptHost.append(prompt);
    }, 250);
  }
  function prepare(host) {
    promptHost = host;
    if (host) recover();
    updatePrompt();
  }

  let bounceLoading;
  let shoutLoading;
  let playbackGeneration = 0;
  let scheduledBounce;

  async function loadClip(path, owner) {
    try {
      const response = await fetch(new URL(path, import.meta.url));
      if (response.ok) return await owner.decodeAudioData(await response.arrayBuffer());
    } catch { /* Sound is optional. */ }
  }

  async function playRecording(cue) {
    if (ctx?.state === 'closed') recover();
    const generation = playbackGeneration;
    if (!preferences.enabled || !preferences.volume || hidden() || !ctx) return;
    // A blocked resume may resolve on a gesture minutes later. Never queue that roll.
    if (!canPlay()) { recover(); return; }
    const recording = cue === 'roll' ? bounceLoading :
      shoutLoading ??= loadClip('./yahtzee-shout.wav', ctx);
    const clip = await recording;
    if (!clip || generation !== playbackGeneration || !canPlay()) return;
    const source = ctx.createBufferSource();
    source.buffer = clip;
    source.connect(bus);
    track(source);
    source.start();
  }

  let rollDeadline = -Infinity;
  const transients = new Set();

  function set(settings) {
    preferences = normalize({ ...preferences, ...settings });
    if (promptHost) updatePrompt();
    if (bus) bus.gain.value = preferences.enabled ? preferences.volume : 0;
    if (!preferences.enabled || preferences.volume === 0) stopTransients();
    try { storage?.setItem(KEY, JSON.stringify(preferences)); } catch { /* Optional storage. */ }
  }

  function recover() {
    if ((ctx || promptHost) && preferences.enabled && preferences.volume && !hidden()) {
      if (promptHost) updatePrompt();
      return unlock();
    }
  }

  async function unlock() {
    try {
      if (ctx?.state === 'closed') {
        stopRoll();
        stopTransients();
        ctx = bus = noise = bounce = bounceLoading = shoutLoading = null;
      }
      if (!ctx) {
        ctx = audioFactory();
        if (!ctx) return false;
        ctx.onstatechange = updatePrompt;
        bus = ctx.createGain();
        bus.gain.value = preferences.enabled ? preferences.volume : 0;
        bus.connect(ctx.destination);
        noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const samples = noise.getChannelData(0);
        for (let index = 0; index < samples.length; index++) samples[index] = Math.random() * 2 - 1;
        const owner = ctx;
        if (owner.decodeAudioData) {
          bounceLoading = loadClip('./dice-bounce.mp3', owner);
          bounceLoading.then(buffer => {
            if (ctx !== owner || !buffer) return;
            bounce = buffer;
            scheduleBounce();
          });
        }
      }
      if (ctx.state !== 'running') await ctx.resume();
      return ctx.state === 'running';
    } catch { return false; }
  }

  function burst(at, frequency, peak, duration) {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = frequency;
    filter.Q.value = 0.8;
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(peak, at);
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    source.connect(filter).connect(envelope).connect(bus);
    track(source);
    source.start(at);
    source.stop(at + duration);
  }

  function tone(at, frequency, peak, duration) {
    const source = ctx.createOscillator();
    source.type = 'triangle';
    source.frequency.value = frequency;
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0.0001, at);
    envelope.gain.exponentialRampToValueAtTime(peak, at + 0.012);
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    source.connect(envelope).connect(bus);
    track(source);
    source.start(at);
    source.stop(at + duration);
  }

  function canPlay() {
    return preferences.enabled && preferences.volume > 0 && ctx?.state === 'running' && !hidden();
  }

  function track(source) {
    transients.add(source);
    source.onended = () => transients.delete(source);
  }

  function play(cue) {
    if (!canPlay()) return;
    try {
      const at = ctx.currentTime;
      if (cue === 'first-place' || cue === 'runner-up') {
        const source = playResult(ctx,cue==='first-place');
        source.connect(bus);
        track(source);
        source.start();
        return source;
      } else if (cue === 'select-cell') {
        tone(at,485,.044,.08);
      } else if (cue === 'hold' || cue === 'release') {
        burst(at, 1000, 0.052, 0.045);
        tone(at, cue === 'hold' ? 420 : 285, 0.027, 0.08);
      } else if (cue === 'tick') {
        burst(at, 1350, 0.04, 0.025);
      } else if (Object.hasOwn(chimes, cue)) {
        chimes[cue].forEach((frequency, index) => tone(at + index * 0.083, frequency, 0.07, 0.22));
      }
    } catch { /* Sound is optional. */ }
  }

  function stopRoll() {
    if (scheduledBounce) {
      try { scheduledBounce.stop(); } catch { /* Already ended. */ }
      scheduledBounce = undefined;
    }
    rollDeadline = -Infinity;
  }

  function startRoll(remaining) {
    stopRoll();
    if (ctx?.state === 'running' && Number.isFinite(remaining) && remaining > 0) {
      rollDeadline = ctx.currentTime + remaining / 1000;
      scheduleBounce();
    }
  }

  function scheduleBounce() {
    if (!bounce || scheduledBounce || !canPlay() || ctx.currentTime >= rollDeadline) return;
    const now = ctx.currentTime;
    const start = rollDeadline - bounce.duration;
    scheduledBounce = ctx.createBufferSource();
    scheduledBounce.buffer = bounce;
    scheduledBounce.connect(bus);
    track(scheduledBounce);
    scheduledBounce.start(Math.max(now, start), Math.max(0, now - start));
  }

  function stopTransients() {
    playbackGeneration++;
    for (const source of transients) {
      try { source.stop(); } catch { /* The sound may have just ended. */ }
    }
    transients.clear();
  }

  function pause() {
    stopRoll();
    stopTransients();
    if (ctx?.state === 'running') ctx.suspend().catch(() => {});
  }

  function dispose() {
    prepare(null);
    if (ctx) ctx.onstatechange = null;
    stopRoll();
    stopTransients();
    ctx?.close().catch(() => {});
    ctx = bus = noise = bounce = null;
  }
  return { get preferences() { return { ...preferences }; }, get ready() { return ctx?.state === 'running'; },
    unlock, recover, prepare, play, playRecording, startRoll, stopRoll, set, pause, dispose };
}
