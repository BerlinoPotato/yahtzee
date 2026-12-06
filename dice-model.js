// Opposite faces sum to seven. The same normals drive pip geometry and settled orientation.
export const FACE_NORMALS = [null, [0, 1, 0], [0, 0, 1], [1, 0, 0], [-1, 0, 0], [0, 0, -1], [0, -1, 0]];
export const FACE_PIPS = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];

export function scoringDice(dice, score) {
  if (!score.value) return dice.map(() => false);
  if (score.category < 6) return dice.map(face => face === score.category + 1);
  if (score.category === 9 && new Set(dice).size > 1) {
    for (let first = 1; first <= 3; first++) {
      const run = [first,first + 1,first + 2,first + 3];
      if (run.every(face => dice.includes(face))) {
        return dice.map((face,index) => run.includes(face) && dice.indexOf(face) === index);
      }
    }
  }
  return dice.map(() => true);
}

export function scoreRecapEnabled() {
  try { return globalThis.localStorage?.getItem('yahtzee.scoreRecap') !== 'off'; } catch { return true; }
}

export function faceUp(face, yaw = 0) {
  const halfTurn = Math.SQRT1_2;
  const tilts = [null, [0, 0, 0, 1], [-halfTurn, 0, 0, halfTurn], [0, 0, halfTurn, halfTurn],
    [0, 0, -halfTurn, halfTurn], [halfTurn, 0, 0, halfTurn], [1, 0, 0, 0]];
  const [x, y, z, w] = tilts[face] || tilts[1];
  const c = Math.cos(yaw / 2);
  const s = Math.sin(yaw / 2);
  return [c * x + s * z, c * y + s * w, c * z - s * x, c * w - s * y];
}

export function topFace([x, y, z, w]) {
  const worldUp = [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)];
  let best = 1;
  let highest = -Infinity;
  for (let face = 1; face <= 6; face++) {
    const height = FACE_NORMALS[face].reduce((sum, normal, index) => sum + normal * worldUp[index], 0);
    if (height > highest) { highest = height; best = face; }
  }
  return best;
}

export function multiplyRotations([ax, ay, az, aw], [bx, by, bz, bw]) {
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

export function rollFaceOffset(physicalLanding, officialFace) {
  const [x, y, z, w] = faceUp(topFace(physicalLanding));
  return multiplyRotations([-x, -y, -z, w], faceUp(officialFace));
}

function remember(seen, id) {
  if (!id || seen.has(id)) return false;
  seen.add(id);
  if (seen.size > 192) seen.delete(seen.values().next().value);
  return true;
}

function isLive(at, now, maxAge) {
  return at == null || (Number.isFinite(at) && at <= now + 1500 && at >= now - maxAge);
}

export function rollTiming({ rollAt, settlesAt, rollMs }, now = Date.now()) {
  const configured = Number.isFinite(rollMs) && rollMs >= 0 ? rollMs : 900;
  const startsAt = Number.isFinite(rollAt) ? rollAt : Number.isFinite(settlesAt) ? settlesAt - configured : now;
  const endsAt = Number.isFinite(settlesAt) && settlesAt >= startsAt ? settlesAt : startsAt + configured;
  const duration = endsAt - startsAt;
  const elapsed = Math.max(0, Math.min(duration, now - startsAt));
  return { startsAt, endsAt, duration, elapsed, remaining: Math.max(0, endsAt - now) };
}

export function createDicePresentation(now = Date.now) {
  const rolls = new Set();
  const sounds = new Set();
  let previous;
  return (state, visible = true) => {
    const version = state.version ?? previous?.version;
    if (version < previous?.version) return { stale: true };
    const dice = state.dice?.length === 5 && state.dice.every(value => Number.isInteger(value) && value >= 1 && value <= 6)
      ? [...state.dice] : [];
    const held = Array.from({ length: 5 }, (_, index) => Boolean(state.held?.[index]));
    const time = now();
    const timing = rollTiming(state, time);
    const hydrated = Boolean(previous);
    const changedRoll = remember(rolls, state.rollId);
    const sameRoll = previous?.rollId === state.rollId && previous?.turnId === state.turnId;
    const sharedTiming = Number.isFinite(state.rollAt) && Number.isFinite(state.settlesAt);
    const animate = (hydrated || sharedTiming) && visible && changedRoll && timing.remaining > 0 && timing.startsAt <= time + 1500
      ? dice.flatMap((_, index) => held[index] ? [] : [index]) : [];
    const holdChanges = hydrated && visible && sameRoll
      ? held.flatMap((value, index) => value === previous.held[index] ? [] : [{ index, held: value }]) : [];
    const cues = (state.cues || []).filter(cue => remember(sounds, cue.id) && hydrated && visible && !state.silent && isLive(cue.at, time, 4000));
    previous = { version, rollId: state.rollId, turnId: state.turnId, held };
    return { dice, held, animate, timing, holdChanges, cues, yahtzee: dice.length === 5 && dice.every(value => value === dice[0]) };
  };
}
