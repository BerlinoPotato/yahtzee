import {scoreOptions,scoreTotals,scoresForRound} from './dice-scoring.mjs';

export const strategies = Object.freeze(['balanced','conservative','aggressive','bonus','opportunist','competitive']);

// Group permutations of fair dice. A triple such as 112 has three times
// the weight of 111. This table never samples or accesses the live roller.
const outcomes = [new Map([['',1]])];
for (let n=1; n<=5; n++) {
  const next = new Map();
  for (const [prefix,weight] of outcomes[n-1]) {
    for (let face=1; face<=6; face++) {
      const key = [...prefix,face].sort().join('');
      next.set(key,(next.get(key) || 0)+weight);
    }
  }
  outcomes.push(next);
}

// Every distinct proper subset of a hand represents one legal reroll.
const hands = new Map();
for (const key of outcomes[5].keys()) {
  const holds = new Set(['']);
  for (const digit of key) for (const part of [...holds]) holds.add(part+digit);
  holds.delete(key);
  hands.set(key,{dice:[...key].map(Number),holds});
}

function bestPlan(dice, rolls, scores, style, deficit) {
  const {upper} = scoreTotals(scores);
  const open = category => !scores.some(s=>s.category===category);
  const upperLeft = [1,2,3,4,5,6].filter(face=>open(face-1));
  const hunting = style==='bonus' && upper<63 && upper+5*upperLeft.reduce((a,b)=>a+b,0)>=63;
  const safe = style==='conservative' || (style==='competitive' && deficit<0);
  const bold = style==='aggressive' || (style==='competitive' && deficit>0);
  // Opportunity cost of spending a flexible or high-value box now.
  const reserve = [3,6,9,12,15,18,18,10,14,20,15,6,22];
  function bank(hand) {
    let best;
    for (const {category,value,extra} of scoreOptions(hand,scores)) {
      const top = category<6;
      const bonus = top && upper<63 && upper+value>=63;
      const points = value + 100*extra + (bonus ? 35 : 0);
      let utility = points;
      if (style!=='opportunist' && scores.length<12) {
        utility -= reserve[category]*0.35;
        if (hunting && top) utility += value + (bonus ? 40 : 0);
        if (safe && !points) utility -= 12;
        if (bold && category===11 && value===50) utility += 55;
        if (style==='competitive' && deficit>0 && points>deficit) utility += 8;
      }
      if (!best || utility>best.utility) best={category,utility,points};
    }
    return best;
  }

  // Five equal dice may force a low upper score after a scratched Yahtzee.
  // Opportunist compares all legal rerolls even for these hands.
  const stopEarly = (hand,points) =>
    (style!=='opportunist' && hand[0]===hand[4]) || (safe && points>=25);
  const key = [...dice].sort().join('');
  const now = bank(dice);
  if (rolls===3 || stopEarly(key,now.points)) return now;
  // Keep a made straight while chasing the higher one without losing 30.
  // Opportunist compares even this safe upgrade with the full expected return.
  if (!hunting && style!=='opportunist' && now.category===9 && now.points===30 && open(10)) {
    for (const run of ['2345','1234','3456']) {
      if ([...run].every(face=>key.includes(face))) return {hold:run};
    }
  }
  // Commit to a promising set when the style calls for a long shot.
  for (const face of [6,5,4,3,2,1]) {
    const matching = dice.filter(d=>d===face).length;
    if (matching>=3 && ((bold && open(11)) || (hunting && open(face-1) && upper+5*face>=63))) {
      return {hold:String(face).repeat(matching)};
    }
  }

  // Backward induction. Score each possible hand once, then reuse the
  // expected value of each hold across all hands at the same depth.
  const values = new Map();
  const expectations = [null,new Map(),new Map()];
  function evaluate(hand, left) {
    const {dice,holds} = hands.get(hand);
    if (!values.has(hand)) values.set(hand,bank(dice));
    let best = values.get(hand);
    if (!left || stopEarly(hand,best.points)) return best;
    const cache = expectations[left];
    for (const hold of holds) {
      if (!cache.has(hold)) {
        let sum=0;
        const n=5-hold.length;
        for (const [rest,weight] of outcomes[n]) {
          const result = [...hold,...rest].sort().join('');
          sum += weight*evaluate(result,left-1).utility;
        }
        cache.set(hold,sum/6**n);
      }
      const utility = cache.get(hold) - (safe ? 2 : 0);
      if (utility>best.utility+1e-8) best={hold,utility};
    }
    return best;
  }
  return evaluate(key,3-rolls);
}

export function chooseMove(game, style = game.players[Number(game.turn.slot)].strategy) {
  const {turn,players} = game;
  const seat = Number(turn.slot);
  const current = player=>scoresForRound(game,player.scores);
  const scores = current(players[seat]);

  let deficit=0;
  if (style==='competitive') {
    const totals = players.map((p,i)=>(game.history.at(-1)?.standings[i].runningTotal ?? 0)+scoreTotals(current(p)).grand);
    deficit=Math.max(...totals.filter((_,i)=>i!==seat))-totals[seat];
  }
  const plan=bestPlan(turn.dice,turn.rolls,scores,style,deficit);
  if (plan.hold===undefined) return {type:'score',category:plan.category};
  // Resolve duplicates by original index so toggling a hold cannot change the plan.
  let remaining=plan.hold;
  for (const [index,face] of turn.dice.entries()) {
    const keep=remaining.includes(face);
    if (keep!==turn.held[index]) return {type:'hold',index};
    if (keep) remaining=remaining.replace(face,'');
  }
  return {type:'roll'};
}
