import {language,translate} from './language.js';
import {fontSource} from './thai-font.js';

export const fontCSS='@font-face{font-family:"Noto Sans Thai";src:url('+fontSource+') format("truetype");font-weight:100 900;font-display:swap;unicode-range:U+0E00-0E7F}';
export function loadThaiFont(){
  if(document.getElementById('thai-font'))return;
  const style=document.createElement('style');
  style.id='thai-font';
  style.textContent=fontCSS;
  document.head.append(style);
}

export let fileLanguage='en';
export function languageChoice(kind='player',selected=language.get()){
  const label=kind==='file'?'File language':kind==='badge'?'Badge language':'Language';
  return '<div class="language-choice" data-language-for="'+kind+'" role="group" aria-label="'+label+'">'+
    '<span>'+label+'</span>'+['en','th'].map(code=>'<button type="button" data-language="'+code+'" lang="'+code+
    '" aria-pressed="'+(selected===code)+'">'+(code==='th'?'TH · ไทย':'EN · English')+'</button>').join('')+'</div>';
}

// Renderers replace both whole cards and individual live labels. Keep each
// node's source copy so a language change needs no game redraw or focus reset.
const sources=new WeakMap();
const attributes=['aria-label','aria-valuetext','aria-description','placeholder','title','alt'];
const ignore='script,style,textarea,noscript,[translate=no],#admin-bar,#admin-catalog,#issued-invite,[data-language]';
const names='.solo-score-table thead th:not(:first-child),.seat-name,.roll-player,.dice-waiting strong,'+
  '.podium-name,.podium span,.rankline span,[name=robot] option,[data-confirm] h2,[data-profile-slot] strong,'+
  '[data-action=tab],[data-online=tab],.score-hero h2,.ready-panel li,.online-runners li>span,.offline-dice-focus .dice-focus-grip small:first-child,.physical-picker>p,th:has(>.rank)';
let active='en', admin=false;
const offlineNames=/^(You|Pip|Dot|Ace|Clover|Lucky)$/;
let defaultPlayer;
function renderCopy(node,attr){
  const element=attr?node:node.parentElement;
  if(!element||element.closest(ignore) || (admin && !element.closest('#player-entry')))return;
  const isDefault=defaultPlayer && offlineNames.test(node.data);
  if(!attr && element.matches(names) && !isDefault && !sources.has(node))return;
  if(attr==='title'&&element.matches('th[scope=col]'))return;
  const value=attr?element.getAttribute(attr):node.data;
  if(!value)return;
  let map=sources.get(node);
  const previous=map?.get(attr);
  const original=previous?.output===value?previous.original:value;
  let output=translate(original,active);
  if(defaultPlayer && active==='th' && output!==original){
    output=output.replace(/\b(You|Pip|Dot|Ace|Clover|Lucky)\b/g,name=>translate(name,'th'));
  }
  if(output===value)return;
  if(!map)sources.set(node,map=new Map());
  map.set(attr,{original,output});
  if(attr)element.setAttribute(attr,output);
  else node.data=output;
}

function localize(root){
  if(root.nodeType===Node.TEXT_NODE){renderCopy(root);return;}
  if(root.nodeType!==Node.ELEMENT_NODE||root.matches(ignore))return;
  if(root.matches('[data-language-for="player"]')){
    for(const button of root.querySelectorAll('[data-language]'))button.setAttribute('aria-pressed',String(button.dataset.language===active));
  }
  for(const key of attributes)if(root.hasAttribute(key))renderCopy(root,key);
  for(const child of root.childNodes)localize(child);
}

export function setLanguage(code){
  language.set(code);
  applyLanguage();
}

function applyLanguage(){
  active=language.get();
  document.documentElement.lang=admin?'en':active;
  if(active==='th')loadThaiFont();
  document.title=document.querySelector('#offline-setup')?translate('Yahtzee (offline)',active):translate('Yahtzee',admin?'en':active);
  if(defaultPlayer && !defaultPlayer.dataset.edited)defaultPlayer.value=translate('You',active);
  localize(document.body);
}

export function setAdminView(value){
  admin=value;
  applyLanguage();
}

export function installLanguage(){
  defaultPlayer=document.querySelector('#offline-setup [name=playerName]');
  defaultPlayer?.addEventListener('input',()=>{defaultPlayer.dataset.edited='true';});
  for(const anchor of document.querySelectorAll('#offline-settings header,#offline-setup h2')){
    anchor.insertAdjacentHTML('afterend',languageChoice());
  }
  document.querySelector('#player-entry')?.insertAdjacentHTML('afterbegin',languageChoice());
  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-language-for="player"] [data-language]');
    if(button)setLanguage(button.dataset.language);
    const output=event.target.closest('[data-language-for="file"] [data-language]');
    if(output){
      fileLanguage=output.dataset.language;
      for(const b of output.parentNode.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b===output));
    }
  });
  applyLanguage();
  const observer=new MutationObserver(changes=>{
    if(active!=='th')return;
    for(const change of changes){
      if(!change.target.isConnected)continue;
      if(change.type==='attributes')renderCopy(change.target,change.attributeName);
      else if(change.type==='characterData')renderCopy(change.target);
      else for(const node of change.addedNodes)if(node.isConnected)localize(node);
    }
  });
  observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributeFilter:attributes});
}
