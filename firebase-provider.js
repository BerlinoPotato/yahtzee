import { FIREBASE_CONFIG, EMULATORS } from './config.js';
import {
  initializeApp, deleteApp, initializeAuth, inMemoryPersistence, connectAuthEmulator,
  createUserWithEmailAndPassword, signInWithEmailAndPassword, updateCurrentUser,
  getDatabase, connectDatabaseEmulator, ref, get, set, update, onValue, goOffline, query, orderByChild, equalTo
} from './firebase-sdk.js';
import { getAdminUser } from './admin-auth.js';
import { advanceMeta, credentialsFor, gameData, newSecret, physicalRoundResult, playerData, problem } from './firebase-model.js';

const sessionInvites = new Map();
export const clearPhysicalInvites = () => sessionInvites.clear();
const inviteKey = (id,slot) => id + '/' + slot;
const denial = () => problem('This private game link is unavailable. Ask the host for a current link.', 403);

function friendly(error, write = false) {
  if (error.status) return error;
  if (/permission.denied/i.test(error.code || error.message)) {
    return write ? problem('The game changed or this action is unavailable. Review the refreshed scorecard.', 409) : denial();
  }
  if (['auth/invalid-credential', 'auth/user-not-found', 'auth/wrong-password', 'auth/user-disabled',
    'auth/invalid-login-credentials'].includes(error.code)) return denial();
  if (error.code === 'auth/too-many-requests') return problem('Too many requests. Please try again later.', 429);
  return problem('Could not reach the game service. Check your connection and try again.', 503);
}

function client() {
  if (!FIREBASE_CONFIG?.databaseURL) throw problem('The game service has not been configured for this site.', 400);
  const app = initializeApp(FIREBASE_CONFIG, 'yahtzee-' + newSecret());
  const auth = initializeAuth(app, { persistence: inMemoryPersistence });
  if (EMULATORS) connectAuthEmulator(auth, 'http://' + EMULATORS.host + ':' + EMULATORS.authPort, { disableWarnings: true });
  const db = getDatabase(app);
  if (EMULATORS) connectDatabaseEmulator(db, EMULATORS.host, EMULATORS.databasePort);
  return { auth, db, close() { goOffline(db); return deleteApp(app); } };
}

async function bounded(operation) {
  let timer;
  try {
    return await Promise.race([operation, new Promise((_, reject) => {
      timer = setTimeout(() => reject(problem('The game service did not reply in time.', 503)), 10000);
    })]);
  } finally { clearTimeout(timer); }
}

// Each command has its own connection. Its optimistic events and offline write queue
// cannot affect the scorecard listener. A cold read has no cached response to fall back to.
async function isolated(user, operation, write = false) {
  if (!navigator.onLine) throw problem('Reconnect to the game service.', 503);
  const fresh = client();
  try {
    if (user) await updateCurrentUser(fresh.auth, user);
    return await bounded(operation(fresh));
  } catch (error) { throw friendly(error, write); }
  finally { await fresh.close(); }
}

async function identify(auth, seed, create = false) {
  const { email, password } = await credentialsFor(seed);
  const sign = create ? createUserWithEmailAndPassword : signInWithEmailAndPassword;
  return (await sign(auth, email, password)).user;
}

const value = async (db, path) => (await get(ref(db, path))).val();

export { client as createFirebaseClient, identify as authenticateSeed, friendly as firebaseError };

async function access(db, user, route) {
  if (route.kind === 'main' || route.kind === 'admin') return { id: route.id };
  const link = await value(db, 'links/' + user.uid);
  if (!link) throw denial();
  return { id: link.game, slot: link.slot };
}

const serverTime = { '.sv': 'timestamp' };

// Previous rules allow approved admins to read hosts but deny the invite vault.
// Only that exact combination selects the old write format.
async function inviteSupport(db,id) {
  try { return {supported:true,invites:await value(db,'physicalInvites/' + id)}; }
  catch (error) {
    if (!/permission.denied/i.test(error.code || error.message)) throw error;
    await value(db,'hosts/' + id);
    return {supported:false};
  }
}

// The first admin visit starts a conservative age clock for an undated legacy
// game. A simultaneous visitor may have supplied the timestamp first.
async function stampLegacy(db, id) {
  const path = 'games/' + id + '/createdAt';
  try { await set(ref(db, path), serverTime); }
  catch (error) { if (!Number.isFinite(await value(db, path))) throw error; }
  return value(db, path);
}

export function listPhysicalGames(user) {
  return isolated(user, async ({ db }) => {
    const games = await value(db, 'games');
    return Promise.all(Object.entries(games || {}).filter(([, game]) => game?.meta).map(async ([id, game]) => ({
      id, name: game.meta.name, createdAt: game.createdAt ?? await stampLegacy(db, id)
    })));
  });
}

