import {setPushKey} from './js/device-alerts.js';
import {languageChoice} from './js/language-ui.js';
import {ONLINE_ENDPOINT} from './config.js';
import {getAdminUser} from './admin-auth.js';
import {readRoute,playerInviteHash} from './client-state.js';

const entry=document.querySelector('#code-entry'), form=entry.querySelector('form');
const confirm=entry.querySelector('[data-confirm]'), status=entry.querySelector('[role=status]');
const resume=document.querySelector('#resume-invite'), dialog=document.querySelector('#issued-invite');
// Keep the claimed seat on this device without writing the player URL to web storage.
async function seatStore() {
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('yahtzee-player-seat',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('seat');
    open.onsuccess=()=>resolve(open.result);
    open.onerror=()=>reject(open.error);
  });
}
export async function rememberSeat(url,record='last') {
  const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(url));
  const db=await seatStore();
  try {await new Promise((resolve,reject)=>{
    const tx=db.transaction('seat','readwrite');tx.objectStore('seat').put({key,iv,data},record);
    tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
  });} finally {db.close();}
}
async function lastSeat(record='last') {
  const db=await seatStore();
  try {
    const row=await new Promise((resolve,reject)=>{
      const get=db.transaction('seat').objectStore('seat').get(record);get.onsuccess=()=>resolve(get.result);get.onerror=()=>reject(get.error);
    });
    if(row)return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:row.iv},row.key,row.data));
  } finally {db.close();}
}
export async function savedPlayerHash(record='last'){
  try {
    const hash=playerInviteHash(await lastSeat(record),location.href);
    return hash && readRoute(hash).kind==='play' ? hash : '';
  } catch {return '';}
}
export async function forgetUnavailableSeat(hash){
  if(!hash || await savedPlayerHash()!==hash)return;
  const db=await seatStore();
  try{
    await new Promise((resolve,reject)=>{
      const tx=db.transaction('seat','readwrite');
      tx.objectStore('seat').delete('last');
      tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
    });
  }finally{db.close();}
}
// A valid direct player link can bypass the invitation screen.
export function rememberVerifiedSeat(route) {
  if(route.kind!=='play'||route.solo||!route.secret)return;
  const url=new URL('./',location.href);
  url.hash=location.hash;
  if(playerInviteHash(url.href,location.href)===url.hash)
    rememberSeat(url.href).catch(()=>{}); // Private browsing can deny storage.
}

let prefill='',home=false,available=false,device='',revision=0;

