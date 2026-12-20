export function mountTeamPlacement(root,options) {
  return createOfflinePlacement(root.ownerDocument,true)(root,options);
}
const corners = ['top-left','top-right','bottom-left','bottom-right'];
const steps = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};

export function createOfflinePlacement(doc,team=false) {
  const placementKey=team?'yahtzee.together.placement':'yahtzee.offline.placement';
  const railSelector=team?'.team-dice-row':'#offline-rail';
  const lifecycle=new AbortController();
  const win = doc.defaultView, picker = team?doc.querySelector('[data-roll-position]'):doc.getElementById('offline-roll-position');
  let storage, restoreButton;
  let dock='top', corner='', side='right', point;
  try {
    storage = win.localStorage;
    const saved = JSON.parse(storage.getItem(placementKey)) || {};
    dock = saved.dock === 'bottom' ? 'bottom' : 'top';
    if (saved.dock || storage.getItem('yahtzee.rollSide') === 'left') side='';
    if (saved.side==='left' || saved.side==='right') side=saved.side;
    if (corners.includes(saved.corner)) corner = saved.corner;
    else if (!saved.dock && storage.getItem('yahtzee.rollSide') === 'left') corner = 'top-left';
    if (Array.isArray(saved.point) && saved.point.length===2 && saved.point.every(Number.isFinite)) {
      point=saved.point;
    }
  } catch { /* Use default placement if storage is unavailable. */ }
  function save() {
    try { storage?.setItem(placementKey,JSON.stringify({dock,corner,side,point})); } catch { /* Session only. */ }
  }
  function updateDock() {
    doc.body.dataset.dock=dock;
    for (const control of doc.querySelectorAll('#offline-settings button[data-dock]')) {
      control.setAttribute('aria-pressed',String(dock===control.dataset.dock));
    }
  }
  if(!team)updateDock();
  const pickerValue = ()=>side ? 'tray-'+side : corner;
  picker.value = pickerValue();
  if(!team)doc.getElementById('offline-settings').addEventListener('click',event=>{
    const next=event.target.closest('button[data-dock]')?.dataset.dock;
    if (next==='top' || next==='bottom') { dock=next; updateDock(); restoreButton?.(); save(); }
  });
  (team?doc:picker).addEventListener('change',event=>{
    if(team && !event.target.matches('[data-roll-position],[data-tray-position]'))return;
    if(team)dock=doc.documentElement.dataset.togetherDock||'top';
    if(team && event.target.matches('[data-tray-position]')){restoreButton?.();return;}
    const value=event.target.value;
    const rect=doc.querySelector(railSelector+' .dice-throw-right')?.getBoundingClientRect();
    const tray=doc.querySelector(railSelector+' .dice-play-area')?.getBoundingClientRect();
    point=!value && rect && tray ? [rect.left,dock==='top' ? tray.bottom+6 : tray.top-rect.height-6] : undefined;
    side=value==='tray-left' ? 'left' : value==='tray-right' ? 'right' : '';
    corner=corners.includes(value) ? value : '';
    restoreButton?.(); save();
  },{signal:lifecycle.signal});

  return (root,{onSettings}) => {
    const rail = team?root:root.closest(railSelector);
    const area = root.querySelector('.dice-play-area');
    const button = root.querySelector('.dice-throw-right');
    const opener = root.querySelector('.offline-dice-opener');
    const events = new AbortController();
    const listen = (target,type,fn,capture=false) =>
      target?.addEventListener(type,fn,{signal:events.signal,capture});
    function syncRailHeight() {
      if(!team)doc.body.style.setProperty('--tray-space',rail.offsetHeight+'px');
    }
    function position(x,y) {
      const style=win.getComputedStyle(button);
      const inset = edge=>parseFloat(style.getPropertyValue('--safe-'+edge)) || 0;
      const clamp = (value,min,max)=>Math.max(min+2,Math.min(value,max-2));
      const next = [
        clamp(x,inset('left'),doc.documentElement.clientWidth-button.offsetWidth-inset('right')),
        clamp(y,inset('top'),win.innerHeight-button.offsetHeight-inset('bottom'))
      ];
      button.style.left=next[0]+'px';
      button.style.top=next[1]+'px';
      return next;
    }
    let press, holdTimer, suppressClick=false;
    function slotAt([left,top]) {
      const rect=area.getBoundingClientRect();
      const x=left+button.offsetWidth/2, y=top+button.offsetHeight/2;
      if (!rect.width || !rect.height || x<rect.left || x>rect.right || y<rect.top || y>rect.bottom) return '';
      return x<rect.left+rect.width/2 ? 'left' : 'right';
    }
    function restore() {
      if (press?.moved) return;
      if(team) dock=doc.documentElement.dataset.togetherDock||'top';
      button.dataset.corner=corner;
      button.toggleAttribute('data-snapped',Boolean(side));
      button.style.removeProperty('left');
      button.style.removeProperty('top');
      let occupied=side;
      if (!side) {
        if (point && !corner) position(...point);
        const rect=button.getBoundingClientRect();
        occupied=slotAt([rect.left,rect.top]);
        if (occupied && !corner) {
          side=occupied; point=undefined;
          button.style.removeProperty('left');
          button.style.removeProperty('top');
          button.setAttribute('data-snapped','');
          save();
        }
      }
      area.dataset.slot=occupied;
      const control=team?doc.querySelector('[data-roll-position]'):picker;
      if(control)control.value=pickerValue();
    }
    restoreButton=restore;
    restore();
    const observer = new ResizeObserver(()=>{ syncRailHeight(); restore(); });
    observer.observe(rail);
    listen(win,'resize',restore);
    button.title='Drag to move. Hold for Settings.';
    button.setAttribute('aria-description','Use arrow keys to move. Hold or press Shift F10 for Settings and Roll button positions.');
    function openSettings() {
      win.clearTimeout(holdTimer);
      if (suppressClick) return;
      suppressClick=true;
      onSettings();
    }
    listen(button,'pointerdown',event=>{
      if (!event.isPrimary || event.button!==0) return;
      const rect=button.getBoundingClientRect();
      suppressClick=false;
      press={id:event.pointerId,x:event.clientX,y:event.clientY,left:rect.left,top:rect.top};
      holdTimer=win.setTimeout(openSettings,500);
      button.setPointerCapture(event.pointerId);
    });
    function move(event) {
      if (event.pointerId!==press?.id || (suppressClick && !press.moved)) return;
      const dx=event.clientX-press.x, dy=event.clientY-press.y;
      if (!press.moved && Math.hypot(dx,dy)<10) return;
      win.clearTimeout(holdTimer);
      press.moved=suppressClick=true;
      button.removeAttribute('data-snapped');
      press.point=position(press.left+dx,press.top+dy);
      area.dataset.slot=slotAt(press.point);
    }
    listen(button,'pointermove',move);
    listen(button,'pointerup',event=>{
      if (event.pointerId!==press?.id) return;
      move(event);
      win.clearTimeout(holdTimer);
      const dropPoint=press.point;
      press=null;
      if (dropPoint) {
        side=slotAt(dropPoint); corner=''; point=side ? undefined : dropPoint;
        restore(); save();
      }
    });
    function cancel(event) {
      if (event.pointerId!==press?.id) return;
      win.clearTimeout(holdTimer);
      press=null;
      suppressClick=true;
      restore();
    }
    listen(button,'pointercancel',cancel);
    listen(button,'lostpointercapture',cancel);
    listen(button,'contextmenu',event=>{
      event.preventDefault();
      if (!press) suppressClick=false;
      openSettings();
    });
    listen(button,'click',event=>{
      if (suppressClick && event.detail) { event.preventDefault(); event.stopImmediatePropagation(); }
    },true);
    listen(button,'keydown',event=>{
      if (event.key==='ContextMenu' || event.shiftKey && event.key==='F10') {
        event.preventDefault(); onSettings(); return;
      }
      const step=steps[event.key];
      if (!step) return;
      event.preventDefault();
      const rect=button.getBoundingClientRect(), amount=event.shiftKey?40:12;
      const tray=area.getBoundingClientRect();
      if (side && step[0]) {
        side=step[0]<0 ? 'left' : 'right';
      } else {
        let y=rect.top+step[1]*amount;
        if (side) y=step[1]<0 ? tray.top-rect.height-amount : tray.bottom+amount;
        side=''; corner=''; point=[rect.left+step[0]*amount,y];
      }
      restore(); save();
    });

    let revealTimer;
    function reveal() {
      root.setAttribute('data-reveal','');
      win.clearTimeout(revealTimer);
      revealTimer=win.setTimeout(()=>root.removeAttribute('data-reveal'),2400);
    }
    if(!team) listen(doc,'pointerdown',event=>{
      root.removeAttribute('data-keyboard');
      const row=event.target.closest('#offline-card tbody tr');
      if (opener?.contains(event.target) || row && [...doc.querySelectorAll('#offline-card tbody tr')].slice(-4).includes(row)) reveal();
    },true);
    listen(doc,'keydown',event=>{
      root.setAttribute('data-keyboard','');
      if (event.target===opener) reveal();
    },true);
    listen(opener,'focus',()=>{if (opener.matches(':focus-visible')) reveal();});
    return () => {
      events.abort();
      observer.disconnect();
      win.clearTimeout(holdTimer);
      win.clearTimeout(revealTimer);
      restoreButton=undefined;
      if(team)lifecycle.abort();
      if(!team)doc.body.style.removeProperty('--tray-space');
    };
  };
}
