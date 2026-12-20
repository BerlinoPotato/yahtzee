// Use public game and seat identifiers only. Neither player links nor names are stored.
export function turnKey({game,slot,role,live,mode}) {
  if (!live || role!=='player' || slot==null || !game?.id || game.solo || game.status!=='playing') return null;
  const prefix=[mode,game.id,slot].join('/');
  if (mode==='physical') {
    return game.ruleset==='column13' && game.activeSlot!=null && String(game.activeSlot)===String(slot)
      ? prefix+'/'+game.round+'/'+game.ordinal : null;
  }
  const t=game.turn;
  return t?.id && !t.rolls && String(t.slot)===String(slot) ? prefix+'/'+t.id : null;
}

let pending,dialog,retry;
const seen=new Set();
export function clearTurn(){
  clearTimeout(retry);
  pending=null;
  dialog?.close();
  dialog?.remove();
  dialog=null;
}

export function syncTurn(cue){
  const key=cue && turnKey(cue);
  if(!key || document.hidden)return clearTurn();
  if(pending===key)return;
  clearTurn();
  if(seen.has(key))return;
  pending=key;
  const storageKey='yahtzee.turn.'+[cue.mode,cue.game.id,cue.slot].join('/');
  function offer(){
    if(pending!==key || document.hidden || !cue.valid())return;
    if(document.querySelector('dialog[open]')){
      retry=setTimeout(offer,200);
      return;
    }
    function present(){
      if(pending!==key || document.hidden || !cue.valid())return;
      try{if(localStorage.getItem(storageKey)===key)return;}catch{/* memory only */}
      const physical=cue.mode==='physical';
      const d=document.createElement('dialog');
      dialog=d;
      d.className='turn-badge';
      d.setAttribute('aria-labelledby','turn-cue turn-name');
      d.innerHTML='<div id="turn-cue">It’s your turn</div><h2 id="turn-name" translate="no"></h2>'+
        (physical?'<p>Roll your physical dice, then enter your score.</p><button data-dismiss>Got it</button>':
        '<button data-first-roll>Roll dice</button><button data-dismiss>View scorecard</button>');
      d.querySelector('h2').textContent=cue.name;
      d.oncancel=e=>{e.preventDefault();clearTurn();};
      d.onclick=e=>{
        const b=e.target.closest('button');
        if(!b || dialog!==d)return;
        const roll=b.hasAttribute('data-first-roll') && !document.hidden && navigator.onLine && cue.valid();
        clearTurn();
        if(roll)cue.roll();
      };
      document.body.append(d);
      d.showModal();
      seen.add(key);
      try{localStorage.setItem(storageKey,key);}catch{/* memory only */}
    }
    if(navigator.locks)navigator.locks.request(storageKey,present).catch(()=>{if(!dialog)present();});
    else present();
  }
  offer();
}
