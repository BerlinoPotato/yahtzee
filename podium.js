import {escape} from './js/html.js';
import {avatarMarkup} from './profile.js';

function podiumEntry(player, rank) {
  const name = String(player.name || 'Player');
  return '<li data-place="' + rank + '"><span class="podium-rank" aria-label="Rank ' + rank + '">#' + rank + '</span>' +
    avatarMarkup(player) + '<strong class="podium-name">' + escape(name) + '</strong>' +
    '<span class="podium-points">' + escape(player.total) + ' <small>pts</small></span></li>';
}

function winnerAnnouncement(sorted) {
  if (!sorted.length) return '';
  const score = sorted[0].total;
  const names = sorted.filter(player => player.total === score).map(player => player.name || 'Player');
  const winners = new Intl.ListFormat('en').format(names);
  return 'Hip, hip, hooray! ' + escape(winners) + (names.length === 1 ? ' wins with ' : ' tie for first with ') +
    escape(score) + (score === 1 ? ' point!' : ' points!');
}

export function roundPodium({round, players, canContinue, finished, countdownSeconds, playground, finalGame}) {
  const sorted = [...players].sort((a,b) => b.total - a.total);
  let rank;
  const entries = sorted.map((player,index) => {
    if (!index || player.total !== sorted[index - 1].total) rank = index + 1;
    return podiumEntry(player,rank);
  });
  return '<dialog class="round-podium" aria-labelledby="podium-title" aria-describedby="podium-winners">' +
    '<header class="podium-heading"><span class="podium-die" aria-hidden="true">&#x2684;</span>' +
    '<h2 id="podium-title" tabindex="-1" autofocus>' + (finalGame ? 'Final results' : 'Round ' + escape(round) + ' results') + '</h2>' +
    '<p id="podium-winners">' + winnerAnnouncement(sorted) + '</p></header>' +
    '<ol class="podium-steps" aria-label="Top scores">' + entries.slice(0,3).join('') + '</ol>' +
    (entries.length > 3 ? '<ol class="podium-rest" start="4" aria-label="More scores">' + entries.slice(3).join('') + '</ol>' : '') +
    (Number.isInteger(countdownSeconds) ? '<p role="timer">Playground in ' + countdownSeconds + 's</p>' : '') +
    '<footer class="podium-actions"><button type="button" data-podium-action="dismiss">' + (playground ? 'Jump to playground' : 'View scorecard') + '</button>' +
    (canContinue && !finished ? '<button type="button" class="primary" data-podium-action="continue">Continue to next round</button>' : '') +
    '</footer></dialog>';
}
