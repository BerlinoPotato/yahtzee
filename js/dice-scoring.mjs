/** Category indices match the original scorecard and its persisted records. */
export function scoreOptions(dice, scores = []) {
  if (!Array.isArray(dice) || dice.length !== 5 ||
      !Array.from(dice).every(face => Number.isInteger(face) && face >= 1 && face <= 6)) {
    throw new RangeError('Enter five die values from 1 to 6.');
  }
  const used = new Map(scores.map(entry => [entry.category, entry.value]));
  const counts = Array(6).fill(0);
  for (const face of dice) counts[face - 1]++;
  const sum = dice.reduce((total, face) => total + face, 0);
  const largest = Math.max(...counts);
  const joker = largest === 5 && used.has(11);
  const extra = Number(joker && used.get(11) === 50);
  const faces = counts.map((count, i) => count ? String(i + 1) : '-').join('');
  const values = [
    ...counts.map((count, i) => count * (i + 1)),
    largest >= 3 ? sum : 0, largest >= 4 ? sum : 0,
    joker || (largest === 3 && counts.includes(2)) ? 25 : 0,
    joker || /1234|2345|3456/.test(faces) ? 30 : 0,
    joker || /12345|23456/.test(faces) ? 40 : 0,
    largest === 5 ? 50 : 0, sum
  ];
  const available = values.map((value, category) => ({category, value, extra}))
    .filter(option => !used.has(option.category));
  if (!joker) return available;
  const matching = dice[0] - 1;
  if (!used.has(matching)) return available.filter(option => option.category === matching);
  const lower = available.filter(option => option.category >= 6);
  return lower.length ? lower : available;
}

export function scoreTotals(scores) {
  let upper = 0;
  let lower = 0;
  let extra = 0;
  for (const entry of scores) {
    if (entry.category < 6) upper += entry.value;
    else lower += entry.value;
    if (entry.extra === 1) extra += 100;
  }
  const upperBonus = upper >= 63 ? 35 : 0;
  return { upper, lower, upperBonus, extra, grand: upper + lower + upperBonus + extra };
}
export function scoresForRound(game, scores, round = game.round) {
  return game.ruleset === 'column13' ? scores.filter(score => score.round === round) : scores;
}

export function gameTotals(game, scores) {
  if (game.ruleset !== 'column13') return scoreTotals(scores);
  const total = scoreTotals([]);
  for (const round of new Set(scores.map(score => score.round))) {
    const column = scoreTotals(scoresForRound(game, scores, round));
    for (const key of Object.keys(total)) total[key] += column[key];
  }
  return total;
}
