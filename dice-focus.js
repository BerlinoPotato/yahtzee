import {FACE_PIPS, rollTiming} from './dice-model.js';
import {diceSetFor,dicePattern} from './js/dice-sets.mjs';

const idleFaces = [2,5,3,6,4];

export function mountDiceFocus(opener, {onThrow, onSelect, onSettings, onOpenerMenu} = {}) {
  const doc = opener.ownerDocument, win = doc.defaultView;
  const events = new AbortController();
  const listen = (el, type, handler, capture = false) =>
    el.addEventListener(type, handler, {capture, signal:events.signal});
  const motion = win.matchMedia('(prefers-reduced-motion: reduce)');
  const mobile = win.matchMedia('(max-width:720px), (any-pointer:coarse)');
  const tray = doc.createElement('dialog');
  tray.className = 'dice-focus';
  tray.setAttribute('aria-label','Dice tray');
  tray.innerHTML = '<div class="dice-focus-stage"></div><p class="dice-focus-caption" role="status"></p>' +
    '<button type="button" class="dice-focus-grip" title="Tap to roll. Drag to move. Hold for options." aria-expanded="false">Roll<small></small></button>' +
    '<div class="dice-focus-options" role="group" aria-label="Dice options" hidden><button type="button">Hide dice</button><button type="button">Reset button position</button></div>' +
    '<button type="button" class="dice-focus-dismiss">Back to scorecard</button>';
  const stage = tray.querySelector('.dice-focus-stage'), grip = tray.querySelector('.dice-focus-grip');
  const caption = tray.querySelector('.dice-focus-caption'), menu = tray.querySelector('.dice-focus-options');
  const remaining = grip.querySelector('small');
  const playerLabel = doc.createElement('small');
  if (onSettings) {
    tray.classList.add('offline-dice-focus');
    grip.classList.add('solo-roll');
    remaining.className = 'rail-rolls';
    playerLabel.className = 'roll-player';
    grip.replaceChildren(remaining,playerLabel);
    grip.title = 'Tap to roll. Drag to move. Hold for Settings.';
    grip.setAttribute('aria-haspopup', 'dialog');
    opener.classList.add('offline-dice-opener');
  }
  opener.setAttribute('aria-haspopup','dialog');
  opener.hidden = true;
  let state, scene, requestedScene = false, sceneGeneration = 0, lastPose, lastRoll, placement;
  let gesture, swipe, holdTimer, suppressTap, swipeUntil = 0;
  let groupPress, groupMoved, groupX = 0, groupY = 0, focusScale = .9;
  let autoOpened = false, autoTimer;
  const available = next => next?.active || Boolean(onSettings && next?.focusAvailable);
  try {
    const saved = JSON.parse(win.localStorage.getItem('dice-focus.controls'));
    if (Array.isArray(saved) && saved.length === 2 && saved.every(Number.isFinite)) placement = saved;
  } catch { /* Position storage is optional. */ }

  function closeMenu() { menu.hidden = true; grip.setAttribute('aria-expanded','false'); }
  function cancelGesture() {
    win.clearTimeout(holdTimer);
    gesture = null;
    swipe = null;
  }
  function close() {
    cancelGesture();
    groupPress = null;
    win.clearTimeout(autoTimer);
    autoOpened = false;
    closeMenu();
    if (stage.dataset.idle) {
      delete stage.dataset.idle;
      lastPose = null;
      scene?.show([],[]);
    }
    if (tray.open) tray.close();
  }
  const limits = () => [tray.clientWidth - grip.offsetWidth - 8,tray.querySelector('.dice-focus-dismiss').offsetTop - grip.offsetHeight - 8];
  function place(x,y) {
    const [right,bottom] = limits();
    grip.style.left = Math.max(8,Math.min(right,x)) + 'px';
    grip.style.top = Math.max(8,Math.min(bottom,y)) + 'px';
  }
  function restore() {
    if (!tray.open) return;
    const [right,bottom] = limits();
    if (placement) place(8+placement[0]*(right-8),8+placement[1]*(bottom-8));
    else place(right,(tray.clientHeight + stage.offsetHeight)/2 + 8);
  }
  function save() {
    const [right,bottom] = limits();
    placement = [(grip.offsetLeft-8)/Math.max(1,right-8),(grip.offsetTop-8)/Math.max(1,bottom-8)];
    try { win.localStorage.setItem('dice-focus.controls',JSON.stringify(placement)); } catch {}
  }
  function openMenu() {
    win.clearTimeout(holdTimer);
    if (onSettings && suppressTap) return;
    suppressTap = true;
    if (onSettings) { onSettings(); return; }
    menu.hidden = false;
    grip.setAttribute('aria-expanded','true');
    menu.style.left = Math.max(8,Math.min(grip.offsetLeft,tray.clientWidth-menu.offsetWidth-8))+'px';
    const above = grip.offsetTop-menu.offsetHeight-6;
    menu.style.top = (above>=8 ? above : grip.offsetTop+grip.offsetHeight+6)+'px';
    menu.firstElementChild.focus({preventScroll:true});
  }
  listen(grip,'contextmenu',event=>{event.preventDefault(); openMenu();});
  listen(grip,'pointerdown',event=>{
    if (!event.isPrimary || event.button !== 0) return;
    suppressTap = false;
    gesture = {id:event.pointerId,x:event.clientX,y:event.clientY,left:grip.offsetLeft,top:grip.offsetTop};
    grip.setPointerCapture(event.pointerId);
    holdTimer = win.setTimeout(openMenu,500);
  });
  listen(grip,'pointermove',event=>{
    if (gesture?.id !== event.pointerId || !menu.hidden) return;
    const dx = event.clientX-gesture.x, dy = event.clientY-gesture.y;
    if (!gesture.moved && Math.hypot(dx,dy)<7) return;
    win.clearTimeout(holdTimer);
    gesture.moved = suppressTap = true;
    place(gesture.left+dx,gesture.top+dy);
  });
  listen(grip,'pointercancel',()=>{suppressTap = true; cancelGesture(); restore();});
  listen(grip,'lostpointercapture',()=>{
    win.clearTimeout(holdTimer);
    if (gesture?.moved) save();
    gesture = null;
  });
  listen(grip,'keydown',event=>{
    if (event.key === 'ContextMenu' || event.shiftKey && event.key === 'F10') {
      event.preventDefault(); suppressTap = false; openMenu(); return;
    }
    const move = {ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,-12],ArrowDown:[0,12]}[event.key];
    if (move) { event.preventDefault(); place(grip.offsetLeft+move[0],grip.offsetTop+move[1]); save(); }
  });
  listen(grip,'click',event=>{
    if (event.detail && suppressTap) return;
    if (!menu.hidden) { closeMenu(); return; }
    if (state?.active && state.canRoll && Date.now() >= (state.settlesAt || 0)) onThrow?.();
  });
  listen(menu.firstElementChild,'click',close);
  listen(tray.querySelector('.dice-focus-dismiss'),'click',close);
  listen(menu.lastElementChild,'click',()=>{
    placement = null;
    try { win.localStorage.removeItem('dice-focus.controls'); } catch {}
    restore(); closeMenu(); grip.focus();
  });
  listen(tray,'cancel',event=>{
    event.preventDefault();
    if (menu.hidden) close(); else { closeMenu(); grip.focus(); }
  });
  listen(tray,'click',event=>{
    if (!menu.hidden && !menu.contains(event.target) && event.target !== grip) {
      event.stopImmediatePropagation(); closeMenu(); grip.focus();
    }
  },true);
  listen(tray,'pointerdown',event=>{
    if (onSettings) return;
    if (event.isPrimary && menu.hidden && !event.target.closest('.dice-focus-grip,.dice-focus-options,.dice-focus-dismiss'))
      swipe = {id:event.pointerId,x:event.clientX,y:event.clientY};
  });
  listen(win,'pointercancel',()=>{swipe = null;});
  listen(win,'pointerup',event=>{
    if (swipe?.id !== event.pointerId) return;
    const dx = Math.abs(event.clientX-swipe.x), dy = swipe.y-event.clientY;
    swipe = null;
    if (dy > 50 && dy > dx*1.5) { swipeUntil = Date.now()+250; close(); }
  });
  listen(win,'pointerdown',()=>{ swipeUntil = 0; },true);
  listen(win,'click',event=>{
    if (swipeUntil && event.detail && Date.now()<swipeUntil) {
      swipeUntil = 0; event.preventDefault(); event.stopImmediatePropagation();
    }
  },true);

  function moveGroup(x, y) {
    const maxX = Math.max(0,(tray.clientWidth-stage.offsetWidth*focusScale)/2);
    const maxY = Math.max(0,(tray.clientHeight-stage.offsetHeight*focusScale)/2);
    groupX = Math.max(-maxX,Math.min(maxX,x));
    groupY = Math.max(-maxY,Math.min(maxY,y));
    stage.style.setProperty('--group-x',groupX+'px');
    stage.style.setProperty('--group-y',groupY+'px');
  }
  if (onSettings) {
    stage.tabIndex = 0;
    stage.setAttribute('role','group');
    stage.setAttribute('aria-label','Dice. Use arrow keys to move the group.');
    listen(stage,'pointerdown',event=>{
      if (!event.isPrimary || event.button !== 0) return;
      groupMoved = false;
      groupPress = {id:event.pointerId,x:event.clientX,y:event.clientY,left:groupX,top:groupY,gripLeft:grip.offsetLeft,gripTop:grip.offsetTop};
    });
    listen(win,'pointermove',event=>{
      if (event.pointerId !== groupPress?.id) return;
      const dx = event.clientX-groupPress.x, dy = event.clientY-groupPress.y;
      if (!groupMoved && Math.hypot(dx,dy)<7) return;
      groupMoved = true;
      moveGroup(groupPress.left+dx,groupPress.top+dy);
      place(groupPress.gripLeft+groupX-groupPress.left,groupPress.gripTop+groupY-groupPress.top);
    });
    listen(win,'pointerup',event=>{ if (event.pointerId === groupPress?.id) { if (groupMoved) save(); groupPress = null; } });
    listen(win,'pointercancel',event=>{
      if (event.pointerId !== groupPress?.id) return;
      moveGroup(groupPress.left,groupPress.top);
      place(groupPress.gripLeft,groupPress.gripTop);
      groupPress = null;
      groupMoved = true;
    });
    listen(stage,'keydown',event=>{
      const move = {ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,-12],ArrowDown:[0,12]}[event.key];
      if (move) {
        event.preventDefault();
        const startX = groupX, startY = groupY;
        moveGroup(startX+move[0],startY+move[1]);
        place(grip.offsetLeft+groupX-startX,grip.offsetTop+groupY-startY);
        save();
      }
    });
  }

  const dice = Array.from({length:5},(_,index)=>{
    const die = doc.createElement('button');
    die.type = 'button'; die.className = 'dice-focus-die';
    die.style.setProperty('--slot',[18,50,82,32,68][index]+'%');
    die.style.setProperty('--rest-y',[30,25,34,70,76][index]+'%');
    const face = doc.createElement('span');
    face.className = 'dice-focus-face';
    for (let n=0;n<9;n++) face.append(doc.createElement('i'));
    const check = doc.createElement('span');
    check.className = 'dice-held-check'; check.setAttribute('aria-hidden','true');
    die.append(face,check); stage.append(die);
    listen(die,'click',event=>{
      if (event.detail && groupMoved) return;
      if (state?.active && state.canHold && Date.now() >= (state.settlesAt || 0)) onSelect?.(index);
    });
    return die;
  });

  let timedRoll;
  function paint() {
    if (!tray.open || !state) return;
    const faces = state.dice || [], held = state.held || [];
    const idle = !faces.length && !state.rollId && state.rollsRemaining === 3;
    if (idle) stage.dataset.idle = 'true'; else delete stage.dataset.idle;
    const moving = Date.now() < (state.settlesAt || 0);
    if (state.rollId !== timedRoll) {
      timedRoll = state.rollId;
      const timing = rollTiming(state);
      stage.style.setProperty('--focus-throw-duration',timing.duration+'ms');
      stage.style.setProperty('--focus-throw-delay',-timing.elapsed+'ms');
    }
    const theme = diceSetFor(state.diceSet);
    if (state.finish) {
      stage.dataset.dotStyle=state.finish.dotStyle;
      stage.style.setProperty('--lamp-x',50+state.finish.light*3+'%');
    }
    stage.style.setProperty('--focus-body',theme.body);
    stage.style.setProperty('--focus-pip',theme.pip);
    if (onSettings) {
      stage.style.setProperty('--focus-pattern',dicePattern(theme));
      focusScale = Math.max(10,Math.min(100,Number(state.focusSize) || 90))/100;
      stage.style.setProperty('--group-scale',focusScale);
      moveGroup(groupX,groupY);
    }
    for (const [index,die] of dice.entries()) {
      const value = idle ? idleFaces[index] : faces[index];
      if (idle) {
        die.setAttribute('aria-hidden','true');
        delete die.dataset.face;
      } else die.removeAttribute('aria-hidden');
      die.hidden = !value;
      if (!value) continue;
      const unsettled = moving && !held[index];
      die.disabled = idle || !state.canHold || moving || Boolean(onSettings && !state.active);
      die.dataset.moving = unsettled;
      if (idle) {
        die.removeAttribute('aria-label');
        die.removeAttribute('aria-pressed');
      } else {
        die.setAttribute('aria-label',unsettled ? 'Die '+(index+1)+' is rolling' :
          (held[index]?'Release':'Hold')+' die '+(index+1)+', '+value);
        die.setAttribute('aria-pressed',String(Boolean(held[index])));
      }
      const face = die.firstElementChild;
      const visual = idle ? 'idleFace' : 'value';
      delete face.dataset[idle ? 'value' : 'idleFace'];
      if (face.dataset[visual] !== String(value)) {
        face.dataset[visual] = value;
        Array.from(face.children).forEach((pip,n)=>pip.classList.toggle('is-pip',FACE_PIPS[value]?.includes(n)));
      }
    }
    const rolls = state.rollsRemaining;
    if (onSettings) {
      playerLabel.textContent = state.activeName || '';
      remaining.textContent = String(rolls);
      grip.toggleAttribute('data-empty',rolls === 0);
      grip.setAttribute('aria-label',['Roll dice',state.activeName,
        rolls + (rolls === 1 ? ' roll left' : ' rolls left')].filter(Boolean).join(', '));
    } else {
      grip.setAttribute('aria-disabled',String(!state.canRoll || moving));
      grip.setAttribute('aria-label','Roll dice, '+rolls+' left');
      remaining.textContent = rolls+' left';
    }
    caption.hidden = Boolean(onSettings);
    caption.textContent = moving ? 'Rolling dice…' : !faces.length ? 'Roll to begin your turn' :
      onSettings ? '' : state.rollsRemaining ? 'Tap dice to keep · Swipe up to score' : 'Swipe up to choose a score';
    if (!scene) return;
    const key = [state.turnId,state.rollId,faces.join(),held.join(),state.diceSet,state.finish?.dotStyle,state.finish?.light,idle].join('/');
    if (key === lastPose) return;
    lastPose = key;
    const newRoll = state.rollId && state.rollId !== lastRoll;
    lastRoll = state.rollId;
    scene.setDiceSet(state.diceSet,state.finish);
    if (idle) {
      scene.showIdle(idleFaces,!motion.matches);
      return;
    }
    const timing = rollTiming(state);
    if (timing.duration === 0) timing.duration = 900;
    const roll = newRoll ? faces.flatMap((_,i)=>held[i] ? [] : [i]) : [];
    // Reconstruct completed landings when reopening or joining a turn late.
    if (motion.matches || !moving) timing.elapsed = timing.duration;
    try { scene.show(faces,held,{roll,seed:state.rollId,timing}); }
    catch { flat(); }
  }

  function flat() {
    scene?.destroy(); scene = null;
    stage.dataset.scene = 'flat';
    for (const die of dice) { die.style.removeProperty('left'); die.style.removeProperty('top'); delete die.dataset.face; }
  }
  function open() {
    if (!available(state) || (!mobile.matches && !onSettings) || tray.open) return;
    if (!tray.isConnected) doc.body.append(tray);
    if (onSettings) tray.show(); else tray.showModal();
    restore(); paint(); grip.focus({preventScroll:true});
    if (requestedScene) return;
    requestedScene = true;
    const generation = sceneGeneration;
    import('./dice-scene.js').then(({createDiceScene})=>{
      if (generation !== sceneGeneration) return;
      if (events.signal.aborted || !tray.open) { requestedScene = false; return; }
      scene = createDiceScene(stage,{focus:true,onUnavailable:flat,onFrame:points=>{
        points.forEach((point,index)=>{
          if (!point) return;
          const die = dice[index];
          die.style.left = point.x+'px'; die.style.top = point.y+'px';
          die.style.setProperty('--hit',point.hitSize+'px');
          if (point.phase !== 'idle') die.dataset.face = point.face;
        });
      }});
      stage.dataset.scene = 'webgl'; paint();
    }).catch(()=>{ if (generation === sceneGeneration && !events.signal.aborted) flat(); });
  }
  // Some touch browsers omit click on the first tap after a modal swipe.
  // Open on a completed finger tap as well. open() is idempotent for the
  // following compatibility click, and keyboard activation still uses click.
  const positionKey = 'yahtzee.offline.showDicePosition';
  let openerPosition, openerPress, openerDragged, openerHeld, openerTimer;
  function showOpenerMenu() {
    win.clearTimeout(openerTimer);
    if (openerHeld || openerDragged) return;
    openerHeld = true;
    onOpenerMenu(opener);
  }
  if (onOpenerMenu) {
    opener.title = 'Show dice. Drag to move. Hold for options.';
    opener.setAttribute('aria-description','Hold for options or press Shift F10. Use arrow keys to move.');
    listen(opener,'contextmenu',event=>{event.preventDefault(); if (!openerPress) openerHeld = openerDragged = false; showOpenerMenu();});
    listen(opener,'keydown',event=>{
      if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
        event.preventDefault(); openerHeld = openerDragged = false; showOpenerMenu(); return;
      }
      const move = {ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,-12],ArrowDown:[0,12]}[event.key];
      if (move) {
        event.preventDefault();
        const rect = opener.getBoundingClientRect();
        openerPosition = placeOpener(rect.left+move[0],rect.top+move[1]);
        saveOpener();
      }
    });
  }
  function saveOpener() {
    try { win.localStorage.setItem(positionKey,JSON.stringify(openerPosition)); } catch {}
  }
  if (onSettings) {
    try {
      const saved = JSON.parse(win.localStorage.getItem(positionKey));
      if (Array.isArray(saved) && saved.length === 2 && saved.every(Number.isFinite)) openerPosition = saved;
    } catch { /* Optional storage. */ }
  }
  function placeOpener(x,y) {
    const left = Math.max(0,Math.min(x,doc.documentElement.clientWidth-opener.offsetWidth));
    const top = Math.max(0,Math.min(y,win.innerHeight-opener.offsetHeight));
    Object.assign(opener.style,{left:left+'px',top:top+'px',right:'auto',bottom:'auto'});
    return [left,top];
  }
  function restoreOpener() {
    if (openerPosition && !opener.hidden) placeOpener(...openerPosition);
  }
  listen(opener,'pointerdown',event=>{
    if (!event.isPrimary || event.button !== 0) return;
    openerHeld = openerDragged = false;
    if (onOpenerMenu) openerTimer = win.setTimeout(showOpenerMenu,500);
    const rect = opener.getBoundingClientRect();
    openerPress = {id:event.pointerId,x:event.clientX,y:event.clientY,left:rect.left,top:rect.top};
    if (onSettings) opener.setPointerCapture(event.pointerId);
  });
  listen(opener,'pointermove',event=>{
    if (!onSettings || openerPress?.id !== event.pointerId) return;
    const dx = event.clientX-openerPress.x, dy = event.clientY-openerPress.y;
    if (!openerDragged && Math.hypot(dx,dy)<8) return;
    if (openerHeld) return;
    win.clearTimeout(openerTimer);
    openerDragged = true;
    placeOpener(openerPress.left+dx,openerPress.top+dy);
  });
  listen(opener,'pointercancel',()=>{
    win.clearTimeout(openerTimer);
    if (onSettings && openerDragged && openerPress) placeOpener(openerPress.left,openerPress.top);
    openerPress = null;
  });
  listen(opener,'pointerup',event=>{
    win.clearTimeout(openerTimer);
    const start = openerPress;
    openerPress = null;
    if (start?.id !== event.pointerId) return;
    if (openerDragged) {
      openerPosition = [opener.offsetLeft,opener.offsetTop];
      saveOpener();
    } else if (!openerHeld && event.pointerType === 'touch' && Math.hypot(event.clientX-start.x,event.clientY-start.y)<8) open();
  });
  listen(opener,'click',event=>{ if ((!openerDragged && !openerHeld) || !event.detail) open(); });
  listen(doc,'visibilitychange',()=>{if (doc.hidden && (!onSettings || autoOpened)) close();});
  listen(win,'resize',()=>{restoreOpener(); if (!mobile.matches && !onSettings) close(); else if (tray.open) { closeMenu(); restore(); if (onSettings) moveGroup(groupX,groupY); }});
  listen(motion,'change',()=>{ lastPose = lastRoll = null; paint(); });
  return {
    open, close,
    render(next) {
      const newRoll = next.rollId && next.rollId !== state?.rollId;
      const changedTurn = state && state.turnId !== next.turnId;
      if (!available(next) || (changedTurn && (!onSettings || autoOpened))) close();
      if (changedTurn && !tray.open) {
        sceneGeneration++;
        scene?.destroy(); scene = null; requestedScene = false;
        lastPose = lastRoll = null; flat();
      }
      state = next;
      opener.hidden = !available(next);
      if (onSettings && next.autoFocus && available(next) && newRoll && next.settlesAt > Date.now() && !doc.hidden) {
        if (!tray.open) { groupX = groupY = 0; open(); autoOpened = true; }
        if (autoOpened) {
          win.clearTimeout(autoTimer);
          autoTimer = win.setTimeout(close,Math.max(0,next.settlesAt-Date.now()));
        }
      }
      if (!openerPress) restoreOpener();
      paint();
    },
    destroy() { win.clearTimeout(openerTimer); close(); events.abort(); scene?.destroy(); tray.remove(); opener.hidden = true; }
  };
}
