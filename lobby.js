import {escape} from './js/html.js';
import {avatarMarkup,diceSetIcon} from './profile.js';

export function tableSeats(players, title = 'Your table') {
  const seats = players.map((player, index) => {
    const name = player.name || 'Seat ' + (index + 1);
    const portrait = avatarMarkup(player) || '<span class="seat-initial" aria-hidden="true">' +
      escape(Array.from(name.trim())[0] || '?') + '</span>';
    return '<li>' + portrait + '<span class="seat-name">' + escape(name) + '</span>' +
      diceSetIcon(player) + '</li>';
  }).join('');
  return '<div class="lobby-table"><h2>' + escape(title) + '</h2>' +
    (seats ? '<ul class="lobby-seats">' + seats + '</ul>' :
      '<ul class="lobby-seats vacant" aria-label="Two players needed to start"><li>Open seat</li><li>Open seat</li></ul>') + '</div>';
}

export function soloSeats(form) {
  const bots = ['Pip','Dot','Ace'].slice(0,Number(form.robotCount || 1)).map(name => ({name}));
  return tableSeats([{name:form.playerName || 'You'}, ...bots]);
}
