const lifetime = 72 * 3600000;
const batch = 25;
const linkBatch = 100;
const timestamp = value => Number.isSafeInteger(value) && value > 0;

export function creationTime(record) {
  const game = record.public;
  const created = Object.values(game.events ?? {}).find(event => event?.type === 'game-created');
  return [game.createdAt, created?.at, record.firstObservedAt].find(timestamp);
}

function children(snapshot) {
  const rows = [];
  snapshot.forEach(child => { rows.push(child); });
  return rows;
}

// Deleted Online rooms keep a consumed ID with no public data. Page past
// these when finding undated legacy rooms, including across service restarts.
async function dateLegacyRooms(db, path, field, now) {
  const cursor = db.ref('retentionCursors/' + path);
  const after = (await cursor.get()).val();
  let query = db.ref(path).orderByChild(field);
  query = after ? query.startAfter(null, after) : query.startAt(null);
  const rows = children(await query.endAt(null).limitToFirst(batch).get());
  for (const row of rows) {
    const online = path === 'onlineGames';
    if (!row.child(online ? 'public' : 'meta').exists()) continue;
    await row.ref.transaction(current => {
      if (online && current?.public && current.public.createdAt == null) {
        current.public.createdAt = creationTime(current) ?? now;
      } else if (!online && current?.meta && current.createdAt == null) {
        current.createdAt = now;
      }
      return current;
    }, undefined, false);
  }
  await cursor.set(rows.length === batch ? rows.at(-1).key : null);
}

async function retirePhysical(db, ref, cutoff) {
  // Freeze room and roster writes before looking up current and rotated
  // invitations. An interrupted cleanup resumes from the indexed marker.
  const frozen = await ref.transaction(room => {
    if (room?.meta && timestamp(room.createdAt) && room.createdAt <= cutoff) {
      return {retiring:true, createdAt:room.createdAt};
    }
    return room;
  }, undefined, false);
  if (!frozen.snapshot.child('retiring').val()) return false;
  const id = ref.key;
  const links = children(await db.ref('links').orderByChild('game').equalTo(id).limitToFirst(linkBatch + 1).get());
  await Promise.all(links.slice(0,linkBatch).map(link => link.ref.transaction(current =>
    current?.game === id ? null : current, undefined, false)));
  if (links.length > linkBatch) return false;
  await db.ref().update({
    ['retiredPhysical/' + id]: true, ['games/' + id]: null,
    ['hosts/' + id]: null, ['owners/' + id]: null, ['physicalInvites/' + id]: null
  });
  return true;
}

export async function sweepRooms(db, now = Date.now()) {
  const cutoff = now - lifetime;
  const result = {physical:0, online:0};
  for (const [path, field] of [['games','createdAt'], ['onlineGames','public/createdAt']]) {
    await dateLegacyRooms(db, path, field, now);
    const due = children(await db.ref(path).orderByChild(field).startAt(1).endAt(cutoff).limitToFirst(batch).get());
    for (const row of due) {
      if (path === 'games') {
        if (await retirePhysical(db, row.ref, cutoff)) result.physical++;
      } else {
        const removed = await row.ref.transaction(current => {
          if (current?.public && timestamp(current.public.createdAt) && current.public.createdAt <= cutoff) {
            return {deleted:true};
          }
          return current;
        }, undefined, false);
        if (removed.snapshot.child('deleted').val()) result.online++;
      }
    }
  }
  return result;
}