export function deletePhysicalGame(user, id) {
  if (!/^[a-f0-9]{32}$/.test(id)) throw problem('Invalid game ID.', 400);
  return isolated(user, async ({ db }) => {
    const links = await get(query(ref(db, 'links'), orderByChild('game'), equalTo(id)));
    const {supported} = await inviteSupport(db,id);
    const changes = { ['retiredPhysical/' + id]: true, ['games/' + id]: null, ['hosts/' + id]: null, ['owners/' + id]: null };
    if (supported) changes['physicalInvites/' + id] = null;
    links.forEach(link => { changes['links/' + link.key] = null; });
    await update(ref(db), changes);
  }, true);
}

async function readCard(db, { id, slot }) {
  const gamePath = 'games/' + id;
  if (slot === undefined) {
    const raw = await value(db, gamePath);
    if (raw?.meta && raw.createdAt == null) await stampLegacy(db, id);
    return routeCard(id, slot, raw);
  }
  const meta = await value(db,gamePath + '/meta');
  if (meta?.ruleset === 'column13') return routeCard(id,slot,await value(db,gamePath));
  return playerData(id,meta,slot,await value(db,gamePath + '/players/' + slot));
}

function routeCard(id, slot, raw) {
  const card = gameData(id, raw);
  if (slot === undefined) return card;
  const player = card.players.find(item => item.id === slot);
  if (!player) throw denial();
  return {game:card.game, player, players:card.players, roundResult:physicalRoundResult(card.game,card.players)};
}

export class FirebaseGame {
  constructor(route) {
    this.route = route;
    this.stops = [];
  }

  async identity() {
    if (this.closed) throw problem('Game view closed.', 409);
    if (!this.reader) this.reader = client();
    if (this.route.kind === 'main' || this.route.kind === 'admin') {
      const user = await getAdminUser();
      await updateCurrentUser(this.reader.auth, user);
      return user;
    }
    if (!this.login) this.login = bounded(identify(this.reader.auth, this.route.secret)).catch(error => {
      this.login = null;
      throw friendly(error);
    });
    return this.login;
  }

  async read() {
    const user = await this.identity();
    return isolated(user, async ({ db }) => {
      this.target = await access(db, user, this.route);
      const result = await readCard(db, this.target);
      if (this.route.kind === 'admin') {
        const {supported,invites} = await inviteSupport(db,this.target.id);
        if (this.supported !== undefined && this.supported !== supported) this.stopWatching();
        this.supported = supported;
        result.readySupported = supported;
        result.inviteSlots = supported ? this.availableInvites(invites,await value(db,'owners/' + this.target.id)) :
          this.temporarySlots(result.players);
      }
      this.column = result.game.ruleset === 'column13';
      return result;
    });
  }

  temporarySlots(players) {
    return players.filter(p=>sessionInvites.has(inviteKey(this.target.id,p.id))).map(p=>p.id);
  }

  availableInvites(invites,owners) {
    return Object.keys(invites || {}).filter(slot => invites[slot].uid === owners?.[slot]);
  }

  watch(onData, onConnection, onError) {
    if (this.closed || this.stops.length || !this.target) return;
    const { id, slot } = this.target;
    const db = this.reader.db;
    const listen = (path, receive) => {
      this.stops.push(onValue(ref(db, path), snap => {
        try { receive(snap.val()); } catch (error) { onError(friendly(error)); }
      }, error => onError(friendly(error))));
    };
    listen('.info/serverTimeOffset', offset => { this.clockOffset = Number(offset) || 0; });
    listen('.info/connected', connected => onConnection(Boolean(connected)));
    const base = 'games/' + id;
    if (slot !== undefined) {
      const uid = this.reader.auth.currentUser.uid;
      listen('owners/' + id + '/' + slot, actual => { if (actual !== uid) onError(denial()); });
    }
    if (this.route.kind === 'admin' && !this.supported) {
      listen(base,raw => {
        const card = routeCard(id,slot,raw);
        onData({...card,readySupported:false,inviteSlots:this.temporarySlots(card.players)});
      });
    } else if (this.route.kind === 'admin') {
      let card,invites,owners;
      const emit = () => {
        if (card && invites !== undefined && owners !== undefined) onData({...card,readySupported:true,inviteSlots:this.availableInvites(invites,owners)});
      };
      listen(base,raw => { card = routeCard(id,slot,raw); emit(); });
      listen('physicalInvites/' + id,raw => { invites = raw; emit(); });
      listen('owners/' + id,raw => { owners = raw; emit(); });
    } else if (slot === undefined || this.column) listen(base, raw => onData(routeCard(id, slot, raw)));
    else {
      let meta, player;
      const emit = () => { if (meta !== undefined && player !== undefined) onData(playerData(id,meta,slot,player)); };
      listen(base + '/meta', next => { meta = next; emit(); });
      listen(base + '/players/' + slot, next => { player = next; emit(); });
    }
  }

