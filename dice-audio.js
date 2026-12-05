const KEY = 'yahtzee.live.audio';
const defaults = { enabled: false, volume: 0.65, ticks: 'final' };

function normalize(settings) {
  return {
    enabled: settings.enabled === true,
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
  score: [440, 587],
  yahtzee: [392, 494, 587, 784, 988],
  winner: [392, 523, 659, 784, 659, 1047],
};

// Original synthesized sounds keep the table self-contained. Short filtered noise
// transients evoke rolling resin on felt and harder attacks at the wooden sides.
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
  let lastImpact = -Infinity;

  function set(settings) {
    preferences = normalize({ ...preferences, ...settings });
    if (bus) bus.gain.value = preferences.enabled ? preferences.volume : 0;
    try { storage?.setItem(KEY, JSON.stringify(preferences)); } catch { /* Optional storage. */ }
  }

  async function unlock() {
    try {
      if (!ctx) {
        ctx = audioFactory();
        if (!ctx) return false;
        bus = ctx.createGain();
        bus.gain.value = preferences.enabled ? preferences.volume : 0;
        bus.connect(ctx.destination);
        noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.25), ctx.sampleRate);
        const samples = noise.getChannelData(0);
        for (let index = 0; index < samples.length; index++) samples[index] = Math.random() * 2 - 1;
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
    source.start(at);
    source.stop(at + duration);
  }

  function play(cue, intensity = 0.5) {
    if (!preferences.enabled || !preferences.volume || ctx?.state !== 'running' || hidden()) return;
    try {
      const at = ctx.currentTime;
      if (cue === 'impact') {
        if (at - lastImpact < 0.045) return;
        lastImpact = at;
        const strength = Math.min(1, Math.max(0.1, intensity));
        burst(at, 520 + strength * 750, 0.15 * strength, 0.07);
        tone(at, 170, 0.045 * strength, 0.055);
      } else if (cue === 'throw') {
        for (let i = 0; i < 4; i++) burst(at + i * 0.033, 900 + 125 * i, 0.085, 0.075);
      } else if (cue === 'landing') {
        burst(at, 620, 0.056, 0.075);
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

  function pause() {
    if (ctx?.state === 'running') ctx.suspend().catch(() => {});
  }

  function dispose() {
    ctx?.close().catch(() => {});
    ctx = bus = noise = null;
  }
  return { get preferences() { return { ...preferences }; }, get ready() { return ctx?.state === 'running'; },
    unlock, play, set, pause, dispose };
}
