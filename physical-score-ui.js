import {handPoints,scoreChoices} from './js/physical-score.mjs';
import {scoreOptions,scoresForRound} from './js/dice-scoring.mjs';
import {offlineDiceSetId, makeOfflineDiceSet} from './js/dice-sets.mjs';
import {mountFinishEditor} from './offline-profile.js';
import {sprite} from './physical-die.js';

function finishKey(game,player) {
  return 'yahtzee.physical.finish.'+game.id+'.'+player.id;
}
function playerFinish(game,player) {
  try { return offlineDiceSetId(localStorage.getItem(finishKey(game,player)) || player.diceSet || 'offline:white:none'); }
  catch { return offlineDiceSetId(player.diceSet || 'offline:white:none'); }
}
function dialog(title) {
  const el=document.createElement('dialog');
  el.className='physical-picker';
  el.setAttribute('aria-label',title);
  document.body.append(el);
  el.addEventListener('close',()=>el.remove(),{once:true});
  return el;
}
export function closePhysicalDialogs() {
  for(const el of document.querySelectorAll('dialog.physical-picker[open]')) el.close();
}
export function openPhysicalSettings(game,player) {
  const el=dialog('Player settings');
  el.innerHTML='<h2>Player settings</h2><p></p><form><h3>Dice color</h3><div class="finish-grid" data-choices="color"></div><h3>Print</h3><div class="finish-grid" data-choices="print"></div><div class="finish-result"></div><footer><button type="button">Cancel</button><button class="primary">Save</button></footer></form><div role="status"></div>';
  el.querySelector('p').textContent=player.name || 'You';
  const form=el.querySelector('form'), editor=mountFinishEditor(form);
  editor.load(playerFinish(game,player));
  form.querySelector('footer button').onclick=()=>el.close();
  form.onsubmit=e=>{
    e.preventDefault();const {color,print}=editor.selection();
    try{localStorage.setItem(finishKey(game,player),makeOfflineDiceSet(color,print));el.close()}
    catch{el.querySelector('[role=status]').textContent='This browser could not save the dice settings.'}
  };
  el.showModal();
}

export function openPhysicalScore({game,player,category,label,commit}) {
  const el=dialog(label), allowed=scoreChoices(category), history=scoresForRound(game,player.scores);
  const finish=playerFinish(game,player), hand=Array(5).fill(null);
  let points='',fromDice=false;
  el.innerHTML='<small></small><h2></h2><div class="hand"></div><form><label for="physical-points">Points</label><div class="choices"></div><input id="physical-points" inputmode="numeric" pattern="[0-9]*" type="text" placeholder="Points" autocomplete="off"><div class="range"><button type="button" aria-label="Choose zero points">0</button><input aria-label="Points slider" type="range" min="0" step="1"></div><p role="status"></p><label class="extra"><input type="checkbox"> Additional qualifying Yahtzee (+100)</label><footer><button type="button">Cancel</button><button type="submit" class="primary"></button></footer></form>';
  const get=s=>el.querySelector(s),input=get('#physical-points'),slider=get('[type=range]'),confirm=get('[type=submit]'),extra=get('.extra input'),choices=get('.choices');
  el.querySelector('small').textContent=[game.name,'Round '+game.round,player.name||'You'].join(' / ');
  el.querySelector('h2').textContent=label;
  slider.max=allowed.length-1;
  const eligible=history.some(s=>s.category===11&&s.value===50);
  get('.extra').hidden=!eligible;
  function fullOption(){
    return hand.every(Boolean)?scoreOptions(hand,history).find(o=>o.category===category):undefined;
  }
  function update(){
    const picked=hand.filter(Boolean).length, value=Number(points), valid=points!==''&&allowed.includes(value);
    const partial=fromDice&&category>=6&&picked<5, forbidden=picked===5&&!fullOption();
    input.value=points;slider.value=Math.max(0,allowed.indexOf(value));slider.setAttribute('aria-valuetext',points===''?'Choose points':points+' points');
    for(const button of choices.children) button.setAttribute('aria-pressed',String(button.value===points));
    get('[role=status]').textContent=forbidden?'Joker rule: choose another open category.':partial?'Points so far ('+picked+'/5 dice)':'';
    confirm.disabled=!valid||partial||forbidden;
    confirm.textContent=confirm.disabled?'Confirm score':'Confirm '+points+' points';
    get('.hand').replaceChildren(...hand.map((face,i)=>{
      const button=document.createElement('button');button.type='button';button.setAttribute('aria-label','Die '+(i+1)+': '+(face||'unknown'));
      button.className=face?'known':'unknown';const img=new Image();img.alt='';img.src=sprite(finish,face||0);button.append(img);
      button.onclick=()=>category<6?setFace(i,face===category+1?null:category+1):chooseFace(i);
      return button;
    }));
  }
  function manual(raw){
    if(!/^\d*$/.test(raw)){update();return}
    points=raw===''?'':String(Math.min(Number(raw),allowed.at(-1)));fromDice=false;
    if(category<6&&points!==''&&allowed.includes(Number(points))){
      let difference=Number(points)/(category+1)-hand.filter(v=>v===category+1).length;
      for(let i=0;i<5&&difference>0;i++)if(!hand[i]){hand[i]=category+1;difference--}
      for(let i=4;i>=0&&difference<0;i--)if(hand[i]){hand[i]=null;difference++}
    }
    update();
  }
  function setFace(i,face){
    hand[i]=face;fromDice=true;const value=handPoints(category,hand,history);points=value===null?'':String(value);
    extra.checked=Boolean(fullOption()?.extra);update();get('.hand').children[i].focus({preventScroll:true});
  }
  function chooseFace(i){
    const picker=dialog('Choose die '+(i+1));
    picker.innerHTML='<h2>Choose die '+(i+1)+'</h2><div class="faces"></div><button type="button">Cancel</button>';
    for(let value=1;value<=6;value++){
      const button=document.createElement('button');button.type='button';button.setAttribute('aria-label','Face '+value);
      const img=new Image();img.alt='';img.src=sprite(finish,value);button.append(img,String(value));
      button.onclick=()=>{picker.close();setFace(i,value)};picker.querySelector('.faces').append(button);
    }
    picker.lastElementChild.onclick=()=>picker.close();picker.showModal();
  }
  if(allowed.length<=6)for(const value of allowed){
    const button=document.createElement('button');button.type='button';button.value=String(value);button.textContent=String(value);
    button.onclick=()=>manual(button.value);choices.append(button);
  }
  input.oninput=()=>manual(input.value);input.onfocus=()=>input.select();
  slider.oninput=()=>manual(String(allowed[Number(slider.value)]));
  get('.range button').onclick=()=>manual('0');get('footer button').onclick=()=>el.close();
  get('form').onsubmit=e=>{
    e.preventDefault();if(confirm.disabled)return;
    const draft={category:String(category),value:points,extra:extra.checked};
    el.close();commit(draft);
  };
  update();el.showModal();get('.hand button').focus({preventScroll:true});
}
