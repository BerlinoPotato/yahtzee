import {scorePreferenceControl,setOneTapScoring} from './client-state.js';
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
  const sizes = container.closest('[data-player-rail]') ? { M: 1, L: 1.3, XL: 1.68 } : { M: 1, L: 1.22, XL: 1.45 };
  const rollButton = (side, action, label) =>
    '<button class="primary dice-throw dice-throw-' + side + '" type="button" data-dice-action="' +
    action + '" aria-label="' + label + '"><span aria-hidden="true">&#x2684;</span>Roll<small class="rail-rolls"></small></button>';
  root.innerHTML = '<div class="dice-play-area">' + rollButton('left', 'roll-left', 'Roll dice (left)') +
    '<div class="dice-tray" data-dice-scene="flat">' +
    '<span class="dice-held-label">Held dice</span><div class="dice-divider" aria-hidden="true"></div>' +
    '<div class="dice-roll-status" role="status" hidden>Rolling dice&hellip;</div>' +
    '<div class="dice-celebration" role="status" hidden>Yahtzee!</div>' +
    '<div class="dice-confirmed" role="img" hidden></div></div>' + rollButton('right', 'roll', 'Roll dice') +
    '<span class="dice-roll-count" aria-live="polite"></span></div>' +
    '<details class="dice-settings"><summary><span aria-hidden="true">&#9881;</span> Settings</summary>' +
    '<div class="dice-audio"><div class="dice-size-group" role="group" aria-label="Dice size"><span aria-hidden="true">Dice size</span>' +
    Object.keys(sizes).map(size => '<button type="button" data-size="' + size + '">' + size + '</button>').join('') +
    '</div><div class="dice-volume-group"><button class="dice-sound" type="button" data-dice-action="sound">' +
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor"/>' +
    '<g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">' +
    '<path class="sound-on" d="M15 9q3 3 0 6m3-9q6 6 0 12"/><path class="sound-off" d="m16 9 6 6m0-6-6 6"/></g></svg></button>' +
    '<input name="dice-volume" aria-label="Volume" type="range" min="0" max="100" step="5"></div>' +
    '<label>Timer sound <select name="dice-timer-sound"><option value="final">Last 10s</option>' +
    '<option value="throughout">Always</option><option value="off">Off</option></select></label>' +
    scorePreferenceControl(storage) + '</div></details>';
  container.replaceChildren(root);
  const stage = root.querySelector('.dice-tray');
  const celebration = root.querySelector('.dice-celebration');
  const confirmed = root.querySelector('.dice-confirmed');
  let confirmationTimer;
  let recapFaces;
  const rollingNotice = root.querySelector('.dice-roll-status');
  const rollButtons = root.querySelectorAll('.dice-throw');
  const rollCount = root.querySelector('.dice-roll-count');
  const soundButton = root.querySelector('.dice-sound');
  const volume = root.querySelector('[name=dice-volume]');
  const ticks = root.querySelector('[name=dice-timer-sound]');
  const sizeButtons = root.querySelectorAll('[data-size]');
  let size = 'M';
  try {
    const saved = storage?.getItem('yahtzee.diceSize');
    if (Object.hasOwn(sizes, saved)) size = saved;
  } catch { /* Storage may be unavailable. */ }
  function syncSize() {
    root.dataset.diceSize = size;
    for (const button of sizeButtons) button.setAttribute('aria-pressed', String(button.dataset.size === size));
  }
  syncSize();
  for (const button of sizeButtons) button.addEventListener('click', () => {
    size = button.dataset.size;
    syncSize();
    scene?.setScale(sizes[size]);
    try { storage?.setItem('yahtzee.diceSize', size); } catch { /* Session only. */ }
  });
  const scoringMode = root.querySelector('[data-one-tap-scoring]');
  scoringMode.addEventListener('change', () => setOneTapScoring(scoringMode.checked,storage));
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
    check.innerHTML = '<svg viewBox="0 0 24 24" fill="none" focusable="false">' +
      '<path d="m4 12 5 5L20 6" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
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
    const label = preferences.enabled ? 'Mute sound' : 'Enable sound';
    soundButton.title = label;
    soundButton.setAttribute('aria-label', label);
    soundButton.setAttribute('aria-pressed', String(preferences.enabled));
    volume.value = preferences.volume * 100;
    ticks.value = preferences.ticks;
  }

  function updateControls() {
    const { canHold, canRoll, rollsRemaining } = state || {};
    const count = model?.dice.length ? model.held.filter(value => !value).length : 5;
    for (const button of rollButtons) button.disabled = rolling || !canRoll || count === 0 || rollsRemaining === 0;
    const summary = Number.isInteger(rollsRemaining)
      ? count + (model?.dice.length ? ' to reroll' : ' dice') + ' · ' + rollsRemaining +
        (rollsRemaining === 1 ? ' roll left' : ' rolls left') : '';
    const remaining = Number.isInteger(rollsRemaining) ? rollsRemaining + ' left' : '';
    for (const label of root.querySelectorAll('.rail-rolls')) {
      if (label.textContent !== remaining) label.textContent = remaining;
    }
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
      if (size !== 'M') target.style.setProperty('--hit-size', Math.ceil(point.hitSize) + 'px');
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
      scene.show(recapFaces || next.dice, recapFaces ? [] : next.held, { slide });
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
    if (recapFaces && next.dice.length && (changedTurn || !unchanged || next.animate.length)) clearRecap(false);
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

  for (const button of rollButtons) button.addEventListener('click', () => {
    if (!button.disabled) onThrow?.();
  });
  function restoreAudio(event) {
    if (!event.isTrusted || doc.hidden || !sound.preferences.enabled || sound.ready) return;
    sound.unlock().then(ready => {
      if (ready && !disposed && sound.preferences.enabled && activeRoll?.audible) {
        sound.startRoll(activeRoll.endsAt - Date.now(), activeRoll.duration);
      }
    });
  }
  doc.addEventListener('click', restoreAudio, true);
  doc.addEventListener('keydown', restoreAudio, true);
  soundButton.addEventListener('click', async () => {
    const enabled = !sound.preferences.enabled;
    sound.set({ enabled });
    syncSound();
    if (enabled && await sound.unlock() && activeRoll) {
      activeRoll.audible = true;
      sound.startRoll(activeRoll.endsAt - Date.now(), activeRoll.duration);
    } else if (!enabled) sound.stopRoll();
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
    scene = createDiceScene(stage, { scale:sizes[size], onFrame: markFrame,
      onUnavailable: flat });
    stage.dataset.diceScene = 'webgl';
    if (activeRoll) animateActiveRoll();
    else if (model) presentScene(model);
  }).catch(() => flat());

  function clearRecap(restore = true) {
    window.clearTimeout(confirmationTimer);
    if (!recapFaces) return;
    recapFaces = null;
    confirmed.hidden = true;
    delete stage.dataset.confirming;
    if (restore && model && !activeRoll) presentScene(model);
  }

  return {
    render,
    showConfirmedDice(faces, remainingMs = 2000) {
      clearRecap();
      if (disposed || activeRoll || remainingMs <= 0 || faces?.length !== 5 ||
          !faces.every(face => Number.isInteger(face) && face >= 1 && face <= 6)) return;
      recapFaces = faces.slice();
      confirmed.setAttribute('aria-label', 'Confirmed dice: ' + faces.join(', '));
      confirmed.textContent = 'Scored roll: ' + faces.join(', ');
      confirmed.hidden = false;
      stage.dataset.confirming = 'true';
      presentScene(model);
      confirmationTimer = window.setTimeout(clearRecap, remainingMs);
    },
    destroy() {
      disposed = true;
      window.clearTimeout(fallbackTimer);
      window.clearTimeout(confirmationTimer);
      doc.removeEventListener('click', restoreAudio, true);
      doc.removeEventListener('keydown', restoreAudio, true);
      sound.dispose();
      scene?.destroy();
      doc.removeEventListener('visibilitychange', visibility);
      motionPreference.removeEventListener?.('change', motionChanged);
      root.remove();
    },
  };
}