  stopWatching() { for (const stop of this.stops.splice(0)) stop(); }

  close() {
    this.closed = true;
    this.stopWatching();
    this.reader?.close();
  }

  async currentInvite(slot) {
    const user = await this.identity();
    return isolated(user, async ({db}) => {
      const key = inviteKey(this.route.id,slot);
      const entry = this.supported ? await value(db,'physicalInvites/' + key) : sessionInvites.get(key);
      const uid = await value(db, 'owners/' + this.route.id + '/' + slot);
      if (entry && entry.uid === uid) return entry.secret;
      sessionInvites.delete(key);
      throw problem('This player has no recoverable current link. Use Generate new link to replace it.',409);
    });
  }

  async change(action, body, data) {
    if (action === 'create') {
      const id = newSecret();
      const host = await getAdminUser();
      return isolated(host, async ({ db }) => {
        const {supported} = await inviteSupport(db,id);
        await update(ref(db), {
          ...(supported ? {['games/' + id + '/readyGate']:true} : {}),
          ['hosts/' + id]: host.uid,
          ['games/' + id + '/createdAt']: serverTime,
          ['games/' + id + '/meta']: { name: body.name, max_rounds: body.rounds, ruleset: 'column13', round: 1, status: 'setup' }
        });
        return { id, secret: id };
      }, true);
    }
    const user = await this.identity();
    const { id, slot } = this.target;
    const gamePath = 'games/' + id;
    if (action === 'add' || action === 'rotate') {
      const add = action === 'add';
      if (add && data.players.length >= 20) throw problem('This game already has 20 players.', 409);
      const targetSlot = add ? String(data.players.length) : body.player;
      const secret = newSecret();
      const uid = await isolated(null, async ({auth}) => (await identify(auth, secret, true)).uid);
      const changes = {
        ['owners/' + id + '/' + targetSlot]: uid,
        ...(this.supported ? {['physicalInvites/' + id + '/' + targetSlot]:{uid,secret}} : {}),
        ['links/' + uid]: { game: id, slot: targetSlot }
      };
      if (add) changes[gamePath + '/players/' + targetSlot + '/name'] = body.name;
      await isolated(user, ({db}) => update(ref(db), changes), true);
      if (!this.supported && !this.closed) sessionInvites.set(inviteKey(id,targetSlot),{uid,secret});
      return { id: targetSlot };
    }
    return isolated(user, async ({db}) => {
      if (action === 'enable-ready') return set(ref(db,gamePath + '/readyGate'),true);
      if (action === 'ready') {
        const {game} = data;
        const path = 'ready/' + game.round + '/' + slot;
        if (game.readySlots.includes(slot)) return;
        // A simultaneous tap can turn a partial acknowledgement into the last one.
        // Rules allow exactly one of these writes for a still-pending seat.
        if (game.readySlots.length < game.seatCount - 1) {
          try { await set(ref(db,gamePath + '/' + path),true); return; }
          catch (error) { if (!/permission.denied/i.test(error.code || error.message)) throw error; }
        }
        try { return await update(ref(db,gamePath),{[path]:true,meta:advanceMeta(game)}); }
        catch (error) {
          // Another device for the same seat may already have completed this tap.
          if (/permission.denied/i.test(error.code || error.message) && await value(db,gamePath + '/' + path) === true) return;
          throw error;
        }
      }
      if (action === 'advance') return set(ref(db, gamePath + '/meta'), advanceMeta(data.game));
      if (action === 'profile') {
        const changes = {};
        for (const entry of body.changes ?? [body]) {
          const targetSlot = slot ?? entry.slot;
          if (!/^(?:[0-9]|1[0-9])$/.test(targetSlot) || targetSlot !== entry.slot) throw denial();
          for (const key of ['name','avatar','diceSet']) {
            if (entry[key] !== undefined) changes[targetSlot+'/'+key] = entry[key];
          }
        }
        return update(ref(db, gamePath + '/players'), changes);
      }
      const playerPath = gamePath + '/players/' + slot;
      if (action === 'name') return set(ref(db, playerPath + '/name'), body.name);
      if (action === 'score') {
        const { round, category, value, extra } = body;
        if (data.game.ruleset === 'column13') {
          const game = data.game;
          const closesRound = game.readyGate && body.ordinal === 13 && game.lastSlot === slot;
          const record = {category,value,extra,ordinal:body.ordinal,...(body.crossed ? {crossed:true} : {}),
            ...(closesRound ? {confirmedAt:serverTime} : {})};
          const updates = {['players/' + slot + '/cards/' + round + '/' + body.ordinal]:record};
          if (closesRound && round === game.max_rounds) updates.meta = advanceMeta(game);
          return update(ref(db,gamePath),updates);
        }
        return set(ref(db, playerPath + '/scores/' + round), { category, value, extra });
      }
      throw problem('Unknown game action.', 400);
    }, true);
  }
}
