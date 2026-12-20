import {ONLINE_ENDPOINT} from '../config.js';
import {language} from './language.js';

// This registration never controls the game pages or the Offline Solo cache.
const scope='./turn-notifications/';
const preference='yahtzee.turnDevice';
const tab=globalThis.crypto?.randomUUID?.().replaceAll('-','');
let key,seat,subscription,heartbeat,working=false;
const supported=()=>window.isSecureContext && 'Notification' in window &&
  'serviceWorker' in navigator && 'PushManager' in window;
const binding=s=>[s.mode,s.gameId,s.slot].join('/');
function saved(){
  try{return localStorage.getItem(preference);}catch{return null;}
}
function display(){
  const button=document.querySelector('[data-device-alerts]');
  if(!button)return;
  button.hidden=!seat||!key;
  button.disabled=working;
  button.setAttribute('aria-pressed',String(!!subscription));
  const text=subscription?'Turn alerts on':'Turn alerts';
  if(button.dataset.label!==text){button.dataset.label=text;button.textContent=text;}
}
export function setPushKey(value){
  if(typeof value==='string'&&/^[\w-]{87}$/.test(value)){key=value;display();}
}
async function post(s,action,sub){
  const token=await (await s.user()).getIdToken();
  const response=await fetch(ONLINE_ENDPOINT+'/turn-alerts',{
    method:'POST',keepalive:action==='hidden',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
    body:JSON.stringify({mode:s.mode,gameId:s.gameId,slot:s.slot,subscription:sub,action,tab,language:language.get()})
  });
  if(!response.ok)throw Object.assign(new Error('Turn alerts unavailable'),{status:response.status});
}
function presence(){
  const current=seat;
  if(!current||!subscription)return;
  post(current,document.hidden?'hidden':'visible',subscription).catch(error=>{
    if(current===seat && [403,409].includes(error.status)){subscription=null;clearInterval(heartbeat);display();}
  });
}
function monitor(sub){
  clearInterval(heartbeat);
  subscription=sub;
  if(sub)heartbeat=setInterval(()=>{if(!document.hidden)presence();},30000);
  display();
}
export async function deviceSeat(next){
  if(seat && next && binding(next)===binding(seat)){display();return;}
  if(seat&&subscription)post(seat,'hidden',subscription).catch(()=>{});
  seat=next;
  monitor(null);
  if(!next||!supported()||saved()!==binding(next))return;
  try{
    const reg=await navigator.serviceWorker.getRegistration(scope);
    const sub=await reg?.pushManager.getSubscription();
    if(seat===next && sub){monitor(sub);presence();}
  }catch{/* The in-game prompt works independently. */}
}
document.addEventListener('visibilitychange',presence);
window.addEventListener('pagehide',()=>{if(subscription&&seat)post(seat,'hidden',subscription).catch(()=>{});});
window.addEventListener('pageshow',presence);
document.addEventListener('click',async e=>{
  const button=e.target.closest('[data-device-alerts]');
  if(!button||!key||!seat||working)return;
  const status=button.nextElementSibling;
  if(!supported()){
    status.textContent='Use a supported browser. On iPhone or iPad, open the game from the Home Screen.';
    return;
  }
  const s=seat;
  working=true;display();
  try{
    if(subscription){
      const sub=subscription;
      await sub.unsubscribe();
      monitor(null);
      try{localStorage.removeItem(preference);}catch{}
      await post(s,'disable',sub);
      status.textContent='Turn alerts off';
      return;
    }
    if(await Notification.requestPermission()!=='granted'){
      status.textContent='Notifications are blocked. In-game alerts still work.';
      return;
    }
    const reg=await navigator.serviceWorker.register('./turn-sw.js',{scope});
    const worker=reg.installing||reg.waiting;
    if(!reg.active && worker)await new Promise((resolve,reject)=>{
      const limit=setTimeout(reject,10000);
      worker.addEventListener('statechange',()=>{
        if(worker.state==='activated'){clearTimeout(limit);resolve();}
        if(worker.state==='redundant'){clearTimeout(limit);reject();}
      });
    });
    if(seat!==s)return;
    const sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
    if(seat!==s)return;
    const url=new URL('./',location.href);
    url.hash=location.hash;
    const {rememberSeat}=await import('../invite-ui.js');
    if(seat!==s)return;
    await post(s,'enable',sub);
    try{
      await rememberSeat(url.href,'alerts');
      localStorage.setItem(preference,binding(s));
    }catch(error){
      await post(s,'disable',sub);
      throw error;
    }
    if(seat===s){monitor(sub);status.textContent='Turn alerts on';}
  }catch{status.textContent='Turn alerts unavailable. In-game alerts still work.';}
  finally{working=false;display();}
});
