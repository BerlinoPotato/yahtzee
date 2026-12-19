import {escape as html} from './js/html.js';
import {scoreOptions,scoreTotals,scoresForRound,gameTotals} from './js/dice-scoring.mjs';
import {offlineDiceSetId} from './js/dice-sets.mjs';
import {scoringDice} from './dice-model.js';
import {createDiceAudio} from './dice-audio.js';
import {CATEGORIES} from './views.js';

export function scorePreview(game,player,category) {
  const hand = game.turn.dice;
  const scores = scoresForRound(game,player.scores);
  const option = scoreOptions(hand,scores).find(o=>o.category===category);
  if (!option) return null;
  const mask = scoringDice(hand,option);
  const sorted = hand.map((face,i)=>({face,counts:mask[i]}))
    .sort((a,b)=>Number(b.counts)-Number(a.counts)||a.face-b.face);
  const before = scoreTotals(scores), after = scoreTotals([...scores,option]);
  return {value:option.value,dice:sorted.map(d=>d.face),used:mask.filter(Boolean).length,
    previous:before.grand,total:after.grand,upper:after.upperBonus-before.upperBonus,
    subtotal:after.upper,extra:after.extra-before.extra,yahtzee:new Set(hand).size===1};
}

export function resultRows(game,round,finished) {
  return game.players.map(p=>{
    const through = r=>gameTotals(game,p.scores.filter(s=>s.round<=r)).grand;
    const total=through(round), points=total-through(round-1);
    return {id:p.id,name:p.name||'Player '+(Number(p.id)+1),total,points,rankScore:finished?total:points};
  }).sort((a,b)=>b.rankScore-a.rankScore);
}

function solid(n,muted=false){
const side=[null,[3,5],[3,1],[5,1],[2,1],[4,1],[4,5]][n||1];
const faces3=[n,side[0],7-side[1],side[1],7-side[0],7-(n||1)];
const angles=[[0,0],[0,90],[90,0],[-90,0],[0,-90],[0,180]];
return '<span class="solid '+(muted?'muted':'')+'" data-face="'+(n||0)+'" role="img" aria-label="'+(n||'Unrolled')+(muted?', excluded':'')+'"><span class="block">'+faces3.map((v,i)=>'<span class="face" style="transform:rotateX('+angles[i][0]+'deg) rotateY('+angles[i][1]+'deg) translateZ(calc(var(--edge) / 2))">'+(v?['','5','19','159','1379','13579','134679'][v].split('').map(k=>'<i style="grid-area:'+Math.ceil(k/3)+'/'+(1+(k-1)%3)+'"></i>').join(''):'<em>?</em>')+'</span>').join('')+'</span></span>'
}

const key='yahtzee.confirm.position';
function movable(panel,row) {
  const grip=panel.querySelector('h2');
  let pos, start;
  try {pos=JSON.parse(localStorage.getItem(key))} catch {}
  function place(x,y){
    const clamp=(v,max)=>Math.max(6,Math.min(max-6,v));
    panel.style.left=clamp(x,innerWidth-panel.offsetWidth)+'px';
    panel.style.top=clamp(y,innerHeight-panel.offsetHeight)+'px';
  }
  function restore(){
    const middle=(innerWidth-panel.offsetWidth)/2;
    const bounds=row?.getBoundingClientRect();
    if(pos?.auto&&bounds)place(middle,bounds.top<innerHeight/2?bounds.bottom+12:bounds.top-panel.offsetHeight-12);
    else if(Number.isFinite(pos?.x)&&Number.isFinite(pos?.y))place(pos.x,pos.y);
    else place(middle,(innerHeight-panel.offsetHeight)/2);
  }
  function save(next){
    pos=next;
    try{localStorage.setItem(key,JSON.stringify(pos))}catch{}
  }
  function remember(){save({x:panel.offsetLeft,y:panel.offsetTop})}
  grip.onpointerdown=e=>{
    if(e.button!==0||!e.isPrimary)return;
    start={x:e.clientX-panel.offsetLeft,y:e.clientY-panel.offsetTop};
    grip.setPointerCapture(e.pointerId);
  };
  grip.onpointermove=e=>{if(start&&grip.hasPointerCapture(e.pointerId))place(e.clientX-start.x,e.clientY-start.y)};
  grip.onlostpointercapture=()=>{if(start)remember();start=null};
  grip.onkeydown=e=>{
    const delta={ArrowUp:[0,-12],ArrowDown:[0,12],ArrowLeft:[-12,0],ArrowRight:[12,0]}[e.key];
    if(delta){e.preventDefault();place(panel.offsetLeft+delta[0],panel.offsetTop+delta[1]);remember()}
  };
  panel.querySelector('[data-center]').onclick=()=>{save(null);restore()};
  panel.querySelector('[data-auto]').onclick=()=>{save({auto:true});restore()};
  restore();
  window.addEventListener('resize',restore);
  return ()=>window.removeEventListener('resize',restore);
}