async function request(action,body,token) {
  const headers={'Content-Type':'application/json'};
  if(token) headers.Authorization='Bearer '+token;
  const response=await fetch(ONLINE_ENDPOINT+'/invite/'+action,{method:'POST',headers,body:JSON.stringify(body),referrerPolicy:'no-referrer'});
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'Please try again.');
  return data;
}
function reset() {
  revision++;form.reset();form.hidden=false;confirm.hidden=true;status.textContent='';
  form.querySelector('button').disabled=false;confirm.querySelector('[data-claim]').disabled=false;
}
export async function updateCodeEntry(join) {
  home=join;entry.hidden=!join||!available;resume.hidden=true;
  const code=join?readRoute(location.hash).code||'':'';
  if(code!==prefill||!join){
    reset();entry.open=!!code;prefill=code;
    if(code)form.elements.code.value=code.slice(0,3)+' '+code.slice(3);
  }
  if(!join)return;
  try {
    const hash=playerInviteHash(await lastSeat(),location.href);
    if(hash&&home){resume.href=hash.startsWith('#pass/')?hash:'#pass/'+hash.slice(1);resume.hidden=false;}
  } catch { /* Storage is optional. */ }
}
if(ONLINE_ENDPOINT)fetch(ONLINE_ENDPOINT+'/health').then(r=>r.json()).then(data=>{
  setPushKey(data.turnPushKey);
  if(data.invitationCodes===true){
    available=true;document.documentElement.classList.add('invitation-codes');updateCodeEntry(home);
  }
}).catch(()=>{});
form.elements.code.oninput=()=>{
  const digits=form.elements.code.value.replace(/\D/g,'').slice(0,6);
  form.elements.code.value=digits.length>3?digits.slice(0,3)+' '+digits.slice(3):digits;
};
function credentials(){return {code:form.elements.code.value.replace(/\s/g,''),pin:form.elements.pin.value,device};}
form.onsubmit=async e=>{
  e.preventDefault();
  if(!/^\d{6}$/.test(credentials().code)){status.textContent='Enter the six-digit invitation code.';return;}
  const turn=++revision;
  if(!device){
    try {device=sessionStorage.getItem('yahtzee.inviteAttempt')||'';} catch { /* Optional. */ }
    if(!/^[0-9a-f]{32}$/.test(device))device=crypto.randomUUID().replaceAll('-','');
    try {sessionStorage.setItem('yahtzee.inviteAttempt',device);} catch { /* Retry in this tab. */ }
  }
  const button=form.querySelector('button');button.disabled=true;status.textContent='';
  try {
    const result=await request('find',credentials());
    if(turn!==revision)return;
    confirm.querySelector('h2').textContent=result.game;
    const length=Number.isInteger(result.rounds)?result.rounds+(result.rounds===1?' round · ':' rounds · '):'';
    confirm.querySelector('p').textContent=length+'Join as '+result.player+'?';
    form.hidden=true;confirm.hidden=false;confirm.querySelector('[data-claim]').focus();
  } catch(error){if(turn===revision)status.textContent=error.message;}
  finally{if(turn===revision)button.disabled=false;}
};
confirm.querySelector('[data-back]').onclick=()=>{reset();form.elements.code.focus();};
confirm.querySelector('[data-claim]').onclick=async e=>{
  const button=e.currentTarget,turn=revision;button.disabled=true;status.textContent='';
  try {
    const {hash}=await request('claim',credentials());
    if(turn!==revision)return;
    const url=new URL(location.href);url.hash=hash;
    if(!playerInviteHash(url.href,location.href))throw Error('Invalid player link.');
    try { await rememberSeat(url.href); } catch { /* Current session still works. */ }
    location.hash=hash;
  } catch(error){if(turn===revision)status.textContent=error.message;}
  finally {if(turn===revision)button.disabled=false;}
};
let issueSequence=0, resolvePass;
export function setPassResolver(resolve) {
  resolvePass=resolve;
  if(dialog.open)dialog.close();
}
function clearPass(){
  dialog.querySelector('[data-pass]').inert=false;
  dialog.querySelector('[data-pass]').replaceChildren();
  dialog.querySelector('[data-details]').hidden=false;
  for(const field of dialog.querySelectorAll('[data-seat],[data-code],[data-pin],[data-expiry]'))field.textContent='';
}
dialog.addEventListener('close',()=>{if(!dialog.open){issueSequence++;clearPass();}});
document.addEventListener('click',async event=>{
  const button=event.target.closest('[data-action="issue-code"],[data-online="issue-code"]');
  if(!button||!available)return;
  event.preventDefault();event.stopImmediatePropagation();
  const original=location.hash,route=readRoute(original);
  if(route.kind!=='admin')return;
  clearPass();
  dialog.querySelector('[data-seat]').textContent='Preparing invitation...';
  const seq=++issueSequence;
  dialog.showModal();
  try{
    const resolver=resolvePass,slot=button.dataset.id;
    const token=await (await getAdminUser()).getIdToken();
    // A second host can replace this seat while the code is being issued.
    let originalSecret;
    try{originalSecret=await resolver(slot);}catch{ /* Manual invitations still work. */ }
    if(location.hash!==original||!dialog.open||seq!==issueSequence)return;
    const result=await request('issue',{mode:route.mode==='online'?'online':'physical',gameId:route.id,slot},token);
    if(location.hash!==original||!dialog.open||seq!==issueSequence)return;
    let secret;
    if(originalSecret){
      try{secret=await resolver(slot);}catch{ /* Fall back to code and PIN. */ }
      if(location.hash!==original||!dialog.open||seq!==issueSequence)return;
      if(secret && originalSecret!==secret){
        dialog.querySelector('[data-seat]').textContent='The player link changed. Open a new badge.';
        return;
      }
    }
    dialog.querySelector('[data-seat]').textContent=result.game+' / '+result.player;
    dialog.querySelector('[data-code]').textContent=result.code.slice(0,3)+' '+result.code.slice(3);
    dialog.querySelector('[data-pin]').textContent=result.pin;
    dialog.querySelector('[data-expiry]').textContent='Code expires '+new Date(result.expires).toLocaleString();
    const rounds=result.rounds??Number(button.dataset.rounds);
    if(Number.isInteger(rounds)&&rounds>0){
      try{
        const {boardingPass}=await import('./boarding-pass.js');
        if(location.hash!==original||!dialog.open||seq!==issueSequence)return;
        if(!/^[0-9a-f]{32}$/.test(secret))throw Error();
        const path=route.mode==='online'?'online/play/'+route.id+'/':'play/';
        const holder=dialog.querySelector('[data-pass]');
        const current=()=>location.hash===original&&dialog.open&&seq===issueSequence;
        async function show(code){
          const pass=await boardingPass(result,rounds,'pass/'+path+secret,code==='th');
          if(!current())return;
          holder.innerHTML=languageChoice('badge',code);
          holder.append(pass);
          dialog.querySelector('[data-details]').hidden=true;
          const choice=holder.firstElementChild;
          choice.onclick=async event=>{
            const next=event.target.closest('[data-language]')?.dataset.language;
            if(!next||next===code)return;
            holder.inert=true;
            try{await show(next);}
            catch{if(current())pass.querySelector('[role=status]').textContent='Could not change badge language.';}
            finally{if(current())holder.inert=false;}
          };
        }
        await show('en');
      }catch{
        if(location.hash===original&&dialog.open&&seq===issueSequence)
          dialog.querySelector('[data-pass]').textContent='Badge unavailable. Share the code and PIN privately or check the player link.';
      }
    }
  }catch(error){if(dialog.open&&seq===issueSequence)dialog.querySelector('[data-seat]').textContent=error.message;}
},true);
window.addEventListener('hashchange',()=>{if(dialog.open)dialog.close();});

