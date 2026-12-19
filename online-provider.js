import { createFirebaseClient, authenticateSeed, firebaseError } from './firebase-provider.js';
import { newSecret, problem } from './firebase-model.js';
import { getAdminUser, soloAccess } from './admin-auth.js';
import { ONLINE_ENDPOINT } from './config.js';
import { ref, get, onValue, updateCurrentUser } from './firebase-sdk.js';

// Older servers can share a newly issued invitation only during this page's lifetime.
const invites = new Map();
const inviteKey = (id, slot) => id + '/' + slot;

export class OnlineService {
  constructor(route, endpoint) {
    this.route = route;
    this.accessScope = route.kind && route.kind !== 'play' && !route.solo ? 'admin' : undefined;
    this.endpoint = endpoint.replace(/\/+$/, '');
    this.listeners = [];
  }

  connection() {
    if (this.closed) throw problem('This game view has closed.', 409);
    if (!this.client) this.client = createFirebaseClient();
    return this.client;
  }

  async login() {
    if (this.route.solo || this.route.kind !== 'play') {
      const user = await (this.route.solo ? soloAccess.getUser() : getAdminUser());
      const auth = this.connection().auth;
      if (auth.currentUser?.uid !== user.uid) await updateCurrentUser(auth, user);
      return user;
    }
    if (!this.sessionUser) {
      this.sessionUser = authenticateSeed(this.connection().auth,this.route.secret).catch(error => {
        this.sessionUser = null;
        throw firebaseError(error);
      });
    }
    return this.sessionUser;
  }

  async post(path, body, user, stillVisible) {
    if (!navigator.onLine) throw problem('Reconnect to the game server.', 503);
    const token = await user.getIdToken();
    if (stillVisible && !stillVisible()) return null;
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(),12000);
    try {
      const response = await fetch(this.endpoint + '/online/' + path, {
        method:'POST', cache:'no-store', credentials:'omit', redirect:'error', referrerPolicy:'no-referrer',
        headers:{'Content-Type':'application/json', Authorization:'Bearer ' + token},
        body:JSON.stringify(body), signal:abort.signal
      });
      const data = await response.json();
      if (!response.ok) throw problem(typeof data.error === 'string' ? data.error : 'The game server rejected the request.',response.status);
      return data;
    } catch (error) {
      if (error.status) throw error;
      throw problem('The game server did not reply. Reconnect to check the action.',503);
    } finally { clearTimeout(timer); }
  }

  async session() {
    const user = await this.login();
    if (this.route.kind === 'main' && !this.endpoint) {
      try {
        const snapshot = await get(ref(this.connection().db,'onlineGames/' + this.route.id + '/public'));
        if (!snapshot.exists()) throw problem('Game not found.',404);
        return {role:'main',public:snapshot.val()};
      } catch (error) { throw firebaseError(error); }
    }
    const result = await this.post('session',{gameId:this.route.id,accessScope:this.accessScope},user);
    if (this.route.kind === 'main' && result.role === 'admin') return {public:result.public,role:'main'};
    if (result.role !== (this.route.kind === 'play' ? 'player' : 'admin')) throw problem('This private invitation is unavailable.',403);
    return result;
  }

  watch(onData,onConnection,onOffset,onError) {
    if (this.listeners.length || this.closed) return;
    const db = this.connection().db;
    const listen = (path, update) => this.listeners.push(onValue(ref(db,path), snap => update(snap.val()),
      error => onError(firebaseError(error))));
    listen('.info/connected', onConnection);
    listen('.info/serverTimeOffset',offset => onOffset(Number(offset)||0));
    listen('onlineGames/' + this.route.id + '/public', raw => {
      if (raw) onData(raw); else onError(problem('Game not found.',404));
    });
  }

  hasInvite(slot) { return this.savedSlots?.has(String(slot)) || invites.has(inviteKey(this.route.id,slot)); }

  updateInviteAvailability(players) {
    this.savedSlots = new Set(players.filter(p => p.inviteSaved === true).map(p => String(p.id)));
  }

  async verifyInvite(slot) {
    if (this.route.kind !== 'admin') throw problem('Administrator access is required.',403);
    const admin = await this.login();
    const key = inviteKey(this.route.id,slot);
    const saved = this.savedSlots?.has(String(slot));
    let seed;
    if (saved) {
      const result = await this.post('invite',{gameId:this.route.id,slot:String(slot)},admin);
      seed = result.seed;
    } else {
      await this.post('session',{gameId:this.route.id,accessScope:'admin'},admin);
      seed = invites.get(key);
    }
    if (!seed) throw problem('Replace the link to share a new invitation.',404);
    const client = createFirebaseClient();
    try {
      const player = await authenticateSeed(client.auth,seed);
      const result = await this.post('session',{gameId:this.route.id},player);
      if (result.role !== 'player' || String(result.slot) !== String(slot) || (!saved && invites.get(key) !== seed)) {
        throw problem('This invitation has been replaced.',403);
      }
      return seed;
    } catch (error) {
      const problem = firebaseError(error);
      if ([401,403,404].includes(problem.status) && invites.get(key) === seed) invites.delete(key);
      throw problem;
    } finally { await client.close(); }
  }

  async prepare(action, params, game) {
    const gameId = ['create','create-solo'].includes(action) ? newSecret() : this.route.id;
    const body = {action,gameId,requestId:newSecret(),...params,accessScope:this.accessScope};
    if (game) body.version = game.version;
    if (['roll','hold','select','confirm','extend','resolve-timeout'].includes(action)) body.turnId = game.turn.id;
    const command = {body, user:await this.login()};
    if (action === 'add' || action === 'rotate' || (action === 'create-solo' && this.route.inviteSolo)) {
      const player = createFirebaseClient();
      command.seed = newSecret();
      body.inviteSeed = command.seed;
      try { body.playerUid = (await authenticateSeed(player.auth,command.seed,true)).uid; }
      catch (error) { throw firebaseError(error); }
      finally { await player.close(); }
      if (action === 'add') command.previousSlots = game.players.map(p => p.id);
    }
    return command;
  }

  async send(command, stillVisible) {
    const result = await this.post(command.body.action === 'profiles' ? 'profiles' : 'actions',command.body,command.user,stillVisible);
    const {action,gameId} = command.body;
    if (!this.closed && command.seed) {
      const slot = action === 'rotate' ? command.body.slot : result.slot ??
        Object.values(result.public.players).find(p => !command.previousSlots.includes(String(p.id)))?.id;
      if (slot != null && !Object.values(result.public.players).find(p => String(p.id) === String(slot))?.inviteSaved) {
        invites.set(inviteKey(gameId,slot),command.seed);
      }
    }
    return result;
  }

  stopWatching() { for (const stop of this.listeners.splice(0)) stop(); }
  close() {
    this.closed = true;
    this.stopWatching();
    this.client?.close();
  }
}

export function clearOnlineInvites() { invites.clear(); }

export function listOnlineGames(user) {
  if (!ONLINE_ENDPOINT) return Promise.resolve([]);
  return new OnlineService({}, ONLINE_ENDPOINT).post('list', {}, user);
}

export async function deleteOnlineGame(user, id) {
  if (!ONLINE_ENDPOINT) throw problem('The Online service is unavailable.',503);
  const result = await new OnlineService({}, ONLINE_ENDPOINT).post('delete', {gameId:id}, user);
  for (const key of invites.keys()) if (key.startsWith(id + '/')) invites.delete(key);
  return result;
}
