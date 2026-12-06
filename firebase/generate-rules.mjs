import { readFileSync, writeFileSync } from 'node:fs';

import {diceSets} from '../js/dice-sets.mjs';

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
const verifiedGoogle = all(signedIn, "auth.token.firebase.sign_in_provider === 'google.com'",
  'auth.token.email_verified === true', 'auth.token.email !== null',
  // RTDB regexes require literal control-character endpoints here. JSON
  // serialization escapes those endpoints for the generated rules file.
  matches('auth.token.email', '/^[^\x00-\x1f\x7f]+$/'),
  ...[',', '#', '$', '[', ']', '/'].map(character => "!auth.token.email.contains('" + character + "')"));
const emailKey = "auth.token.email.toLowerCase().replace('.', ',')";
const admin = all(verifiedGoogle, value(child(childLiteral('root', 'adminEmails'), emailKey)) + ' === true');
const approvedSolo = all(verifiedGoogle, value(child(childLiteral('root', 'soloPlayerEmails'), emailKey)) + ' === true');
const soloOwner = childLiteral('data.parent()', 'soloOwnerUid');
const rosterMember = any(...slots.map(slot => value(childLiteral('data.parent()', 'owners/' + slot)) + ' === auth.uid'));
const myLink = link('root', 'auth.uid');
const mySlot = value(childLiteral(myLink, 'slot'));
const joined = all(signedIn, value(childLiteral(myLink, 'game')) + ' === $gid',
  value(owner('root', '$gid', mySlot)) + ' === auth.uid');
const retired = (root, id) => child(childLiteral(root, 'retiredPhysical'), id);
const erased = (next, id = '$gid') => all('!' + exists(game(next, id)), '!' + exists(host(next, id)),
  '!' + exists(child(childLiteral(next, 'owners'), id)), '!' + exists(child(childLiteral(next,'physicalInvites'),id)), value(retired(next, id)) + ' === true');
const deleteGame = all('!newData.exists()', admin, exists(childLiteral(previousGame, 'meta')), erased(nextRoot(2)));
const linksCleared = all(...slots.map(slot => {
  const priorOwner = owner('root', '$gid', "'" + slot + "'");
  return any('!' + exists(priorOwner), '!' + exists(link(nextRoot(2), value(priorOwner))));
}));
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
const columnGame = meta(previousGame,'ruleset') + " === 'column13'";
const completeRound = all(...slots.map(slot => {
  const priorPlayer = player(previousGame, "'" + slot + "'");
  const score = child(childLiteral(priorPlayer, 'scores'), oldRound + " + ''");
  return any('!' + exists(priorPlayer), all(meta(previousGame,'ruleset') + " !== 'column13'",  exists(score)),
    all(columnGame, exists(child(child(childLiteral(priorPlayer,'cards'),oldRound + " + ''"),"'13'"))));
}));

