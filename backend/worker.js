// Starter API, untested. Review before deployment.
const enc=new TextEncoder();
const hash=async x=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(x))),b=>b.toString(16).padStart(2,'0')).join('');
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
const fail=(m,s=400)=>{throw Object.assign(new Error(m),{status:s})};
export default {async fetch(req,env){
const headers={'Access-Control-Allow-Origin':'https://berlinopotato.github.io','Access-Control-Allow-Headers':'Content-Type, Authorization','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Cache-Control':'no-store','Content-Type':'application/json'};
const out=(x,s=200)=>new Response(JSON.stringify(x),{status:s,headers});
if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
try{
const db=env.DB, q=(s,...a)=>db.prepare(s).bind(...a), url=new URL(req.url), path=url.pathname;
const auth=(req.headers.get('Authorization')||'').replace(/^Bearer /,''); const h=await hash(auth);
const body=req.method==='POST'?await req.json():{};
const name=x=>{if(typeof x!=='string'||!x.trim()||x.trim().length>60)fail('Name must be 1–60 characters');return x.trim()};
const admin=async id=>{const g=await q('SELECT * FROM games WHERE id=? AND admin_hash=?',id,h).first();if(!g)fail('Invalid admin link',403);return g};
const player=async()=>{const p=await q('SELECT id,game_id,name FROM players WHERE token_hash=?',h).first();if(!p)fail('Invalid player link',403);return p};
const state=async id=>{const game=await q('SELECT id,name,max_rounds,round,status FROM games WHERE id=?',id).first();if(!game)fail('Game not found',404);const players=(await q('SELECT id,name FROM players WHERE game_id=? ORDER BY rowid',id).all()).results;const scores=(await q('SELECT s.player_id,s.round,s.category,s.value,s.extra FROM scores s JOIN players p ON p.id=s.player_id WHERE p.game_id=? ORDER BY s.round',id).all()).results;return {game,players:players.map(p=>({...p,scores:scores.filter(s=>s.player_id===p.id)}))}};
if(req.method==='POST'&&path==='/games'){
if(![6,10,13].includes(body.rounds))fail('Invalid rounds');
const id=token(), secret=token();await q('INSERT INTO games(id,admin_hash,name,max_rounds) VALUES(?,?,?,?)',id,await hash(secret),name(body.name),body.rounds).run();return out({id,secret},201)}
if(req.method==='GET'&&path==='/game')return out(await state(url.searchParams.get('id')));
if(req.method==='GET'&&path==='/play'){const p=await player(),s=await state(p.game_id);return out({game:s.game,player:s.players.find(x=>x.id===p.id)})}
if(req.method==='POST'&&path==='/players'){const g=await admin(body.id);if(g.status!=='setup')fail('Game already started');const id=token(),secret=token();const r=await q("INSERT INTO players(id,game_id,name,token_hash) SELECT ?,id,?,? FROM games WHERE id=? AND status='setup'",id,name(body.name),await hash(secret),g.id).run();if(!r.meta.changes)fail('Game already started');return out({id,secret},201)}
if(req.method==='POST'&&path==='/rotate'){const g=await admin(body.id),secret=token();const r=await q('UPDATE players SET token_hash=? WHERE id=? AND game_id=?',await hash(secret),body.player,g.id).run();if(!r.meta.changes)fail('Unknown player');return out({secret})}
if(req.method==='POST'&&path==='/advance'){const g=await admin(body.id);let r;if(g.status==='setup')r=await q("UPDATE games SET status='playing' WHERE id=? AND status='setup' AND EXISTS(SELECT 1 FROM players WHERE game_id=?)",g.id,g.id).run();else if(g.status==='playing')r=await q("UPDATE games SET status=CASE WHEN round=max_rounds THEN 'finished' ELSE 'playing' END, round=CASE WHEN round=max_rounds THEN round ELSE round+1 END WHERE id=? AND round=? AND status='playing' AND NOT EXISTS(SELECT 1 FROM players p WHERE p.game_id=games.id AND NOT EXISTS(SELECT 1 FROM scores s WHERE s.player_id=p.id AND s.round=games.round))",g.id,g.round).run();else fail('Game finished');if(!r.meta.changes)fail('Waiting for players or round already changed',409);return out(await state(g.id))}
if(req.method==='POST'&&path==='/score'){const p=await player();if(!Number.isInteger(body.round)||!Number.isInteger(body.category)||!Number.isInteger(body.value)||![0,1].includes(body.extra))fail('Invalid score');const r=await q('INSERT INTO scores(player_id,round,category,value,extra) SELECT id,?,?,?,? FROM players WHERE id=? AND token_hash=?',body.round,body.category,body.value,body.extra,p.id,h).run();if(!r.meta.changes)fail('Invalid player link',403);return out({ok:true})}
return out({error:'Not found'},404)
}catch(e){return out({error:e.status?e.message:'Request rejected: invalid or duplicate score, or database unavailable'},e.status||400)}
}};
