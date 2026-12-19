import {scorePreferenceControl,setOneTapScoring} from './client-state.js';
import { createDiceAudio, createTimerAudio } from './dice-audio.js';
import { avatarMarkup } from './profile.js';
import {diceSetFor,dicePattern,portraitImage} from './js/dice-sets.mjs';
import { createDicePresentation, FACE_PIPS, scoringDice, scoreRecapEnabled } from './dice-model.js';
import {mountDiceFocus} from './dice-focus.js';

export function mountDiceTable(container, { onThrow, onSelect, onRollingChange, onSettings, onOpenerMenu, mountPlacement, focusOpener = true, allowOneTap = true } = {}) {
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
  const playerRail = Boolean(container.closest('[data-player-rail]'));
  const sizes = playerRail ? { M: 1, L: 1.3, XL: 1.68 } : { M: 1, L: 1.22, XL: 1.45 };
  const rollButton = (side, action, label) =>
    '<button class="primary dice-throw dice-throw-' + side + '" type="button" data-dice-action="' +
    action + '" aria-label="' + label + '"><span aria-hidden="true">&#x2684;</span>Roll<small class="rail-rolls"></small></button>';
  root.innerHTML = '<div class="dice-play-area">' + rollButton('left', 'roll-left', 'Roll dice (left)') +
    '<div class="dice-tray" data-dice-scene="flat">' +
    '<span class="dice-held-label">Held dice</span><div class="dice-divider" aria-hidden="true"></div>' +
    '<div class="dice-roll-status" role="status" hidden>Rolling dice&hellip;</div>' +
    '<div class="dice-celebration" role="status" hidden>Yahtzee!</div>' +
    '<div class="dice-waiting" hidden></div><div class="dice-confirmed" role="img" hidden></div>' +
    '<div class="dice-recap-caption" role="status" hidden></div></div>' + rollButton('right', 'roll', 'Roll dice') +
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
    (playerRail && !mountPlacement ? '<label>Roll button side <select name="roll-side"><option value="left">Left</option><option value="right">Right</option></select></label>' : '') +
    '<label><input name="score-recap" type="checkbox"> Score recap</label>' +
    (allowOneTap ? scorePreferenceControl(storage) : '') + '</div></details>';
  container.replaceChildren(root);
  let focusTray;
  if (focusOpener) {
    const opener = doc.createElement('button');
    opener.type = 'button';
    opener.className = 'dice-focus-open';
    opener.textContent = 'Show dice';
    root.append(opener);
    focusTray = mountDiceFocus(opener,{onThrow,onSelect,onSettings,onOpenerMenu});
  }
  const stage = root.querySelector('.dice-tray');
  const celebration = root.querySelector('.dice-celebration');
  const confirmed = root.querySelector('.dice-confirmed');
  const waiting = root.querySelector('.dice-waiting');
  let waitingImage;
  function applyDiceSet(id,finish=state?.finish) {
    const theme = diceSetFor(id);
    const selected = theme === diceSetFor() ? 'ivory' : id;
    if (root.dataset.diceSet !== selected) {
      root.dataset.diceSet = selected;
      root.style.setProperty('--tray-ivory',theme.body);
      root.style.setProperty('--dice-pip',theme.pip);
      root.toggleAttribute('data-character', Boolean(theme.portrait));
      root.style.setProperty('--dice-portrait',portraitImage(theme));
      root.style.setProperty('--dice-pattern',dicePattern(theme));
    }
    if (finish) {
      root.dataset.dotStyle=finish.dotStyle;
      root.style.setProperty('--lamp-x',50+finish.light*3+'%');
    }
    scene?.setDiceSet(selected,finish);
  }
  let confirmationTimer;
  let recapFaces;
  let scoringMask;
  const caption = root.querySelector('.dice-recap-caption');
  const recapSetting = root.querySelector('[name=score-recap]');
  recapSetting.checked = scoreRecapEnabled();
  recapSetting.addEventListener('change', () => {
    try { storage?.setItem('yahtzee.scoreRecap', recapSetting.checked ? 'on' : 'off'); } catch { /* Session only. */ }
    if (!recapSetting.checked) clearRecap();
  });
  const rollingNotice = root.querySelector('.dice-roll-status');
  const rollButtons = root.querySelectorAll('.dice-throw');
  const settingsControls = root.querySelector('.dice-audio');
  const playerLabels = [];
  const compactRoll = Boolean(onSettings);
  if (onSettings) {
    root.classList.add('offline-dice-table');
    root.querySelector('.dice-settings').hidden = true;
    for (const button of rollButtons) {
      const label = doc.createElement('small');
      label.className = 'roll-player';
      button.classList.add('solo-roll');
      button.replaceChildren(button.querySelector('.rail-rolls'),label);
      playerLabels.push(label);
      button.title = 'Hold for Settings';
      button.setAttribute('aria-description', 'Hold for Settings, or press Shift F10.');
    }
  }
  const rollCount = root.querySelector('.dice-roll-count');
  const soundButton = root.querySelector('.dice-sound');
  const volume = root.querySelector('[name=dice-volume]');
  const ticks = root.querySelector('[name=dice-timer-sound]');
  const sizeButtons = root.querySelectorAll('[data-size]');
  let size = 'XL';
  try {
    const saved = storage?.getItem('yahtzee.diceSize');
    if (Object.hasOwn(sizes, saved)) size = saved;
  } catch { /* Storage may be unavailable. */ }
  const sceneScale = () => sizes[size] * (onSettings && playerRail ? 1.15 : 1);
  function syncSize() {
    root.dataset.diceSize = size;
    for (const button of sizeButtons) button.setAttribute('aria-pressed', String(button.dataset.size === size));
  }
  syncSize();
  for (const button of sizeButtons) button.addEventListener('click', () => {
    size = button.dataset.size;
    syncSize();
    scene?.setScale(sceneScale());
    try { storage?.setItem('yahtzee.diceSize', size); } catch { /* Session only. */ }
  });
  const scoringMode = root.querySelector('[data-one-tap-scoring]');
  scoringMode?.addEventListener('change', () => setOneTapScoring(scoringMode.checked,storage));
  const targets = [];
  let scene;
  let state;
  let model;
  let rolling = false;
  let activeRoll;
  let hiddenCount = 0;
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
    const unavailable = rolling || !canRoll || count === 0 || rollsRemaining === 0;
    for (const button of rollButtons) {
      button.disabled = (!onSettings || root.closest('.online-together')) && unavailable;
      if (onSettings) button.dataset.rollUnavailable = String(unavailable);
      if (compactRoll) {
        button.toggleAttribute('data-empty', rollsRemaining === 0);
        button.setAttribute('aria-label', ['Roll dice',state?.activeName,
          Number.isInteger(rollsRemaining) && rollsRemaining + (rollsRemaining === 1 ? ' roll left' : ' rolls left')
        ].filter(Boolean).join(', '));
      }
    }
    for (const label of playerLabels) label.textContent = state?.activeName || '';
    const summary = Number.isInteger(rollsRemaining)
      ? count + (model?.dice.length ? ' to reroll' : ' dice') + ' · ' + rollsRemaining +
        (rollsRemaining === 1 ? ' roll left' : ' rolls left') : '';
    const remaining = Number.isInteger(rollsRemaining) ? rollsRemaining + (compactRoll ? '' : ' left') : '';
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
    const settled = activeRoll;
    activeRoll = undefined;
    window.clearTimeout(fallbackTimer);
    sound.stopRoll();
    targets.forEach(target => { delete target.dataset.diceMoving; });
    rollingChanged(false);
    if (audible && !doc.hidden && model?.yahtzee && state.rollId === settled.id && state.turnId === settled.turnId) {
      if (onSettings) {
        const visibleAtSettlement = hiddenCount;
        // Let the settled faces paint before starting the recorded call.
        window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
          if (!disposed && !doc.hidden && hiddenCount === visibleAtSettlement && !state.silent && state.focusAvailable !== false &&
              state.rollId === settled.id && state.turnId === settled.turnId && settled.audible) sound.playRecording('shout');
        }));
      } else sound.play('yahtzee');
    }
  }

  function flat(reason = 'initialization') {
    scene?.destroy();
    scene = null;
    stage.querySelector('.dice-canvas')?.remove();
    stage.dataset.diceScene = 'flat';
    stage.dataset.diceFallback = reason;
    if (recapFaces) renderFlatRecap();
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
      if (playerRail && onSettings) {
        // Compact dice settle in five fixed columns. Follow the held die vertically.
        target.style.setProperty('--die-y',point.y.toFixed(2) + 'px');
      } else {
        target.style.transform = 'translate3d(' + point.x.toFixed(2) + 'px,' + point.y.toFixed(2) + 'px,0) translate(-50%,-50%)';
      }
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
      scene.show(recapFaces || next.dice, recapFaces ? [] : next.held, { slide, scoring:scoringMask });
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
    if (doc.querySelector("dialog.dice-focus[open]")) {
      waitForSettlement(currentRoll);
      return;
    }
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
    activeRoll = { id, turnId:state.turnId, ...next.timing, indices: next.animate, audible };
    if (audible) {
      if (onSettings) sound.playRecording('roll');
      else sound.startRoll(next.timing.remaining, next.timing.duration);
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
    focusTray?.render({...newState,dice:next.dice,held:next.held});
    const unchanged = model && model.dice.join() === next.dice.join() && model.held.join() === next.held.join();
    const changedTurn = state && state.turnId !== newState.turnId;
    if (recapFaces && next.dice.length && (changedTurn || !unchanged || next.animate.length)) clearRecap(false);
    if (!recapFaces) applyDiceSet(newState.diceSet,newState.finish);
    const waitingPlayer = !next.dice.length && newState.waitingPlayer;
    if (waitingPlayer) {
      const label = waitingPlayer.own ? waitingPlayer.name + ', roll the dice' : 'Waiting for ' + waitingPlayer.name + ' to roll';
      const image = avatarMarkup(waitingPlayer);
      if (label !== waiting.getAttribute('aria-label') || waitingImage !== image) {
        waiting.setAttribute('role','group');
        waiting.setAttribute('aria-label',label);
        waiting.innerHTML = image;
        const caption = doc.createElement('span');
        const name=doc.createElement('strong');
        name.textContent=waitingPlayer.name;
        const prompt=doc.createElement('small');
        prompt.textContent=waitingPlayer.own ? 'Roll the dice' : 'Getting ready to roll';
        caption.append(name,prompt);
        waiting.append(caption);
        waitingImage = image;
      }
    }
    waiting.hidden = !waitingPlayer;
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

  let suppressPointerClick = false;
  let settingsTimer;
  function openSettings() {
    window.clearTimeout(settingsTimer);
    if (suppressPointerClick) return;
    suppressPointerClick = true;
    onSettings();
  }
  const disposePlacement = mountPlacement?.(root,{storage,onSettings});
  if (playerRail && !mountPlacement) {
    const button = root.querySelector('.dice-throw-right');
    const side = root.querySelector('[name=roll-side]');
    let gesture;
    let initialSide = 'right';
    try { if (storage?.getItem('yahtzee.rollSide') === 'left') initialSide = 'left'; } catch { /* Optional storage. */ }
    root.dataset.rollSide = side.value = initialSide;
    function selectSide(value) {
      root.dataset.rollSide = side.value = value;
      try { storage?.setItem('yahtzee.rollSide', value); } catch { /* Session only. */ }
    }
    side.addEventListener('change', () => selectSide(side.value));
    if (onSettings) {
      button.addEventListener('contextmenu', event => { event.preventDefault(); openSettings(); });
      button.addEventListener('keydown', event => {
        if (event.key === 'ContextMenu' || event.shiftKey && event.key === 'F10') {
          event.preventDefault();
          onSettings();
        }
      });
    }
    button.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return;
      suppressPointerClick = false;
      if (onSettings) settingsTimer = window.setTimeout(openSettings, 500);
      gesture = { id:event.pointerId, x:event.clientX, y:event.clientY };
      button.setPointerCapture(event.pointerId);
    });
    function trackPointer(event) {
      if (gesture?.id !== event.pointerId) return;
      if (Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) >= 10) {
        window.clearTimeout(settingsTimer);
        suppressPointerClick = true;
      }
    }
    button.addEventListener('pointermove', trackPointer);
    button.addEventListener('pointerup', event => {
      if (gesture?.id !== event.pointerId) return;
      trackPointer(event);
      window.clearTimeout(settingsTimer);
      const dx = event.clientX - gesture.x;
      if (suppressPointerClick && Math.abs(dx) > Math.abs(event.clientY - gesture.y)) {
        const bounds = root.querySelector('.dice-play-area').getBoundingClientRect();
        selectSide(event.clientX < bounds.left + bounds.width / 2 ? 'left' : 'right');
      }
      gesture = null;
    });
    button.addEventListener('lostpointercapture', () => {
      window.clearTimeout(settingsTimer);
      if (gesture) { suppressPointerClick = true; gesture = null; }
    });
  }
  for (const button of rollButtons) button.addEventListener('click', event => {
    if (!button.disabled && button.dataset.rollUnavailable !== 'true' && (!suppressPointerClick || !event.detail)) onThrow?.();
  });
  sound.prepare(root);
  const recoverAudio = () => sound.recover();
  function restoreAudio(event) {
    if (!event.isTrusted || doc.hidden || !sound.preferences.enabled || !sound.preferences.volume || sound.ready) return;

    sound.unlock().then(ready => {
      if (!onSettings && ready && !disposed && sound.preferences.enabled && activeRoll?.audible) {
        sound.startRoll(activeRoll.endsAt - Date.now(), activeRoll.duration);
      }
    });
  }
  for (const event of ['pageshow','focus']) window.addEventListener(event, recoverAudio);
  doc.addEventListener('pointerdown', restoreAudio, true);
  doc.addEventListener('click', restoreAudio, true);
  doc.addEventListener('keydown', restoreAudio, true);
  soundButton.addEventListener('click', async () => {
    const enabled = !sound.preferences.enabled;
    sound.set({ enabled });

    syncSound();
    if (enabled && await sound.unlock() && activeRoll) {
      activeRoll.audible = true;
      if (!onSettings) sound.startRoll(activeRoll.endsAt - Date.now(), activeRoll.duration);
    } else if (!enabled) sound.stopRoll();
  });
  volume.addEventListener('input', () => sound.set({ volume: Number(volume.value) / 100 }));
  ticks.addEventListener('change', () => sound.set({ ticks: ticks.value }));
  const visibility = () => {
    if (doc.hidden) {
      hiddenCount++;
      sound.pause();
      if (activeRoll) {
        activeRoll.audible = false;
        animateActiveRoll();
      }
    } else {
      if (activeRoll) animateActiveRoll();
      else if (model) presentScene(model);
      recoverAudio();
    }
  };
  const motionChanged = () => { if (activeRoll) animateActiveRoll(); };
  const focusClosed = event => {
    if (activeRoll && event.target.matches?.('dialog.dice-focus')) animateActiveRoll();
  };
  doc.addEventListener('close', focusClosed, true);
  doc.addEventListener('visibilitychange', visibility);
  motionPreference.addEventListener?.('change', motionChanged);
  syncSound();
  updateControls();

  import('./dice-scene.js').then(({ createDiceScene }) => {
    if (disposed) return;
    scene = createDiceScene(stage, { scale:sceneScale(), onFrame: markFrame,
      onUnavailable: flat });
    scene.setDiceSet(root.dataset.diceSet,state?.finish);
    stage.dataset.diceScene = 'webgl';
    confirmed.replaceChildren();
    if (activeRoll) animateActiveRoll();
    else if (model) presentScene(model);
  }).catch(() => flat());

  function renderFlatRecap() {
    confirmed.replaceChildren(...recapFaces.map((face,index) => {
      const die = doc.createElement('span');
      die.className = 'dice-fallback-face';
      die.dataset.contributes = scoringMask?.[index] !== false;
      for (let pip = 0; pip < 9; pip++) {
        const dot = doc.createElement('span');
        if (FACE_PIPS[face].includes(pip)) dot.className = 'is-pip';
        die.append(dot);
      }
      return die;
    }));
  }

  function clearRecap(restore = true) {
    window.clearTimeout(confirmationTimer);
    if (!recapFaces) return;
    recapFaces = null;
    applyDiceSet(state?.diceSet);
    scoringMask = undefined;
    caption.hidden = true;
    confirmed.hidden = true;
    delete stage.dataset.confirming;
    if (restore && model && !activeRoll) presentScene(model);
  }

  return {
    render,
    settingsControls,
    openFocus: () => focusTray?.open(),
    closeFocus: () => focusTray?.close(),
    announceYahtzee: () => sound.playRecording('shout'),
    showConfirmedDice(faces, remainingMs = 1500, score) {
      clearRecap();
      if (activeRoll && remainingMs > 0 && recapSetting.checked) return false;
      if (!recapSetting.checked || disposed || activeRoll || remainingMs <= 0 || faces?.length !== 5 ||
          !faces.every(face => Number.isInteger(face) && face >= 1 && face <= 6)) return;
      recapFaces = faces.slice();
      applyDiceSet(score?.diceSet ?? state?.diceSet);
      scoringMask = score && scoringDice(faces,score);
      confirmed.setAttribute('aria-label', (score?.selected ? 'Selected dice: ' : 'Confirmed dice: ') + faces.join(', '));
      if (!scene) renderFlatRecap();
      caption.textContent = score ? score.label + ' · ' + (score.value === 0 ? 'Crossed out' :
        score.value + (score.value === 1 ? ' point' : ' points')) : '';
      caption.hidden = !score;
      confirmed.hidden = false;
      stage.dataset.confirming = 'true';
      presentScene(model);
      confirmationTimer = window.setTimeout(clearRecap, remainingMs);
      return true;
    },
    destroy() {
      disposed = true;
      window.clearTimeout(settingsTimer);
      disposePlacement?.();
      focusTray?.destroy();
      window.clearTimeout(fallbackTimer);
      window.clearTimeout(confirmationTimer);
      for (const event of ['pageshow','focus']) window.removeEventListener(event, recoverAudio);
      doc.removeEventListener('pointerdown', restoreAudio, true);
      doc.removeEventListener('click', restoreAudio, true);
      doc.removeEventListener('keydown', restoreAudio, true);
      sound.dispose();
      scene?.destroy();
      doc.removeEventListener('close', focusClosed, true);
      doc.removeEventListener('visibilitychange', visibility);
      motionPreference.removeEventListener?.('change', motionChanged);
      root.remove();
    },
  };
}