const gated = value(childLiteral(previousGame,'readyGate')) + ' === true';
const roundComplete = (board,round) => all(...slots.map(slot => any(
  '!' + exists(player(previousGame,"'" + slot + "'")),
  exists(childLiteral(child(childLiteral(board,'players/' + slot + '/cards'),round + " + ''"),'13'))
)));
const everyoneReady = (board,round) => all(...slots.map(slot => any(
  '!' + exists(player(previousGame,"'" + slot + "'")),
  value(childLiteral(child(childLiteral(board,'ready'),round + " + ''"),slot)) + ' === true'
)));
const metaCreation = all(
  admin, '!' + exists(retired('root', '$gid')), childLiteral(game(nextRoot(3)), 'createdAt') + '.val() === now',
  value(childLiteral('newData','ruleset')) + " === 'column13'",
  '!data.exists()',
  '!' + exists(host('root')),
  value(host(nextRoot(3))) + ' === auth.uid',
  newStatus + " === 'setup'",
  newRound + ' === 1'
);
const gameTransition = all(
  'data.exists()',
  value(childLiteral('newData','ruleset')) + ' === ' + value(childLiteral('data','ruleset')),
  value(childLiteral('newData', 'name')) + ' === ' + value(childLiteral('data', 'name')),
  value(childLiteral('newData', 'max_rounds')) + ' === ' + oldMax,
  any(
    all(admin, oldStatus + " === 'setup'", newStatus + " === 'playing'", newRound + ' === 1', namedRoster),
    all(admin, '!(' + gated + ')', oldStatus + " === 'playing'", completeRound, any(
      all(oldRound + ' < ' + oldMax, newRound + ' === ' + oldRound + ' + 1', newStatus + " === 'playing'"),
      all(oldRound + ' === ' + oldMax, newRound + ' === ' + oldRound, newStatus + " === 'finished'")
    )),
    all(gated, joined, oldStatus + " === 'playing'", completeRound,
      oldRound + ' < ' + oldMax, newRound + ' === ' + oldRound + ' + 1', newStatus + " === 'playing'",
      everyoneReady('newData.parent()',oldRound)),
    all(gated, any(admin,joined), oldStatus + " === 'playing'", oldRound + ' === ' + oldMax,
      newRound + ' === ' + oldRound, newStatus + " === 'finished'", roundComplete('newData.parent()',oldRound))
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
  '!data.exists()', admin, previousSlotExists, oldGameSetup,
  meta(nextNameGame, 'status') + " === 'setup'",
  exists(owner(nameRoot))
);
const profileAccess = all(
  exists(previousPlayer), exists(owner('root')),
  value(owner(nameRoot)) + ' === ' + value(owner('root')),
  any(admin, value(owner('root')) + ' === auth.uid')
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

// In a column the entry key is the scoring pass (1..13). Reads use the
// committed root, so a multi-location write cannot manufacture earlier turns.
const ordinal = value(childLiteral('newData','ordinal'));
const cardFor = who => child(childLiteral(who,'cards'),'$round');
const column = cardFor(previousPlayer);
const priorPass = '(' + ordinal + " - 1) + ''";
const precedingPlayers = slots.slice(1).map((slot,index) => all(
  "$slot === '" + slot + "'", exists(child(cardFor(player(previousGame,"'" + index + "'")),'$pass'))
));
const lastPassComplete = all(...slots.map(slot => {
  const who = player(previousGame,"'" + slot + "'");
  return any('!' + exists(who), exists(child(cardFor(who),priorPass)));
}));
const correctOrder = any(all("$slot === '0'", any(ordinal + ' === 1', lastPassComplete)), ...precedingPlayers);
const columnUnique = all(...rounds.map(pass => value(childLiteral(column,pass+'/category'))+' !== '+category));
const columnBonus = any(extra+' === 0', ...rounds.map(pass => all(
  value(childLiteral(column,pass+'/category'))+' === 11', value(childLiteral(column,pass+'/value'))+' === 50'
)));
const lastSeat = any("$slot === '19'",...slots.slice(0,-1).map((slot,i) =>
  all("$slot === '" + slot + "'",'!' + exists(player(previousGame,"'" + (i+1) + "'")))));
const entryPolicy = {
  '.write': all(signedIn,idValid,slotValid,columnGame,exists(previousPlayer),value(owner('root')) + ' === auth.uid',
    meta(previousGame,'status') + " === 'playing'",meta(previousGame,'round') + " + '' === $round",
    '!data.exists()', 'newData.exists()', ordinal+" + '' === $pass",correctOrder,
    any('!' + all(gated,ordinal + ' === 13',lastSeat,meta(previousGame,'round') + ' === ' + meta(previousGame,'max_rounds')),
      meta(nextRoot(5),'status') + " === 'finished'")),
  '.validate': all(noPriority,required('ordinal','category','value','extra'),columnUnique,columnBonus,validPoints,
    any(all(points+' === 0',value(childLiteral('newData','crossed'))+' === true'),
        all(points+' > 0','!'+exists(childLiteral('newData','crossed'))))),
  confirmedAt: { '.validate': all(noPriority,gated,'newData.val() === now',value(childLiteral('newData.parent()','ordinal')) + ' === 13') },
  ordinal: { '.validate': all(noPriority,integer('newData'),'newData.val() >= 1','newData.val() <= 13') },
  crossed: { '.validate': all(noPriority,'newData.val() === true') },
  category: { '.validate': all(noPriority,integer('newData'),'newData.val() >= 0','newData.val() <= 12') },
  value: { '.validate': all(noPriority,integer('newData'),'newData.val() >= 0','newData.val() <= 50') },
  extra: { '.validate': all(noPriority,any('newData.val() === 0','newData.val() === 1')) },
  '$other': forbiddenField
};

const ownerRoot = nextRoot(3);
const newUidLink = link(ownerRoot, value('newData'));
const linkId = value(childLiteral('newData', 'game'));
const linkSlot = value(childLiteral('newData', 'slot'));
const oldLinkId = value(childLiteral('data', 'game'));
const oldLinkSlot = value(childLiteral('data', 'slot'));
const rules = {
  '.read': false,
  '.write': false,
  adminEmails: {
    '$key': { '.read': all(verifiedGoogle, '$key === ' + emailKey) }
  },
  soloPlayerEmails: {
    '$key': { '.read': all(verifiedGoogle, '$key === ' + emailKey) }
  },
  retiredPhysical: {
    '$gid': { '.write': all(admin, idValid, '!data.exists()', 'newData.val() === true',
      exists(childLiteral(previousGame, 'meta')), erased(nextRoot(2))) }
  },
  onlineGames: {
    '.indexOn': ['nextDeadlineAt', 'public/version', 'public/createdAt'],
    '$gid': { public: { '.read': all(idValid, signedIn, any(admin,
      all('!' + exists(soloOwner), rosterMember),
      all(value(soloOwner) + ' === auth.uid', approvedSolo))) } }
  },
  games: {
    '.indexOn': 'createdAt',
    '.read': admin,
    '$gid': {
      '.read': all(idValid, columnGame, joined),
      '.write': all(deleteGame, linksCleared),
      '.validate': noPriority,
      createdAt: {
        '.write': all(idValid, admin, '!data.exists()', 'newData.val() === now',
          exists(childLiteral('newData.parent()', 'meta'))),
        '.validate': all(noPriority, 'newData.isNumber()')
      },
      readyGate: {
        '.write': all(admin,idValid,'!data.exists()','newData.val() === true',
          meta('newData.parent()','ruleset') + " === 'column13'",meta('newData.parent()','status') + " !== 'finished'"),
        '.validate': noPriority
      },
      ready: { '$round': { '$slot': {
        '.write': all(idValid,slotValid,gated,joined,'$slot === ' + mySlot,'!data.exists()','newData.val() === true',
          meta(previousGame,'status') + " === 'playing'",meta(previousGame,'round') + " + '' === $round",
          meta(previousGame,'round') + ' < ' + meta(previousGame,'max_rounds'),
          roundComplete(previousGame,meta(previousGame,'round')),
          any('!' + everyoneReady(nextRoot(3),meta(previousGame,'round')),
            meta(nextRoot(3),'round') + ' === ' + meta(previousGame,'round') + ' + 1')),
        '.validate': noPriority
      } } },
      meta: {
        '.read': all(idValid, joined),
        '.write': all(signedIn, idValid, 'newData.exists()', any(metaCreation, gameTransition)),
        '.validate': all(noPriority, required('name', 'max_rounds', 'round', 'status')),
        name: { '.validate': all(noPriority, boundedName('newData'), named('newData')) },
        max_rounds: { '.validate': all(noPriority, integer('newData'), 'newData.val() >= 1', 'newData.val() <= 50') },
        ruleset: { '.validate': all(noPriority, "newData.val() === 'column13'") },
        round: { '.validate': noPriority },
        status: { '.validate': noPriority },
        '$other': forbiddenField
      },
      players: {
        '.validate': noPriority,
        '$slot': {
          '.read': all(idValid, slotValid, joined, '$slot === ' + mySlot),
          '.validate': all(noPriority, slotValid, required('name')),
          name: {
            '.write': all(signedIn, idValid, slotValid, 'newData.exists()',
              any(rosterIssuance, all(profileAccess, named('newData')))),
            '.validate': all(noPriority, boundedName('newData'), any("newData.val() === ''", named('newData')))
          },
          diceSet: {
            '.write': all(signedIn,idValid,slotValid,profileAccess),
            '.validate': all(noPriority,'newData.isString()',matches('newData.val()','/^(' + Object.keys(diceSets).join('|') + ')$/'))
          },
          avatar: {
            '.write': all(signedIn, idValid, slotValid, profileAccess),
            '.validate': all(noPriority, 'newData.isString()', 'newData.val().length <= 16384',
              matches('newData.val()', '/^data:image\\/jpeg;base64,\\/9j\\/[A-Za-z0-9+\\/]*={0,2}$/'))
          },
          cards: {
            '.validate': noPriority,
            '$round': { '.validate': noPriority, '$pass': entryPolicy }
          },
          scores: {
            '.validate': noPriority,
            '$round': {
              '.write': all(
                meta(previousGame,'ruleset') + " !== 'column13'", signedIn, idValid, slotValid, exists(previousPlayer), value(owner('root')) + ' === auth.uid',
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
  physicalInvites: {
    '$gid': {
      '.read': all(admin,idValid),
      '.write': deleteGame,
      '$slot': {
        '.write': all(admin,idValid,slotValid,'newData.exists()',exists(previousGame),
          value(childLiteral('newData','uid')) + ' === ' + value(owner(nextRoot(3))),
          value(owner(nextRoot(3))) + ' !== ' + value(owner('root'))),
        '.validate': all(noPriority,required('uid','secret')),
        uid: {'.validate': noPriority},
        secret: {'.validate': all(noPriority,'newData.isString()',matches('newData.val()',gameIdPattern))},
        '$other': forbiddenField
      }
    }
  },
  hosts: {
    '$gid': {
      '.read': all(idValid, admin),
      '.write': any(deleteGame, all(
        admin, idValid, '!data.exists()', 'newData.val() === auth.uid',
        '!' + exists(previousGame), exists(game(nextRoot(2)))
      )),
      '.validate': noPriority
    }
  },
  owners: {
    '$gid': {
      '.read': all(admin,idValid),
      '.write': deleteGame,
      '$slot': {
        '.read': all(signedIn, idValid, slotValid, any(admin, 'data.val() === auth.uid')),
        '.write': all(
          admin, idValid, slotValid,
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
    '.indexOn': 'game',
    '.read': all(admin, "query.orderByChild === 'game'", 'query.equalTo !== null'),
    '$uid': {
      '.read': all(
        signedIn, '$uid === auth.uid', 'data.exists()',
        value(owner('root', oldLinkId, oldLinkSlot)) + ' === auth.uid'
      ),
      '.write': any(all('data.exists()', '!newData.exists()', admin, erased(nextRoot(2), oldLinkId)), all(
        admin, matches('$uid', uidPattern), '!data.exists()', 'newData.exists()',
        childLiteral('newData', 'game') + '.isString()', matches(linkId, gameIdPattern),
        childLiteral('newData', 'slot') + '.isString()', matches(linkSlot, slotPattern),
        exists(childLiteral(game('root', linkId), 'meta')),
        value(owner(nextRoot(2), linkId, linkSlot)) + ' === $uid'
      )),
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
