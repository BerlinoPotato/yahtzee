import { createDiceAudio, createTimerAudio } from './dice-audio.js';
import { createDicePresentation, FACE_PIPS } from './dice-model.js';

export function mountDiceTable(container, { onThrow, onSelect, onRollingChange } = {}) {
  const doc = container.ownerDocument;
  const window = doc.defaultView;
  const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
  let storage;
  try { storage = window.localStorage; } catch { /* Optional storage. */ }
  const sound = createDiceAudio({ storage, hidden: () => doc.hidden });
  const tick = createTimerAudio();
  const present = createDicePresentation();
  const root = doc.createElement('section');
  root.className = 'dice-table';
  root.setAttribute('aria-label', 'Dice table');
  root.dataset.diceRolling = 'false';
  root.innerHTML = '<div class="dice-tray" data-dice-scene="flat">' +
    '<span class="dice-held-label">Held dice</span><div class="dice-divider" aria-hidden="true"></div>' +
    '<div class="dice-celebration" role="status" hidden>Yahtzee!</div></div>' +
    '<div class="dice-toolbar"><button class="primary dice-throw" type="button" data-dice-action="roll">Roll dice</button>' +
    '<span class="dice-roll-count" aria-live="polite"></span></div>' +
    '<div class="dice-audio"><button class="dice-sound" type="button" data-dice-action="sound">Enable sound</button>' +
    '<label>Volume <input name="dice-volume" type="range" min="0" max="100" step="5"></label>' +
    '<label>Timer sound <select name="dice-timer-sound"><option value="final">Last 10s</option>' +
    '<option value="throughout">Always</option><option value="off">Off</option></select></label></div>';
  container.replaceChildren(root);
  const stage = root.querySelector('.dice-tray');
  const celebration = root.querySelector('.dice-celebration');
  const rollButton = root.querySelector('.dice-throw');
  const rollCount = root.querySelector('.dice-roll-count');
  const soundButton = root.querySelector('.dice-sound');
  const volume = root.querySelector('[name=dice-volume]');
  const ticks = root.querySelector('[name=dice-timer-sound]');
  const targets = [];
  let scene;
  let state;
  let model;
  let rolling = false;
  let activeRoll;
  let fallbackTimer;
  let disposed = false;

  for (let index = 0; index < 5; index++) {
    const target = doc.createElement('button');
    target.type = 'button';
    target.className = 'dice-tap';
    target.dataset.diceIndex = index;
    const face = doc.createElement('span');
    face.className = 'dice-fallback-face';
    face.setAttribute('aria-hidden', 'true');
    for (let pip = 0; pip < 9; pip++) {
      const point = doc.createElement('span');
      face.append(point);
    }
    target.append(face);
    target.hidden = true;
    target.addEventListener('click', () => {
      if (!rolling && state?.canHold && !target.disabled) onSelect?.(index);
    });
    stage.append(target);
    targets.push(target);
  }

  function syncSound() {
    const preferences = sound.preferences;
    soundButton.textContent = !preferences.enabled ? 'Enable sound' : sound.ready ? 'Mute sound' : 'Enable sound';
    soundButton.setAttribute('aria-pressed', String(preferences.enabled && sound.ready));
    volume.value = preferences.volume * 100;
    ticks.value = preferences.ticks;
  }

  function updateControls() {
    const { canHold, canRoll, rollsRemaining } = state || {};
    const count = model?.dice.length ? model.held.filter(value => !value).length : 5;
    rollButton.disabled = rolling || !canRoll || count === 0 || rollsRemaining === 0;
    const summary = Number.isInteger(rollsRemaining)
      ? count + (model?.dice.length ? ' to reroll' : ' dice') + ' · ' + rollsRemaining +
        (rollsRemaining === 1 ? ' roll left' : ' rolls left') : '';
    if (rollCount.textContent !== summary) rollCount.textContent = summary;
    for (const target of targets) target.disabled = rolling || !canHold || target.hidden;
  }

  function settle(face, target) {
    if (target.dataset.diceFace === String(face)) return;
    target.dataset.diceFace = face;
    const pips = FACE_PIPS[face] || FACE_PIPS[1];
    for (const [index, pip] of Array.from(target.firstElementChild.children).entries()) {
      pip.classList.toggle('is-pip', pips.includes(index));
    }
  }

  function paint(showFinal = true) {
    for (const [index, target] of targets.entries()) {
      const final = model?.dice[index];
      target.hidden = !final;
      if (!final) {
        delete target.dataset.diceFace;
        delete target.dataset.diceRenderedFace;
        continue;
      }
      const held = model.held[index];
      target.dataset.diceHeld = held;
      target.setAttribute('aria-pressed', String(held));
      target.setAttribute('aria-label', (held ? 'Release' : 'Hold') + ' die ' + (index + 1) + ', ' + final);
      if (showFinal || held || !target.dataset.diceFace) settle(final, target);
    }
    const doneYahtzee = Boolean(model?.yahtzee) && !rolling;
    celebration.hidden = !doneYahtzee;
    root.classList.toggle('dice-yahtzee', doneYahtzee);
    updateControls();
  }

  function rollingChanged(next) {
    if (rolling === next) return;
    rolling = next;
    root.dataset.diceRolling = String(next);
    paint(!next);
    onRollingChange?.(next);
  }

  function complete(id, audible) {
    if (id !== activeRoll) return;
    activeRoll = undefined;
    window.clearTimeout(fallbackTimer);
    targets.forEach(target => { delete target.dataset.diceMoving; });
    rollingChanged(false);
    if (audible && model?.yahtzee) sound.play('yahtzee');
  }

  function flat(reason = 'initialization') {
    scene?.destroy();
    scene = null;
    stage.querySelector('.dice-canvas')?.remove();
    stage.dataset.diceScene = 'flat';
    stage.dataset.diceFallback = reason;
    for (const target of targets) {
      target.style.removeProperty('transform');
      delete target.dataset.diceRenderedFace;
    }
    if (activeRoll !== undefined) complete(activeRoll, false);
  }

  function markFrame(positions) {
    for (const [index, point] of positions.entries()) {
      if (!point) continue;
      const target = targets[index];
      target.style.transform = 'translate3d(' + point.x.toFixed(2) + 'px,' + point.y.toFixed(2) + 'px,0) translate(-50%,-50%)';
      target.dataset.diceRenderedFace = point.face;
      if (rolling) settle(point.face, target);
    }
  }

  function presentScene(next, slide = false) {
    if (!scene) return;
    try {
      scene.show(next.dice, next.held, { slide });
    } catch { flat('render'); }
  }

  function roll(next, id) {
    activeRoll = id;
    sound.play('throw');
    if (motionPreference.matches) {
      presentScene(next);
      activeRoll = undefined;
      paint();
      sound.play('landing');
      if (next.yahtzee) sound.play('yahtzee');
      return;
    }
    rollingChanged(true);
    for (const index of next.animate) targets[index].dataset.diceMoving = 'true';
    if (scene) {
      try {
        scene.show(next.dice, next.held, { roll: next.animate, seed: id, onDone: () => complete(id, true) });
        return;
      } catch { flat('render'); }
    }
    if (!rolling) return;
    fallbackTimer = window.setTimeout(() => { sound.play('landing'); complete(id, true); }, 720);
  }

  function render(newState) {
    if (disposed) return;
    const audible = Boolean(state) && !doc.hidden && !newState.silent;
    const next = present(newState, !doc.hidden && !newState.silent);
    if (next.stale) return;
    const unchanged = model && model.dice.join() === next.dice.join() && model.held.join() === next.held.join();
    const changedTurn = state && state.turnId !== newState.turnId;
    state = newState;
    model = next;
    const ticksMode = sound.preferences.ticks;
    for (const cue of tick(state.timerId ?? state.turnId, state.secondsLeft, ticksMode, audible)) sound.play(cue);
    for (const cue of next.cues) if (cue.type !== 'yahtzee') sound.play(cue.type);
    if ((changedTurn || state.silent) && activeRoll !== undefined) complete(activeRoll, false);
    if (next.animate.length) {
      if (activeRoll !== undefined) complete(activeRoll, false);
      roll(next, state.rollId);
    } else if (!unchanged || state.silent) {
      if (activeRoll !== undefined) complete(activeRoll, audible);
      const slide = !motionPreference.matches && !state.silent && Boolean(next.holdChanges.length);
      for (const change of next.holdChanges) sound.play(change.held ? 'hold' : 'release');
      presentScene(next, slide);
    }
    paint(!rolling);
  }

  rollButton.addEventListener('click', () => {
    if (sound.preferences.enabled && !sound.ready) sound.unlock().then(syncSound);
    if (!rollButton.disabled) onThrow?.();
  });
  soundButton.addEventListener('click', async () => {
    const enabled = !sound.ready || !sound.preferences.enabled;
    sound.set({ enabled });
    if (enabled) await sound.unlock();
    syncSound();
  });
  volume.addEventListener('input', () => sound.set({ volume: Number(volume.value) / 100 }));
  ticks.addEventListener('change', () => sound.set({ ticks: ticks.value }));
  const interrupt = () => {
    if (activeRoll !== undefined) complete(activeRoll, false);
    if (model) presentScene(model);
  };
  const visibility = () => {
    if (doc.hidden) {
      sound.pause();
      interrupt();
    } else {
      if (model) presentScene(model);
      if (sound.preferences.enabled) sound.unlock().then(syncSound);
    }
  };
  const motionChanged = () => { if (motionPreference.matches) interrupt(); };
  doc.addEventListener('visibilitychange', visibility);
  motionPreference.addEventListener?.('change', motionChanged);
  syncSound();
  updateControls();

  import('./dice-scene.js').then(({ createDiceScene }) => {
    if (disposed) return;
    scene = createDiceScene(stage, { onFrame: markFrame, onImpact: strength => sound.play('impact', strength),
      onLanding: () => sound.play('landing'), onUnavailable: flat });
    stage.dataset.diceScene = 'webgl';
    if (model) presentScene(model);
  }).catch(() => flat());

  return {
    render,
    destroy() {
      disposed = true;
      window.clearTimeout(fallbackTimer);
      sound.dispose();
      scene?.destroy();
      doc.removeEventListener('visibilitychange', visibility);
      motionPreference.removeEventListener?.('change', motionChanged);
      root.remove();
    },
  };
}
