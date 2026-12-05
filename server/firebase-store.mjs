import { randomInt } from 'node:crypto';
import { elapse, session, transition } from './turn-engine.mjs';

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
    async session(gameId, uid) {
      const snapshot = await games.child(gameId).get();
      return session(snapshot.val(), uid);
    },

    action(uid, command) {
      // Retries of this transaction evaluate with the same dice and clock.
      const attempt = context();
      return transact(command.gameId, current => transition(current, uid, command, attempt));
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
