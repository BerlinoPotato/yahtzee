import { readFileSync, writeFileSync } from 'node:fs';

// Realtime Database rules have no loops. Generate the bounded roster and round
// predicates so every slot and round receives the same checks.
const slots = Array.from({ length: 20 }, (_, index) => String(index));
const rounds = Array.from({ length: 13 }, (_, index) => String(index + 1));
const signedIn = 'auth !== null';
const noPriority = 'newData.getPriority() === null';
const gameIdPattern = '/^[a-f0-9]{32}$/';
const slotPattern = '/^([0-9]|1[0-9])$/';
const uidPattern = '/^[A-Za-z0-9_-]{1,128}$/';
const nameWhitespace = [' ', '\t', '\n', '\r'];
const named = node => node + '.val()' + nameWhitespace.map(character =>
  ".replace('" + JSON.stringify(character).slice(1, -1) + "', '')"
).join('') + '.length > 0';
const exists = node => node + '.exists()';
const value = node => node + '.val()';
const matches = (expression, pattern) => expression + '.matches(' + pattern + ')';
const all = (...terms) => '(' + terms.join(' && ') + ')';
const any = (...terms) => '(' + terms.join(' || ') + ')';
const required = (...fields) => 'newData.hasChildren([' + fields.map(field => "'" + field + "'").join(', ') + '])';
const integer = node => all(node + '.isNumber()', value(node) + ' % 1 === 0');
const boundedName = node => all(node + '.isString()', value(node) + '.length <= 60');
const nextRoot = depth => 'newData' + '.parent()'.repeat(depth);
const idValid = matches('$gid', gameIdPattern);
const slotValid = matches('$slot', slotPattern);
const forbiddenField = { '.validate': false };

function child(node, path) {
  return node + '.child(' + path + ')';
}

function childLiteral(node, path) {
  return child(node, "'" + path + "'");
}

function game(node, id = '$gid') {
  return child(childLiteral(node, 'games'), id);
}

function host(node, id = '$gid') {
  return child(childLiteral(node, 'hosts'), id);
}

function owner(node, id = '$gid', slot = '$slot') {
  return child(child(childLiteral(node, 'owners'), id), slot);
}

function link(node, uid) {
  return child(childLiteral(node, 'links'), uid);
}

function player(node, slot = '$slot') {
  return child(childLiteral(node, 'players'), slot);
}

function meta(node, field) {
  return value(childLiteral(node, 'meta/' + field));
}

const previousGame = game('root');
const isHost = value(host('root')) + ' === auth.uid';
const previousPlayer = player(previousGame);
const oldRound = value(childLiteral('data', 'round'));
const newRound = value(childLiteral('newData', 'round'));
const oldStatus = value(childLiteral('data', 'status'));
const newStatus = value(childLiteral('newData', 'status'));
const oldMax = value(childLiteral('data', 'max_rounds'));
const oldGameSetup = meta(previousGame, 'status') + " === 'setup'";
const namedRoster = all(
  exists(childLiteral(previousGame, 'players/0')),
  exists(childLiteral(previousGame, 'players/1')),
  ...slots.map(slot => {
    const name = childLiteral(previousGame, 'players/' + slot + '/name');
    return any('!' + exists(name), named(name));
  })
);
const completeRound = all(...slots.map(slot => {
  const priorPlayer = player(previousGame, "'" + slot + "'");
  const score = child(childLiteral(priorPlayer, 'scores'), oldRound + " + ''");
  return any('!' + exists(priorPlayer), exists(score));
}));

const metaCreation = all(
  '!data.exists()',
  '!' + exists(host('root')),
  value(host(nextRoot(3))) + ' === auth.uid',
  newStatus + " === 'setup'",
  newRound + ' === 1'
);
const gameTransition = all(
  'data.exists()', isHost,
  value(childLiteral('newData', 'name')) + ' === ' + value(childLiteral('data', 'name')),
  value(childLiteral('newData', 'max_rounds')) + ' === ' + oldMax,
  any(
    all(oldStatus + " === 'setup'", newStatus + " === 'playing'", newRound + ' === 1', namedRoster),
    all(oldStatus + " === 'playing'", completeRound, any(
      all(oldRound + ' < ' + oldMax, newRound + ' === ' + oldRound + ' + 1', newStatus + " === 'playing'"),
      all(oldRound + ' === ' + oldMax, newRound + ' === ' + oldRound, newStatus + " === 'finished'")
    ))
  )
);

const nameRoot = nextRoot(5);
const nextNameGame = game(nameRoot);
const previousSlotExists = any(
  "$slot === '0'",
  ...slots.slice(1).map((slot, index) => all(
    "$slot === '" + slot + "'",
    exists(childLiteral(nextNameGame, 'players/' + index + '/name'))
  ))
);
const rosterIssuance = all(
  '!data.exists()', isHost, previousSlotExists,
  exists(owner(nameRoot))
);
const playerNaming = all(
  'data.exists()', value(owner('root')) + ' === auth.uid', named('newData')
);