export function createRoundUI(){
  let storage;
  try {storage=localStorage} catch {}
  const sound=createDiceAudio({storage});
  const unlock=()=>sound.unlock();
  const events=new AbortController();
  for(const event of ['pointerdown','keydown'])document.addEventListener(event,unlock,{capture:true,signal:events.signal});
  function play(cue){
    try{const prefs=JSON.parse(storage?.getItem('yahtzee.live.audio'));if(prefs)sound.set(prefs)}catch{}
    return sound.play(cue);
  }
  let confirmation,opening,results,resultSound;
  function dialog(kind,title){
    const d=document.createElement('dialog');
    d.className='round-layer '+kind;
    d.setAttribute('aria-label',title);
    document.body.append(d);
    return d;
  }
  function closeScore(){
    if(!confirmation)return;
    const {d,release,scenes}=confirmation;
    confirmation=null;
    release();scenes.forEach(s=>s.destroy());d.close();d.remove();
  }
  function confirmScore({game,player,category,row,accept}){
    if(confirmation||player.robot||game.turn?.slot!==player.id)return;
    const v=scorePreview(game,player,category);
    if(!v)return;
    play('select-cell');
    const d=dialog('confirm-layer','Confirm score');
    const title=CATEGORIES[category].label;
    const bonus=(text,value)=>value?'<div class="earned">'+text+'<b>+'+value+'</b></div>':'';
    d.innerHTML='<h2 tabindex="0" title="Drag to move">'+html(title)+(category===11&&v.yahtzee?'!':'')+'</h2>'+
      (v.yahtzee&&category!==11?'<strong>Yahtzee!</strong>':'')+
      '<div class="cell-points'+(!v.value?' zero':'')+'">'+v.value+'</div>'+
      '<div class="hand3" data-player-rail>'+v.dice.map((face,i)=>solid(face,i>=v.used)).join('')+'</div>'+
      '<p>'+(!v.value?'No scoring dice · This closes the cell':v.used===5?'All five dice count':v.used===1?'1 die counts':v.used+' dice count')+'</p>'+
      bonus('Upper bonus · '+(v.subtotal-v.value)+' → '+v.subtotal,v.upper)+bonus('Yahtzee bonus',v.extra)+
      '<b>Round total &nbsp; '+v.previous+' → '+v.total+'</b>'+
      '<footer><button data-back>Cancel</button><button class="primary" data-online="confirm" data-id="'+category+'">Confirm '+v.value+'</button></footer>'+
      '<div class="position-options"><button data-center>Center</button><button data-auto>Auto</button></div>';
    d.showModal();
    const scenes=[];
    confirmation={d,scenes,version:game.version,release:movable(d,row)};
    d.oncancel=e=>{e.preventDefault();closeScore()};
    d.querySelector('[data-back]').onclick=closeScore;
    d.querySelector('[data-online]').onclick=async()=>{
      closeScore();
      if(await accept())play('accepted');
    };
    const hand=d.querySelector('.hand3');
    import('./dice-scene.js').then(({createDiceScene})=>{
      if(!d.open)return;
      for(const excluded of [false,true]){
        const values=v.dice.map((face,i)=>(i>=v.used)===excluded?face:0);
        if(!values.some(Boolean))continue;
        const host=document.createElement('div');
        host.className='score-model'+(excluded?' muted-model':'');
        hand.append(host);
        const scene=createDiceScene(host,{scale:1.24,onFrame:()=>{},onUnavailable:()=>hand.classList.remove('live3')});
        scenes.push(scene);scene.setDiceSet(game.history?offlineDiceSetId(player.diceSet):player.diceSet,player);scene.show(values,[]);
      }
      hand.classList.add('live3');
    }).catch(()=>hand.querySelectorAll('.score-model').forEach(el=>el.remove()));
  }

  function showOpening({game,own,enabled,remaining,duration,roll,advance,manage,message}){
    const {eligible,rolls,attempt}=game.opening;
    if(!opening){
      closeScore();closeResults();
      opening=dialog('opening-layer','Roll to start');
      opening.oncancel=e=>e.preventDefault();
      opening.showModal();
    }
    const order=game.turnOrder?.length?game.turnOrder:game.players.map(p=>p.id);
    const start=Math.max(0,order.indexOf(own));
    const seats=order.slice(start).concat(order.slice(0,start));
    const face=id=>rolls.find(r=>r.slot===id)?.face;
    const player=id=>game.players.find(p=>p.id===id);
    const rolling=remaining>0&&rolls.at(-1)?.slot;
    const done=!rolling&&eligible.length===rolls.length;
    const high=Math.max(...rolls.map(r=>r.face));
    const best=done?eligible.filter(id=>face(id)===high):[];
    const tie=best.length>1;
    const canRoll=enabled&&!rolling&&eligible.includes(own)&&!face(own);
    const heading=done?(tie?'Deuce!':player(best[0]).name+(player(best[0]).name==='You'?' start!':' starts!')):attempt>1?'Roll again':'Roll to start';
    const status=message||(rolling?player(rolling).name+' is rolling…':done?(tie?'Tied on '+high+' · Only the leaders reroll':'Winning roll · '+high):
      canRoll?'Tap your die':attempt>1?'Only tied leaders roll':'Highest die starts');
    const markup='<small>Round '+game.round+'</small><h2>'+html(heading)+'</h2><div class="gridroll" data-count="'+seats.length+'">'+
      seats.map(id=>{
        const out=!eligible.includes(id)||(tie&&!best.includes(id));
        const mine=canRoll&&id===own;
        const cls=rolling===id?'rolling':out?'out':best.includes(id)?'win':mine?'own':'';
        return '<button type="button" class="'+cls+'" '+(mine?'data-draw':'disabled')+' aria-label="'+html((mine?'Roll for ':'')+player(id).name+(face(id)?' '+face(id):''))+'">'+
          solid(face(id),out)+'<span class="seat-name">'+html(player(id).name)+'</span></button>';
      }).join('')+'</div><p role="status">'+html(status)+'</p>'+
      (manage?'<button data-manage-opening>Player links</button>':'')+
      (done&&advance?'<button class="primary" data-advance '+(enabled?'':'disabled')+'>'+(tie?'Redraw':'Start round')+'</button>':'');
    if(opening.content===markup)return;
    opening.content=markup;
    opening.innerHTML=markup;
    opening.style.setProperty('--time',duration+'ms');
    opening.style.setProperty('--delay',Math.min(0,remaining-duration)+'ms');
    opening.onclick=e=>{
      if(e.target.closest('[data-manage-opening]'))manage();
      if(e.target.closest('[data-draw]'))roll();
      if(e.target.closest('[data-advance]'))advance(tie);
    };
  }
  function closeOpening(){opening?.close();opening?.remove();opening=null}
  function closeResults(){
    if(resultSound){resultSound.stop();resultSound=null}
    results?.close();results?.remove();results=null;
  }
  function showResults({game,round,finished,own,actions,dismiss,onAction,replay=false}){
    closeOpening();closeScore();closeResults();
    const d=results=dialog('result-layer','Standings');
    const ranked=resultRows(game,round,finished);
    const winners=ranked.filter(r=>r.rankScore===ranked[0].rankScore);
    const names=winners.map(p=>p.name).join(' & ');
    const title=names+(winners.length>1?' tie for first!':(names==='You'?' win':' wins')+(finished?' the match!':' the round!'));
    const phrases=['What a finish! The dice take a bow.','Give that scorecard a frame.','The podium looks good on you.','Your dice deserve an encore.','That’s how you close a scorecard!','Your name belongs in lights.','A round of applause for that roll of the dice!','You made every box tell a story.'];
    let index=0;
    try{index=Number(storage?.getItem('yahtzee.praise')||0)%phrases.length;if(!replay)storage?.setItem('yahtzee.praise',String(index+1))}catch{}
    const rank=r=>ranked.findIndex(other=>other.rankScore===r.rankScore)+1;
    const podium=[1,0,2].filter(i=>ranked[i]).map(i=>{
      const r=ranked[i];
      return '<div style="animation-delay:'+([1,.45,0][i])+'s"><span>'+html(r.name)+'</span><strong>'+r.points+'</strong><small>('+r.total+')</small><b style="height:'+([88,60,43][rank(r)-1])+'px">'+rank(r)+'</b></div>';
    }).join('');
    const rest=ranked.slice(3).map(r=>'<div><span>'+rank(r)+'. '+html(r.name)+'</span><b>'+r.points+'</b><small>('+r.total+')</small></div>').join('');
    d.innerHTML='<section><h2>'+html(title)+'</h2><div class="praise">'+html(phrases[index]||phrases[0])+'</div><div class="podium">'+podium+'</div>'+
      '<div class="rankline">'+rest+'</div><small>Round score &nbsp; (Total)</small><footer><button data-podium-action="dismiss">View scorecard</button>'+actions+'</footer><p role="status" class="podium-status"></p></section>';
    d.oncancel=e=>{e.preventDefault();dismiss()};
    d.onclick=e=>{
      const action=e.target.closest('[data-podium-action]')?.dataset.podiumAction;
      if(action==='dismiss')dismiss();
      else if(action)onAction(action);
    };
    d.showModal();
    if(!replay){
      if(own!=null)resultSound=play(winners.some(p=>p.id===own)?'first-place':'runner-up');
      const confetti=document.createElement('div');confetti.className='round-confetti';
      confetti.innerHTML=Array.from({length:108},(_,i)=>'<i style="background:'+['#ffd873','#84dfcc','#ff9089','#b7cfff','#fff'][i%5]+';left:'+((i*37)%101)+'%;--dx:'+((i*29)%109-54)+'px;animation-duration:'+(2+(i%11)/10)+'s;animation-delay:'+((i*47)%401)/100+'s"></i>').join('');
      d.append(confetti);
    }
    return d;
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)sound.pause();else if(sound.ready)unlock()},{signal:events.signal});
  return {showOpening,closeOpening,showResults,closeResults,confirmScore,closeScore,
    invalidate(version){if(confirmation&&confirmation.version!==version)closeScore()},
    destroy(){events.abort();closeScore();closeOpening();closeResults();sound.dispose()}};
}
