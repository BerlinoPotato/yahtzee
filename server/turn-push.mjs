import webpush from 'web-push';
import {createHash, randomUUID} from 'node:crypto';
import {GameError,validGameId} from './turn-engine.mjs';

// Never let submitted subscriptions choose arbitrary HTTP destinations.
export function validSubscription(sub){
  if(typeof sub?.endpoint!=='string'||sub.endpoint.length>2048)return false;
  try{
    const u=new URL(sub.endpoint);
    const allowed=['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com'];
    return u.protocol==='https:' && allowed.includes(u.hostname) && !u.username && !u.password &&
      !u.port && u.pathname.length>1 && !u.hash && u.href===sub.endpoint &&
      typeof sub.keys?.p256dh==='string' && /^[\w-]{87}$/.test(sub.keys.p256dh) &&
      typeof sub.keys.auth==='string' && /^[\w-]{22}$/.test(sub.keys.auth);
  }catch{return false;}
}

export function eligibleTurn(data,{mode,slot,uid}){
  if(mode==='virtual'){
    const game=data?.public,t=game?.turn;
    if(t?.deadlineAt>0 && t.deadlineAt<=Date.now() && game.settings?.timeoutPolicy!=='warning')return null;
    return data?.owners?.[slot]===uid && game?.status==='playing' && !game.solo &&
      t && String(t.slot)===slot && t.rolls===0 ? t.id:null;
  }
  const m=data?.meta;
  if(m?.ruleset!=='column13'||m.status!=='playing')return null;
  const slots=Object.keys(data.players||{}).filter(id=>data.players[id]);
  const counts=slots.map(id=>Object.keys(data.players[id].cards?.[m.round]||{}).length);
  const n=Math.min(...counts);
  return n<13 && slots[counts.indexOf(n)]===slot ? [m.round,n+1,slot].join(':'):null;
}

const locationFor=seat=>(seat.mode==='physical'?'games/':'onlineGames/')+seat.gameId;
const sameBinding=(a,b)=>a?.binding===b.binding;
const lifetime=7*86400000;

export function createTurnSender(db,{publicKey,send,onError}){
  const registry=db.ref('turnSubscriptions');
  const listeners=new Map();
  async function authorized(seat,data){
    if(seat.mode==='virtual')return data?.owners?.[seat.slot]===seat.uid &&
      !data.public?.solo && data.public?.status!=='finished';
    if(!data?.players?.[seat.slot]||data.meta?.status==='finished')return false;
    return (await db.ref('owners/'+seat.gameId+'/'+seat.slot).get()).val()===seat.uid;
  }
  async function register(uid,body){
    const {mode,gameId,slot,subscription}=body;
    if(!['physical','virtual'].includes(mode)||!validGameId(gameId)||typeof slot!=='string'||
       !/^\d{1,2}$/.test(slot)||!validSubscription(subscription))throw new GameError(400,'Invalid subscription.');
    const tab=typeof body.tab==='string' && /^[a-f0-9]{32}$/.test(body.tab)?'t'+body.tab:'default';
    function presence(row){
      const now=Date.now();
      const tabs=Object.fromEntries(Object.entries(row?.tabs||{}).filter(([,until])=>until>now).slice(-31));
      if(body.action==='hidden')delete tabs[tab];
      else tabs[tab]=now+45000;
      return {tabs,visibleUntil:Math.max(0,...Object.values(tabs)),expires:now+lifetime};
    }
    const seat={mode,gameId,slot,uid};
    const data=(await db.ref(locationFor(seat)).get()).val();
    if(!await authorized(seat,data))throw new GameError(403,'Player access required.');
    const id=createHash('sha256').update(subscription.endpoint).digest('hex');
    const ref=registry.child(id);
    if(body.action==='enable'){
      const {endpoint,keys:{auth,p256dh}}=subscription;
      await ref.set({...seat,binding:randomUUID(),subscription:{endpoint,keys:{auth,p256dh}},
        language:body.language==='th'?'th':'en',...presence(),last:eligibleTurn(data,seat)});
    }else{
      if(!['disable','visible','hidden'].includes(body.action))throw new GameError(400,'Unknown action.');
      const result=await ref.transaction(row=>{
        if(!row)return row;
        if(row.uid!==uid||row.gameId!==gameId||row.mode!==mode||row.slot!==slot)return;
        if(body.action==='disable')return null;
        return {...row,...presence(row)};
      });
      if(!result.committed || (body.action!=='disable'&&!result.snapshot.exists()))
        throw new GameError(409,'Turn alerts are off for this seat.');
    }
    return {ok:true};
  }

  function stop(id){
    listeners.get(id)?.();
    listeners.delete(id);
  }
  function watch(snapshot){
    const seat=snapshot.val(),id=snapshot.key,ref=registry.child(id);
    stop(id);
    const game=db.ref(locationFor(seat));
    const remove=()=>ref.transaction(row=>sameBinding(row,seat)?null:undefined);
    async function check(snapshot){
      const turn=eligibleTurn(snapshot.val(),seat);
      if(!turn && snapshot.exists() && (snapshot.val().meta||snapshot.val().public)?.status!=='finished')return;
      const data=(await game.get()).val();
      if(!await authorized(seat,data)||seat.expires<=Date.now())return remove();
      if(!turn||turn!==eligibleTurn(data,seat))return;
      const claim=await ref.transaction(row=>{
        if(!sameBinding(row,seat)||row.last===turn)return;
        return {...row,last:turn};
      });
      if(!claim.committed || claim.snapshot.val().visibleUntil>Date.now())return;
      const latest=(await game.get()).val();
      if(!await authorized(seat,latest)||eligibleTurn(latest,seat)!==turn)return;
      const current=(await ref.get()).val();
      if(!sameBinding(current,seat)||current.visibleUntil>Date.now())return;
      try{
        await send(seat.subscription,JSON.stringify({mode:seat.mode,gameId:seat.gameId,slot:seat.slot,language:seat.language}));
      }catch(e){
        if([404,410].includes(e.statusCode))await remove();
        else onError();
      }
    }
    const update=s=>{check(s).catch(onError);};
    const expiry=setTimeout(()=>remove().catch(onError),Math.max(1,seat.expires-Date.now()));
    expiry.unref();
    listeners.set(id,()=>{clearTimeout(expiry);game.off('value',update);});
    game.on('value',update,onError);
  }
  const gone=s=>stop(s.key);
  registry.on('child_added',watch,onError);
  registry.on('child_changed',watch,onError);
  registry.on('child_removed',gone,onError);
  return {publicKey,register,close(){
    registry.off('child_added',watch);registry.off('child_changed',watch);registry.off('child_removed',gone);
    for(const id of listeners.keys())stop(id);
  }};
}

export function configuredSender(db,env,onError){
  if(env.YAHTZEE_TURN_PUSH!=='enabled')return null;
  const {VAPID_PUBLIC_KEY:publicKey,VAPID_PRIVATE_KEY:privateKey,VAPID_SUBJECT:subject}=env;
  webpush.setVapidDetails(subject,publicKey,privateKey);
  return createTurnSender(db,{publicKey,onError,send:(sub,payload)=>
    webpush.sendNotification(sub,payload,{TTL:30,urgency:'high',timeout:8000})});
}
