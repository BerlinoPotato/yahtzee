import {randomInt, createHash, randomBytes} from 'node:crypto';
import {GameError,validGameId} from './turn-engine.mjs';

export const lifetime = 24 * 60 * 60 * 1000;
const unavailable = () => new GameError(404,'Check the invitation details or ask your host for a new invitation.');
const digest = (salt,pin) => createHash('sha256').update(salt + ':' + pin).digest('hex');

export function issue(records,seat,code,pin,now) {
  for (const [key,row] of Object.entries(records)) {
    if (row.expires <= now) delete records[key];
  }
  if (records['c'+code]) throw new GameError(409,'Code collision.');
  for (const [key,row] of Object.entries(records)) {
    if (row.mode===seat.mode && row.gameId===seat.gameId && row.slot===seat.slot) delete records[key];
  }
  const salt=randomBytes(16).toString('hex');
  records['c'+code]={...seat,salt,proof:digest(salt,pin),expires:now+lifetime,failures:0};
}

export function redeem(records,code,pin,device,claim,now) {
  const row=records['c'+code];
  if (!row || row.expires<=now || row.failures>=8 || (row.claimed && row.claimed!==device)) throw unavailable();
  if (digest(row.salt,pin)!==row.proof) {
    row.failures++;
    throw unavailable();
  }
  if (claim) row.claimed=device;
  return row;
}

export function invitationService(database) {
  const registry=database.ref('privateInvitationCodes');
  async function change(fn) {
    let value,error;
    await registry.transaction(current=>{
      const records=current||{};
      error=null;
      try { value=fn(records); } catch(e) { error=e; }
      return records;
    },undefined,false);
    if(error) throw error;
    return value;
  }
  const read=async path=>(await database.ref(path).get()).val();
  async function seat(mode,gameId,slot) {
    const online=mode==='online';
    const room=online?'onlineGames/'+gameId+'/':'games/'+gameId+'/';
    const [entry,owner,game,player,rounds]=await Promise.all([
      read((online?room+'invites':'physicalInvites/'+gameId)+'/'+slot),
      read((online?room+'owners':'owners/'+gameId)+'/'+slot),
      read(room+(online?'public/name':'meta/name')),
      read(room+(online?'public/players/':'players/')+slot+'/name'),
      online?read(room+'public/max_rounds'):undefined
    ]);
    const secret=online?entry?.seed:entry?.secret;
    if (!owner || entry?.uid!==owner || !validGameId(secret) || !game) throw unavailable();
    return {uid:owner,game,rounds,player:player||'Seat '+(Number(slot)+1),hash:online?'#online/play/'+gameId+'/'+secret:'#play/'+secret};
  }
  return {
    async issue({mode,gameId,slot}) {
      if (!['physical','online'].includes(mode)||!validGameId(gameId)||typeof slot!=='string'||!/^(?:[0-9]|1[0-9])$/.test(slot)) throw unavailable();
      const {uid,game,player,rounds}=await seat(mode,gameId,slot);
      for(let attempt=0;attempt<8;attempt++) {
        const code=String(randomInt(1000000)).padStart(6,'0'),pin=String(randomInt(10000)).padStart(4,'0');
        const now=Date.now();
        try { await change(records=>issue(records,{mode,gameId,slot,uid},code,pin,now)); }
        catch(e) { if(e.status===409) continue; throw e; }
        return {code,pin,game,player,rounds,expires:now+lifetime};
      }
      throw new GameError(503,'Please try again.');
    },
    async enter({code,pin,device},claim) {
      if(typeof code!=='string'||!/^\d{6}$/.test(code)||typeof pin!=='string'||!/^\d{4}$/.test(pin)||!validGameId(device)) throw unavailable();
      const row=await change(records=>redeem(records,code,pin,device,claim,Date.now()));
      const current=await seat(row.mode,row.gameId,row.slot);
      if(current.uid!==row.uid) throw unavailable();
      return claim?{hash:current.hash}:{game:current.game,player:current.player,rounds:current.rounds};
    }
  };
}
