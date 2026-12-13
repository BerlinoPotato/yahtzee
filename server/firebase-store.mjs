import {invitationService} from './invitation-codes.mjs';
import { randomInt } from 'node:crypto';
import { elapse, GameError, session, transition } from './turn-engine.mjs';

import { creationTime, sweepRooms } from './retention.mjs';

function summary(record) {
  return {id: record.public.id, name: record.public.name, createdAt: creationTime(record)};
}

function context() {
  return { now: Date.now(), dice: Array.from({ length: 5 }, () => randomInt(1, 7)) };
}

export function firebaseStore(database) {
  const games = database.ref('onlineGames');

  async function transact(gameId, work) {
    let outcome;
    const result = await games.child(gameId).transaction(current => {
      try {
        outcome = work(current);
        return outcome.record;
      } catch (error) {
        outcome = { error };
        // Still compare against the server: the SDK may call with a cold,
        // empty cache or a state superseded by another server process.
        return current;
      }
    }, undefined, false);
    if (outcome.error) throw outcome.error;
    if (!result.committed) throw new Error('Game transaction was aborted.');
    return outcome.response;
  }

  return {
    invitations: invitationService(database),
    sweepRooms: () => sweepRooms(database),

    async access(claims) {
      const email = claims.email;
      if (claims.firebase?.sign_in_provider !== 'google.com' || claims.email_verified !== true ||
          typeof email !== 'string' || !email.length || /[,#$\[\]\/\u0000-\u001f\u007f]/u.test(email)) {
        return {admin:false, solo:false};
      }
      const key = email.toLowerCase().replaceAll('.', ',');
      const [admin, solo] = await Promise.all(['adminEmails','soloPlayerEmails'].map(
        list => database.ref(list).child(key).get()
      ));
      return {admin:admin.val() === true, solo:solo.val() === true};
    },

    async list() {
      const snapshot = await games.orderByChild('public/version').startAt(1).get();
      const rows = [];
      snapshot.forEach(child => {
        const record = child.val();
        if (creationTime(record)) rows.push(summary(record));
        else rows.push(transact(child.key, current => {
          if (!current?.public) return { record: current, response: null };
          if (!creationTime(current)) current.firstObservedAt = Date.now();
          return { record: current, response: summary(current) };
        }));
      });
      return (await Promise.all(rows)).filter(Boolean);
    },

    delete(gameId) {
      return transact(gameId, current => {
        if (!current?.public) throw new GameError(404, 'Game not found.');
        // Keep only the consumed ID so an old create retry cannot revive this room.
        return {record: {deleted:true}, response: {deleted:true}};
      });
    },

    async invite(gameId, slot) {
      if (typeof slot !== 'string' || !/^(?:[0-9]|1[0-9])$/.test(slot)) throw new GameError(400, 'Invalid player slot.');
      const room = await games.child(gameId).get();
      const invite = room.child('invites').child(slot).val();
      if (!invite || invite.uid !== room.child('owners').child(slot).val()) {
        throw new GameError(404, 'Replace this legacy link once to enable sharing.');
      }
      return {seed:invite.seed};
    },

    async session(gameId, uid, admin, solo, accessScope) {
      const snapshot = await games.child(gameId).get();
      return session(snapshot.val(), uid, admin, solo, accessScope);
    },

    action(uid, command, admin, solo) {
      // Retries of this transaction evaluate with the same dice and clock.
      const attempt = context();
      return transact(command.gameId, current => transition(current, uid, command, attempt, admin, solo));
    },

    expire(gameId) {
      const attempt = context();
      return transact(gameId, current => ({ record: elapse(current, attempt) }));
    },

    watchDeadline(onDeadline, onError) {
      const query = games.orderByChild('nextDeadlineAt').startAt(1).limitToFirst(1);
      const listener = query.on('value', snapshot => {
        let due;
        snapshot.forEach(game => {
          due = { id: game.key, at: game.child('nextDeadlineAt').val() };
        });
        onDeadline(due);
      }, onError);
      return () => query.off('value', listener);
    }
  };
}

export function watchDeadlines(store, onError) {
  let timer, due, working, stopped;

  function schedule(minDelay = 0) {
    clearTimeout(timer);
    if (stopped || working || !due) return;
    timer = setTimeout(async () => {
      working = true;
      try {
        await store.expire(due.id);
      } catch {
        onError();
      } finally {
        working = false;
        schedule(200);
      }
    }, Math.min(2147483647, Math.max(minDelay, due.at - Date.now())));
    timer.unref();
  }

  const stopListening = store.watchDeadline(next => {
    due = next;
    schedule();
  }, onError);

  return () => {
    stopped = true;
    clearTimeout(timer);
    stopListening();
  };
}