const oldScores = childLiteral(previousPlayer, 'scores');
const category = value(childLiteral('newData', 'category'));
const points = value(childLiteral('newData', 'value'));
const extra = value(childLiteral('newData', 'extra'));
const oldCategories = rounds.map(round => childLiteral(oldScores, round + '/category'));
const unusedCategory = all(...oldCategories.map(node => value(node) + ' !== ' + category));
const eligibleExtra = any(extra + ' === 0', any(...rounds.map((round, index) => all(
  value(oldCategories[index]) + ' === 11',
  value(childLiteral(oldScores, round + '/value')) + ' === 50'
))));
const face = '(' + category + ' + 1)';
const validPoints = any(
  points + ' === 0',
  all(category + ' < 6', points + ' % ' + face + ' === 0', points + ' <= 5 * ' + face),
  all(any(category + ' === 6', category + ' === 7', category + ' === 12'), points + ' >= 5', points + ' <= 30'),
  all(category + ' === 8', points + ' === 25'),
  all(category + ' === 9', points + ' === 30'),
  all(category + ' === 10', points + ' === 40'),
  all(category + ' === 11', points + ' === 50')
);

const ownerRoot = nextRoot(3);
const newUidLink = link(ownerRoot, value('newData'));
const linkId = value(childLiteral('newData', 'game'));
const linkSlot = value(childLiteral('newData', 'slot'));
const oldLinkId = value(childLiteral('data', 'game'));
const oldLinkSlot = value(childLiteral('data', 'slot'));
const rules = {
  '.read': false,
  '.write': false,
  onlineGames: {
    '.indexOn': ['nextDeadlineAt'],
    '$gid': { public: { '.read': idValid } }
  },
  games: {
    '$gid': {
      '.read': idValid,
      '.validate': noPriority,
      meta: {
        '.write': all(signedIn, idValid, 'newData.exists()', any(metaCreation, gameTransition)),
        '.validate': all(noPriority, required('name', 'max_rounds', 'round', 'status')),
        name: { '.validate': all(noPriority, boundedName('newData'), named('newData')) },
        max_rounds: { '.validate': all(noPriority, any('newData.val() === 6', 'newData.val() === 10', 'newData.val() === 13')) },
        round: { '.validate': noPriority },
        status: { '.validate': noPriority },
        '$other': forbiddenField
      },
      players: {
        '.validate': noPriority,
        '$slot': {
          '.validate': all(noPriority, slotValid, required('name')),
          name: {
            '.write': all(signedIn, idValid, slotValid, 'newData.exists()', oldGameSetup,
              meta(nextNameGame, 'status') + " === 'setup'", any(rosterIssuance, playerNaming)),
            '.validate': all(noPriority, boundedName('newData'), any("newData.val() === ''", named('newData')))
          },
          scores: {
            '.validate': noPriority,
            '$round': {
              '.write': all(
                signedIn, idValid, slotValid, exists(previousPlayer), value(owner('root')) + ' === auth.uid',
                '!data.exists()', 'newData.exists()', meta(previousGame, 'status') + " === 'playing'",
                meta(previousGame, 'round') + " + '' === $round"
              ),
              '.validate': all(noPriority, required('category', 'value', 'extra'), unusedCategory, validPoints, eligibleExtra),
              category: { '.validate': all(noPriority, integer('newData'), 'newData.val() >= 0', 'newData.val() <= 12') },
              value: { '.validate': all(noPriority, integer('newData'), 'newData.val() >= 0', 'newData.val() <= 50') },
              extra: { '.validate': all(noPriority, any('newData.val() === 0', 'newData.val() === 1')) },
              '$other': forbiddenField
            }
          },
          '$other': forbiddenField
        }
      },
      '$other': forbiddenField
    }
  },
  hosts: {
    '$gid': {
      '.read': all(signedIn, idValid, 'data.val() === auth.uid'),
      '.write': all(
        signedIn, idValid, '!data.exists()', 'newData.val() === auth.uid',
        '!' + exists(previousGame), exists(game(nextRoot(2)))
      ),
      '.validate': noPriority
    }
  },
  owners: {
    '$gid': {
      '$slot': {
        '.read': all(signedIn, idValid, slotValid, any(isHost, 'data.val() === auth.uid')),
        '.write': all(
          signedIn, idValid, slotValid, isHost,
          'newData.isString()', matches(value('newData'), uidPattern),
          'newData.val() !== auth.uid', 'newData.val() !== data.val()',
          exists(player(game(ownerRoot))),
          any(all('!data.exists()', oldGameSetup), exists(previousPlayer)),
          '!' + exists(link('root', value('newData'))),
          value(childLiteral(newUidLink, 'game')) + ' === $gid',
          value(childLiteral(newUidLink, 'slot')) + ' === $slot'
        ),
        '.validate': noPriority
      }
    }
  },
  links: {
    '$uid': {
      '.read': all(
        signedIn, '$uid === auth.uid', 'data.exists()',
        value(owner('root', oldLinkId, oldLinkSlot)) + ' === auth.uid'
      ),
      '.write': all(
        signedIn, matches('$uid', uidPattern), '!data.exists()', 'newData.exists()',
        childLiteral('newData', 'game') + '.isString()', matches(linkId, gameIdPattern),
        childLiteral('newData', 'slot') + '.isString()', matches(linkSlot, slotPattern),
        value(host('root', linkId)) + ' === auth.uid',
        value(owner(nextRoot(2), linkId, linkSlot)) + ' === $uid'
      ),
      '.validate': all(noPriority, required('game', 'slot')),
      game: { '.validate': noPriority },
      slot: { '.validate': noPriority },
      '$other': forbiddenField
    }
  }
};

const file = new URL('./database.rules.json', import.meta.url);
const content = JSON.stringify({ rules }, null, 2) + '\n';
if (process.argv.includes('--check')) {
  if (readFileSync(file, 'utf8').replace(/\r\n/g, '\n') !== content) {
    console.error('Firebase rules are out of date. Run node firebase/generate-rules.mjs.');
    process.exitCode = 1;
  }
} else {
  writeFileSync(file, content);
}
