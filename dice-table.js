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
    '<div class="dice-roll-status" role="status" hidden>Rolling dice…</div>' +
    '<div class="dice-celebration" role="status" hidden>Yahtzee!</div></div>' +
    '<div class="dice-toolbar"><button class="primary dice-throw" type="button" data-dice-action="roll">Roll dice</button>' +
    '<span class="dice-roll-count" aria-live="polite"></span></div>' +
    '<div class="dice-audio"><button class="dice-sound" type="button" data-dice-action="sound">Enable sound</button>' +
    '<label>Dice size <select name="dice-size" aria-label="Dice size"><option>M</option><option>L</option><option>XL</option></select></label>' +
    '<label>Volume <input name="dice-volume" type="range" min="0" max="100" step="5"></label>' +
    '<label>Timer sound <select name="dice-timer-sound"><option value="final">Last 10s</option>' +
    '<option value="throughout">Always</option><option value="off">Off</option></select></label></div>';
  container.replaceChildren(root);
  const stage = root.querySelector('.dice-tray');
  const celebration = root.querySelector('.dice-celebration');
  const rollingNotice = root.querySelector('.dice-roll-status');
  const rollButton = root.querySelector('.dice-throw');
  const rollCount = root.querySelector('.dice-roll-count');
  const soundButton = root.querySelector('.dice-sound');
  const volume = root.querySelector('[name=dice-volume]');
  const ticks = root.querySelector('[name=dice-timer-sound]');
  const sizePicker = root.querySelector('[name=dice-size]');
  const sizes = { M: 1, L: 1.22, XL: 1.45 };
  try {
    const saved = storage?.getItem('yahtzee.diceSize');
    if (Object.hasOwn(sizes, saved)) sizePicker.value = saved;
  } catch { /* Storage may be unavailable. */ }
  root.dataset.diceSize = sizePicker.value;
  sizePicker.addEventListener('change', () => {
    root.dataset.diceSize = sizePicker.value;
    scene?.setScale(sizes[sizePicker.value]);
    try { storage?.setItem('yahtzee.diceSize', sizePicker.value); } catch { /* Session only. */ }
  });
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
    const check = doc.createElement('span');
    check.className = 'dice-held-check';
    check.setAttribute('aria-hidden', 'true');
    target.append(face, check);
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
        delete target.dataset.diceRenderedPhase;
        continue;
      }
      const held = model.held[index];
      target.dataset.diceHeld = held;
      target.setAttribute('aria-pressed', String(held));
      const waiting = rolling && !held;
      target.setAttribute('aria-label', waiting ? 'Die ' + (index + 1) + ' is rolling' :
        (held ? 'Release' : 'Hold') + ' die ' + (index + 1) + ', ' + final);
      if (showFinal || held) settle(final, target);
      else if (!target.dataset.diceFace) settle(index + 1, target);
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
    rollingNotice.hidden = !next;
    paint(!next);
    onRollingChange?.(next);
  }

  function complete(id, audible) {
    if (id !== activeRoll?.id) return;
    activeRoll = undefined;
    window.clearTimeout(fallbackTimer);
    sound.stopRoll();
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
      target.style.removeProperty('--hit-size');
      delete target.dataset.diceRenderedScale;
      delete target.dataset.diceRenderedFace;
      delete target.dataset.diceRenderedPhase;
    }
    if (activeRoll) waitForSettlement(activeRoll);
  }

  function markFrame(positions) {
    for (const [index, point] of positions.entries()) {
      if (!point) continue;
      const target = targets[index];
      target.style.transform = 'translate3d(' + point.x.toFixed(2) + 'px,' + point.y.toFixed(2) + 'px,0) translate(-50%,-50%)';
      if (sizePicker.value !== 'M') target.style.setProperty('--hit-size', Math.ceil(point.hitSize) + 'px');
      else target.style.removeProperty('--hit-size');
      target.dataset.diceRenderedScale = point.scale;
      target.dataset.diceRenderedFace = point.face;
      target.dataset.diceRenderedPhase = point.phase;
      if (rolling && !model?.held[index]) settle(point.face, target);
    }
  }

  function presentScene(next, slide = false) {
    if (!scene) return;
    try {
      scene.show(next.dice, next.held, { slide });
    } catch { flat('render'); }
  }

  function waitForSettlement(currentRoll) {
    window.clearTimeout(fallbackTimer);
    fallbackTimer = window.setTimeout(() => {
      if (activeRoll !== currentRoll) return;
      if (Date.now() < currentRoll.endsAt) { waitForSettlement(currentRoll); return; }
      presentScene(model);
      complete(currentRoll.id, currentRoll.audible);
    }, Math.max(0, currentRoll.endsAt - Date.now()));
  }

  function animateActiveRoll() {
    const currentRoll = activeRoll;
    if (!currentRoll) return;
    const { id, duration, endsAt, indices } = currentRoll;
    const remaining = Math.max(0, endsAt - Date.now());
    if (scene && !doc.hidden && !motionPreference.matches && remaining > 0) {
      try {
        scene.show(model.dice, model.held, { roll: indices, seed: id, timing: {
          endsAt, duration, elapsed: Math.max(0, duration - remaining),
        }, onDone: () => {
          if (Date.now() >= endsAt) complete(id, currentRoll.audible);
        } });
      } catch { flat('render'); }
    } else if (scene) {
      const interim = model.dice.map((value, index) =>
        model.held[index] ? value : Number(targets[index].dataset.diceFace) || index + 1);
      presentScene({ ...model, dice: interim });
    }
    if (activeRoll === currentRoll) waitForSettlement(currentRoll);
  }

  function roll(next, id, audible) {
    activeRoll = { id, ...next.timing, indices: next.animate, audible };
    if (audible) {
      sound.startRoll(next.timing.remaining, next.timing.duration);
    }
    rollingChanged(true);
    for (const index of next.animate) targets[index].dataset.diceMoving = 'true';
    animateActiveRoll();
  }

  function render(newState) {
    if (disposed) return;
    const audible = Boolean(state) && !doc.hidden && !newState.silent;
    const next = present(newState, !doc.hidden);
    if (next.stale) return;
    const unchanged = model && model.dice.join() === next.dice.join() && model.held.join() === next.held.join();
    const changedTurn = state && state.turnId !== newState.turnId;
    state = newState;
    model = next;
    const ticksMode = sound.preferences.ticks;
    for (const cue of tick(state.timerId ?? state.turnId, state.secondsLeft, ticksMode, audible)) sound.play(cue);
    for (const cue of next.cues) if (cue.type !== 'yahtzee') sound.play(cue.type);
    if (changedTurn && activeRoll) complete(activeRoll.id, false);
    if (state.silent && activeRoll) {
      activeRoll.audible = false;
      sound.stopRoll();
    }
    if (next.animate.length) {
      if (activeRoll) complete(activeRoll.id, false);
      roll(next, state.rollId, audible);
    } else if (!unchanged || (state.silent && !activeRoll)) {
      if (activeRoll) complete(activeRoll.id, audible && activeRoll.audible);
      const slide = !motionPreference.matches && !state.silent && Boolean(next.holdChanges.length);
      if (audible) for (const change of next.holdChanges) sound.play(change.held ? 'hold' : 'release');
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
    if (enabled && await sound.unlock() && activeRoll) {
      activeRoll.audible = true;
      sound.startRoll(activeRoll.endsAt - Date.now(), activeRoll.duration);
    } else if (!enabled) sound.stopRoll();
    syncSound();
  });
  volume.addEventListener('input', () => sound.set({ volume: Number(volume.value) / 100 }));
  ticks.addEventListener('change', () => sound.set({ ticks: ticks.value }));
  const visibility = () => {
    if (doc.hidden) {
      sound.pause();
      if (activeRoll) {
        activeRoll.audible = false;
        animateActiveRoll();
      }
    } else {
      if (activeRoll) animateActiveRoll();
      else if (model) presentScene(model);
      if (sound.preferences.enabled) sound.unlock().then(syncSound);
    }
  };
  const motionChanged = () => { if (activeRoll) animateActiveRoll(); };
  doc.addEventListener('visibilitychange', visibility);
  motionPreference.addEventListener?.('change', motionChanged);
  syncSound();
  updateControls();

  import('./dice-scene.js').then(({ createDiceScene }) => {
    if (disposed) return;
    scene = createDiceScene(stage, { scale:sizes[sizePicker.value], onFrame: markFrame,
      onUnavailable: flat });
    stage.dataset.diceScene = 'webgl';
    if (activeRoll) animateActiveRoll();
    else if (model) presentScene(model);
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
