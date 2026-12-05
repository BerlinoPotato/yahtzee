import { FIREBASE_CONFIG, EMULATORS } from './config.js';
import {
  initializeApp, deleteApp, initializeAuth, inMemoryPersistence, connectAuthEmulator,
  createUserWithEmailAndPassword, signInWithEmailAndPassword, updateCurrentUser,
  getDatabase, connectDatabaseEmulator, ref, get, set, update, onValue, goOffline
} from './firebase-sdk.js';
import { advanceMeta, credentialsFor, gameData, newSecret, playerData, problem } from './firebase-model.js';

const issuedPlayers = new Map();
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
  if (route.kind === 'main') return { id: route.id };
  if (route.kind === 'admin') {
    if (await value(db, 'hosts/' + route.id) !== user.uid) throw denial();
    return { id: route.id };
  }
  const link = await value(db, 'links/' + user.uid);
  if (!link) throw denial();
  return { id: link.game, slot: link.slot };
}

async function readCard(db, { id, slot }) {
  const gamePath = 'games/' + id;
  if (slot === undefined) return gameData(id, await value(db, gamePath));
  const [meta, player] = await Promise.all([value(db, gamePath + '/meta'), value(db, gamePath + '/players/' + slot)]);
  return playerData(id, meta, slot, player);
}

export class FirebaseGame {
  constructor(route) {
    this.route = route;
    this.stops = [];
  }

  async identity() {
    if (this.closed) throw problem('Game view closed.', 409);
    if (!this.reader) this.reader = client();
    if (this.route.kind === 'main') return null;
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
      return readCard(db, this.target);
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
    if (slot === undefined) {
      listen(base, raw => onData(gameData(id, raw)));
    } else {
      const uid = this.reader.auth.currentUser.uid;
      listen('owners/' + id + '/' + slot, actual => { if (actual !== uid) onError(denial()); });
      let meta, player;
      const emit = () => { if (meta !== undefined && player !== undefined) onData(playerData(id, meta, slot, player)); };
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
      const secret = newSecret();
      return isolated(null, async ({ auth, db }) => {
        const host = await identify(auth, secret, true);
        await update(ref(db), {
          ['hosts/' + id]: host.uid,
          ['games/' + id + '/meta']: { name: body.name, max_rounds: body.rounds, round: 1, status: 'setup' }
        });
        return { id, secret };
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
      issuedPlayers.set(secret, uid);
      return { id: targetSlot, secret };
    }
    return isolated(user, async ({db}) => {
      if (action === 'advance') return set(ref(db, gamePath + '/meta'), advanceMeta(data.game));
      const playerPath = gamePath + '/players/' + slot;
      if (action === 'name') return set(ref(db, playerPath + '/name'), body.name);
      if (action === 'score') {
        const { round, category, value, extra } = body;
        return set(ref(db, playerPath + '/scores/' + round), { category, value, extra });
      }
      throw problem('Unknown game action.', 400);
    }, true);
  }
}
