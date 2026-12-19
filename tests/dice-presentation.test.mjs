import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

const modelPath = new URL('../dice-model.js', import.meta.url);
const audioPath = new URL('../dice-audio.js', import.meta.url);
const model = existsSync(modelPath) ? await import(modelPath) : {};
const audio = existsSync(audioPath) ? await import(audioPath) : {};
const base = { turnId: 'turn-1', version: 1, dice: [1, 3, 5, 2, 4], held: [false, true, false, false, false] };

test('recap identifies scoring dice for upper rows, straights, sums, joker and crosses', () => {
  const hand = [1,2,3,3,4];
  assert.deepEqual(model.scoringDice(hand,{category:2,value:6}), [false,false,true,true,false]);
  assert.deepEqual(model.scoringDice(hand,{category:9,value:30}), [true,true,true,false,true]);
  assert.deepEqual(model.scoringDice(hand,{category:10,value:0}), Array(5).fill(false));
  assert.deepEqual(model.scoringDice(hand,{category:12,value:13}), Array(5).fill(true));
  assert.deepEqual(model.scoringDice([4,4,4,4,4],{category:9,value:30}), Array(5).fill(true));
});

test('the six authoritative faces stay up after arbitrary upright yaw', () => {
  assert.equal(typeof model.faceUp, 'function');
  for (const face of [1, 2, 3, 4, 5, 6]) {
    for (const yaw of [0, 0.37, Math.PI, 5.2]) {
      assert.equal(model.topFace(model.faceUp(face, yaw)), face);
    }
  }
});

test('the same physical landing can display any official face without another turn', () => {
  assert.equal(typeof model.rollFaceOffset, 'function');
  for (const originalTop of [1, 2, 3, 4, 5, 6]) {
    const physicalOrientation = model.faceUp(originalTop, 0.71);
    for (const officialFace of [1, 2, 3, 4, 5, 6]) {
      const offset = model.rollFaceOffset(physicalOrientation, officialFace);
      assert.equal(model.topFace(model.multiplyRotations(physicalOrientation, offset)), officialFace);
    }
  }
});

test('held dice are excluded from the same live reroll in every view', () => {
  assert.equal(typeof model.createDicePresentation, 'function');
  const present = model.createDicePresentation(() => 1000);
  const previous = { ...base, rollId: 'roll-1' };
  assert.deepEqual(present(previous).animate, []);
  const reroll = { ...base, version: 2, rollId: 'roll-2', rollAt: 900, dice: [6, 3, 2, 4, 1] };
  assert.deepEqual(present(reroll).animate, [0, 2, 3, 4]);
  assert.deepEqual(present(reroll).animate, []);
  assert.equal(present(previous).stale, true);
});

test('hydration, hidden events and delayed rolls stay silent and do not replay', () => {
  assert.equal(typeof model.createDicePresentation, 'function');
  const present = model.createDicePresentation(() => 20000);
  const cues = [{ id: 'cue', type: 'your-turn', at: 19000 }];
  assert.deepEqual(present({ ...base, rollId: 'roll-1', cues }).cues, []);
  assert.deepEqual(present({ ...base, rollId: 'roll-2', rollAt: 1000 }).animate, []);
  const latest = { ...base, rollId: 'roll-3', rollAt: 19000, cues: [{ id: 'new', type: 'score', at: 19500 }] };
  const hidden = present(latest, false);
  assert.deepEqual(hidden.animate, []);
  assert.deepEqual(hidden.cues, []);
  const resumed = present(latest, true);
  assert.deepEqual(resumed.animate, []);
  assert.deepEqual(resumed.cues, []);
});

test('a changed hold moves independently and a Yahtzee is recognized without inventing values', () => {
  assert.equal(typeof model.createDicePresentation, 'function');
  const present = model.createDicePresentation();
  present({ ...base, rollId: 'roll-1' });
  const hold = present({ ...base, rollId: 'roll-1', held: [false, false, true, false, false] });
  assert.deepEqual(hold.holdChanges, [{ index: 1, held: false }, { index: 2, held: true }]);
  assert.equal(hold.yahtzee, false);
  const result = present({ ...base, rollId: 'roll-2', dice: [5, 5, 5, 5, 5] });
  assert.equal(result.yahtzee, true);
  assert.deepEqual(result.dice, [5, 5, 5, 5, 5]);
});

