import { FIREBASE_CONFIG, EMULATORS } from './config.js';
import {
  initializeApp, deleteApp, initializeAuth, inMemoryPersistence, connectAuthEmulator,
  createUserWithEmailAndPassword, signInWithEmailAndPassword, updateCurrentUser,
  getDatabase, connectDatabaseEmulator, ref, get, set, update, onValue, goOffline, query, orderByChild, equalTo
} from './firebase-sdk.js';
import { getAdminUser } from './admin-auth.js';
import { advanceMeta, credentialsFor, gameData, newSecret, physicalRoundResult, playerData, problem } from './firebase-model.js';

const issuedPlayers = new Map();
export const clearPhysicalInvites = () => issuedPlayers.clear();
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
    const changes = { ['retiredPhysical/' + id]: true, ['games/' + id]: null, ['hosts/' + id]: null, ['owners/' + id]: null };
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
  return {game:card.game, player, roundResult:physicalRoundResult(card.game,card.players)};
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
      this.column = result.game.ruleset === 'column13';
      return result;
    });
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
    listen('.info/connected', connected => onConnection(Boolean(connected)));
    const base = 'games/' + id;
    if (slot !== undefined) {
      const uid = this.reader.auth.currentUser.uid;
      listen('owners/' + id + '/' + slot, actual => { if (actual !== uid) onError(denial()); });
    }
    if (slot === undefined || this.column) listen(base, raw => onData(routeCard(id, slot, raw)));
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

  async verifyPlayer(slot, seed) {
    const user = await this.identity();
    const uid = await isolated(user, ({ db }) => value(db, 'owners/' + this.route.id + '/' + slot));
    if (!uid || uid !== issuedPlayers.get(seed)) throw denial();
  }

  async change(action, body, data) {
    if (action === 'create') {
      const id = newSecret();
      const host = await getAdminUser();
      return isolated(host, async ({ db }) => {
        await update(ref(db), {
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
        ['links/' + uid]: { game: id, slot: targetSlot }
      };
      if (add) changes[gamePath + '/players/' + targetSlot + '/name'] = body.name;
      await isolated(user, ({db}) => update(ref(db), changes), true);
      if (!this.closed) issuedPlayers.set(secret, uid);
      return { id: targetSlot, secret };
    }
    return isolated(user, async ({db}) => {
      if (action === 'advance') return set(ref(db, gamePath + '/meta'), advanceMeta(data.game));
      if (action === 'profile') {
        const targetSlot = slot ?? body.slot;
        if (!/^(?:[0-9]|1[0-9])$/.test(targetSlot) || targetSlot !== body.slot) throw denial();
        const changes = {};
        if (body.name !== undefined) changes.name = body.name;
        if (body.avatar !== undefined) changes.avatar = body.avatar;
        return update(ref(db, gamePath + '/players/' + targetSlot), changes);
      }
      const playerPath = gamePath + '/players/' + slot;
      if (action === 'name') return set(ref(db, playerPath + '/name'), body.name);
      if (action === 'score') {
        const { round, category, value, extra } = body;
        if (data.game.ruleset === 'column13') {
          return set(ref(db, playerPath + '/cards/' + round + '/' + body.ordinal), {
            category, value, extra, ordinal: body.ordinal, ...(body.crossed ? { crossed:true } : {})
          });
        }
        return set(ref(db, playerPath + '/scores/' + round), { category, value, extra });
      }
      throw problem('Unknown game action.', 400);
    }, true);
  }
}
