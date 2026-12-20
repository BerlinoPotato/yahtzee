import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { GameError, validGameId } from './turn-engine.mjs';
import manifest from './package.json' with { type:'json' };

const minute = 60000;

function userLimit() {
  const callers = new Map();
  let nextCleanup = 0;
  return function consume(uid) {
    const now = Date.now();
    if (now >= nextCleanup) {
      for (const [key, record] of callers) if (record.until <= now) callers.delete(key);
      nextCleanup = now + minute;
    }
    const current = callers.get(uid);
    if (!current || current.until <= now) callers.set(uid, { count: 1, until: now + minute });
    else if (++current.count > 180) throw new GameError(429, 'Too many requests. Try again in a minute.');
  };
}

async function readJson(request, maxBody) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] ?? '')) {
    throw new GameError(415, 'Expected JSON.');
  }
  if (Number(request.headers['content-length']) > maxBody) throw new GameError(413, 'Request is too large.');
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBody) throw new GameError(413, 'Request is too large.');
    chunks.push(chunk);
  }
  try {
    const json = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (json && typeof json === 'object' && !Array.isArray(json)) return json;
  } catch { /* Return a stable validation error. */ }
  throw new GameError(400, 'Expected a JSON object.');
}

export function onlineServer({ turnSender, store, verifyIdToken, allowedOrigins, retentionSecret, onError = () => {} }) {
  const consume = userLimit();
  const sweepKey = retentionSecret?.length >= 32 ? Buffer.from('Bearer ' + retentionSecret) : null;
  let sweeping = false;
  let guestWindow=0, guestRequests=0;

  return createServer({ requestTimeout: 15000, headersTimeout: 10000 }, async (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Vary', 'Origin');
    const send = (status, data) => {
      response.statusCode = status;
      response.end(data === undefined ? undefined : JSON.stringify(data));
    };
    const origin = request.headers.origin;
    if (origin) {
      if (!allowedOrigins.has(origin)) return send(403, { error: 'Origin not allowed.' });
      response.setHeader('Access-Control-Allow-Origin', origin);
      response.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      response.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    }
    const route = request.url;
    if (request.method === 'GET' && route === '/health') return send(200, { ok: true, version:manifest.version, turnPushKey:turnSender?.publicKey, roundPodium: true, invitationCodes: true, autoReadySupported: true, openingRollSupported: true });
    if (route === '/maintenance/retention' && sweepKey) {
      if (request.method !== 'POST') return send(405, { error:'POST required.' });
      const supplied = Buffer.from(request.headers.authorization ?? '');
      if (supplied.length !== sweepKey.length || !timingSafeEqual(supplied, sweepKey)) return send(403, { error:'Forbidden.' });
      if (sweeping) return send(409, { error:'Cleanup already running.' });
      sweeping = true;
      try { return send(200, await store.sweepRooms()); }
      catch { onError(); return send(503, { error:'Cleanup incomplete. Retry the sweep.' }); }
      finally { sweeping = false; }
    }
    const inviteRoute=['/invite/issue','/invite/find','/invite/claim'].includes(route);
    if (!(turnSender && route==='/turn-alerts') && !inviteRoute && !['/online/session','/online/actions','/online/profiles','/online/list','/online/delete','/online/invite'].includes(route)) return send(404, { error: 'Not found.' });
    if (request.method === 'OPTIONS') return send(204);
    if (request.method !== 'POST') {
      response.setHeader('Allow', 'POST, OPTIONS');
      return send(405, { error: 'Method not allowed.' });
    }

    try {
      if (route === '/invite/find' || route === '/invite/claim') {
        const now=Date.now();
        if(now>=guestWindow){guestWindow=now+minute;guestRequests=0;}
        if(++guestRequests>120) throw new GameError(429,'Too many attempts. Try again in a minute.');
        return send(200,await store.invitations.enter(await readJson(request,512),route==='/invite/claim'));
      }
      const token = request.headers.authorization?.match(/^Bearer ([A-Za-z0-9_.-]{1,6000})$/i)?.[1];
      if (!token) throw new GameError(401, 'A valid Firebase login is required.');
      let claims;
      try {
        claims = await verifyIdToken(token);
      } catch {
        throw new GameError(401, 'A valid Firebase login is required.');
      }
      consume(claims.uid);
      const body = await readJson(request, route === '/online/profiles' ? 340 * 1024 : route === '/online/actions' ? 20 * 1024 : 8192);
      if (route==='/turn-alerts') return send(200,await turnSender.register(claims.uid,body));
      if (route === '/online/profiles' && body.action !== 'profiles') throw new GameError(400,'Expected profile changes.');
      const {admin, solo} = await store.access(claims);
      if (route === '/invite/issue') {
        if (!admin) throw new GameError(403,'Administrator access is required.');
        return send(200,await store.invitations.issue(body));
      }
      if (route === '/online/list' || route === '/online/delete' || route === '/online/invite') {
        if (!admin) throw new GameError(403, 'Administrator access is required.');
        if (route === '/online/list') return send(200, await store.list());
      }
      if (!validGameId(body.gameId)) throw new GameError(400, 'Invalid game ID.');
      if (route === '/online/invite') return send(200, await store.invite(body.gameId, body.slot));
      if (route === '/online/delete') return send(200, await store.delete(body.gameId));
      const result = route === '/online/session' ? await store.session(body.gameId, claims.uid, admin, solo, body.accessScope) :
        await store.action(claims.uid, body, admin, solo);
      return send(200, result);
    } catch (error) {
      if (error instanceof GameError) return send(error.status, { error: error.message });
      onError();
      return send(503, { error: 'The game service could not confirm the request. Try again.' });
    }
  });
}