test('authoritative timing takes precedence and allows a late viewer to join the live roll', () => {
  assert.equal(typeof model.rollTiming, 'function');
  assert.deepEqual(model.rollTiming({}, 10000), { startsAt: 10000, endsAt: 10900, duration: 900, elapsed: 0, remaining: 900 });
  assert.deepEqual(model.rollTiming({ rollAt: 2000, settlesAt: 7000, rollMs: 3000 }, 5900),
    { startsAt: 2000, endsAt: 7000, duration: 5000, elapsed: 3900, remaining: 1100 });
  assert.equal(model.rollTiming({ rollAt: 2000, settlesAt: 2000, rollMs: 0 }, 2000).remaining, 0);
  const live = { ...base, rollId: 'server-roll', rollAt: 2000, settlesAt: 7000, silent: true };
  assert.deepEqual(model.createDicePresentation(() => 5900)(live).animate, [0, 2, 3, 4]);
  assert.deepEqual(model.createDicePresentation(() => 7001)(live).animate, []);
});

test('timer audio plays each second and final warning at most once per turn', () => {
  assert.equal(typeof audio.createTimerAudio, 'function');
  const tick = audio.createTimerAudio();
  assert.deepEqual(tick('A', 12, 'final'), []);
  assert.deepEqual(tick('A', 10, 'final'), ['warning', 'tick']);
  assert.deepEqual(tick('A', 10, 'throughout'), []);
  assert.deepEqual(tick('A', 9, 'final'), ['tick']);
  assert.deepEqual(tick('A', 8, 'off'), []);
  assert.deepEqual(tick('A', 8, 'final'), []);
  assert.deepEqual(tick('A', 10, 'final'), []);
  assert.deepEqual(tick('B', 10, 'throughout'), ['warning', 'tick']);
});

test('sound preferences clamp invalid values and tolerate unavailable storage and audio', async () => {
  assert.equal(typeof audio.createDiceAudio, 'function');
  const storage = {
    getItem() { return '{"enabled":true,"volume":20,"ticks":"garbage"}'; },
    setItem() { throw new Error('Storage unavailable'); },
  };
  const sound = audio.createDiceAudio({ storage, audioFactory: () => null });
  assert.deepEqual(sound.preferences, { enabled: true, volume: 1, ticks: 'final' });
  assert.equal(await sound.unlock(), false);
  sound.play('throw');
  sound.set({ volume: -2, ticks: 'off' });
  assert.deepEqual(sound.preferences, { enabled: true, volume: 0, ticks: 'off' });
  sound.dispose();
});

test('returning restores interrupted and closed audio without replaying or unmuting', async()=>{
  let ctx, count=0;
  const sound=audio.createDiceAudio({audioFactory:()=>{
    count++;
    return ctx={state:'running',sampleRate:8,createGain:()=>({gain:{},connect(){}}),
      createBuffer:()=>({getChannelData:()=>new Float32Array(8)}),
      async resume(){this.state='running'},async suspend(){this.state='suspended'},async close(){this.state='closed'}};
  }});
  await sound.unlock();
  ctx.state='closed';
  assert.equal(await sound.unlock(),true);
  assert.equal(count,2);
  for(const state of ['suspended','interrupted']){
    ctx.state=state;
    await sound.recover();
    assert.equal(sound.ready,true);
  }
  sound.pause();
  sound.set({volume:0});
  await sound.recover();
  assert.equal(sound.ready,false);
  sound.set({enabled:false,volume:1});
  await sound.recover();
  assert.equal(sound.ready,false);
  sound.dispose();
  await sound.recover();
  assert.equal(count,2);
});
