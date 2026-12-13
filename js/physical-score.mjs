import {scoreOptions} from './dice-scoring.mjs';

export function scoreChoices(category) {
  if (category < 6) return Array.from({length:6}, (_, i) => i * (category + 1));
  if (category >= 8 && category <= 11) return [0, [25,30,40,50][category - 8]];
  return [0, ...Array.from({length:26}, (_, i) => i + 5)];
}

export function handPoints(category, hand, history) {
  const known = hand.filter(Boolean);
  if (known.length === 5)
    return scoreOptions(known, history).find(option => option.category === category)?.value ?? null;
  if (category < 6) return known.filter(face => face === category + 1).length * (category + 1);
  const sum = known.reduce((a,b) => a+b,0);
  if (category === 12) return sum;
  if (category === 6 || category === 7) {
    const needed = category === 6 ? 3 : 4;
    return known.some(face => known.filter(n => n === face).length >= needed) ? sum : 0;
  }
  if (category === 9 && [1,2,3].some(start => [start,start+1,start+2,start+3].every(n => known.includes(n)))) return 30;
  return 0;
}
