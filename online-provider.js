import { createFirebaseClient, authenticateSeed, firebaseError } from './firebase-provider.js';
import { newSecret, problem } from './firebase-model.js';
import { ref, onValue, get } from './firebase-sdk.js';

// Raw invite seeds are available for sharing only in this host page's lifetime.
const invites = new Map();
const inviteKey = (id, slot) => id + '/' + slot;

export class OnlineService {
  constructor(route, endpoint) {
    this.route = route;
    this.endpoint = endpoint.replace(/\/+$/, '');
    this.listeners = [];
  }

  connection() {
    if (this.closed) throw problem('This game view has closed.', 409);
    if (!this.client) this.client = createFirebaseClient();
    return this.client;
  }

  async login() {
    if (!this.sessionUser) {
      this.sessionUser = authenticateSeed(this.connection().auth,this.route.secret).catch(error => {
        this.sessionUser = null;
        throw firebaseError(error);
      });
    }
    return this.sessionUser;
  }

  async post(path, body, user) {
    if (!navigator.onLine) throw problem('Reconnect to the game server.', 503);
    const token = await user.getIdToken();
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
    if (this.route.kind === 'main') {
      const client = createFirebaseClient();
      try {
        const snap = await get(ref(client.db,'onlineGames/' + this.route.id + '/public'));
        if (!snap.exists()) throw problem('Game not found.',404);
        return { public:snap.val(), role:'main' };
      } catch (error) { throw firebaseError(error); }
      finally { await client.close(); }
    }
    const user = await this.login();
    const result = await this.post('session',{gameId:this.route.id},user);
    if (result.role !== (this.route.kind === 'admin' ? 'admin' : 'player')) throw problem('This private invitation is unavailable.',403);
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

  hasInvite(slot) { return invites.has(inviteKey(this.route.id,slot)); }

  async verifyInvite(slot) {
    const key = inviteKey(this.route.id,slot), seed = invites.get(key);
    if (!seed) throw problem('Replace the link to share a new invitation.',404);
    const client = createFirebaseClient();
    try {
      const player = await authenticateSeed(client.auth,seed);
      const result = await this.post('session',{gameId:this.route.id},player);
      if (result.role !== 'player' || String(result.slot) !== String(slot) || invites.get(key) !== seed) {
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
    const gameId = action === 'create' ? newSecret() : this.route.id;
    const body = {action,gameId,requestId:newSecret(),...params};
    if (game) body.version = game.version;
    if (['roll','hold','select','confirm','extend','resolve-timeout'].includes(action)) body.turnId = game.turn.id;
    const command = { body };
    if (action === 'create') {
      command.seed = newSecret();
      try { command.user = await authenticateSeed(this.connection().auth, command.seed,true); }
      catch (error) { throw firebaseError(error); }
    } else {
      command.user = await this.login();
      if (action === 'add' || action === 'rotate') {
        const player = createFirebaseClient();
        command.seed = newSecret();
        try { body.playerUid = (await authenticateSeed(player.auth,command.seed,true)).uid; }
        catch (error) { throw firebaseError(error); }
        finally { await player.close(); }
        command.previousSlots = game.players.map(p => p.id);
      }
    }
    return command;
  }

  async send(command) {
    const result = await this.post('actions',command.body,command.user);
    const {action,gameId} = command.body;
    if (action === 'add' || action === 'rotate') {
      const slot = action === 'rotate' ? command.body.slot : result.slot ??
        Object.values(result.public.players).find(p => !command.previousSlots.includes(String(p.id)))?.id;
      if (slot != null) invites.set(inviteKey(gameId,slot),command.seed);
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
