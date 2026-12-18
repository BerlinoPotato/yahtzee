// Face markings share a 64 × 64 tile in the flat and WebGL renderers.
// Portraits are layered filled paths in the same coordinates as a gallery tile.
const ellipse = (x,y,a,b) => `M${x-a} ${y}a${a} ${b} 0 1 0 ${2*a} 0a${a} ${b} 0 1 0 ${-2*a} 0z`;
const eyes = (x,y,gap,r) => ellipse(x,y,r,r)+ellipse(x+gap,y,r,r);
const ink = '#25232b', white = '#fffdf3';
const sparkle = (x,y) => [white,eyes(x,y,20,1.4)];
const soot = Array.from({length:48},(_,i)=>{
  const angle=i*Math.PI/24, radius=i%2 ? 19 : 25;
  return (i?'L':'M')+(31+Math.cos(angle)*radius).toFixed(1)+' '+(34+Math.sin(angle)*radius).toFixed(1);
}).join('')+'z';
export const diceSets = {
  pikachu:{name:'Pikachu',body:'#fff0a7',pip:'#35271b',side:'#826839',portrait:[
    ['#f6c432','M16 30Q6 20 5 3Q20 8 25 23Q32 20 39 23Q46 8 60 3Q58 19 49 30Q64 55 39 58Q7 64 10 44Q10 36 16 30Z'],
    [ink,'M5 3Q12 5 17 10L10 16Q6 9 5 3ZM60 3Q59 11 55 16L48 10Z'],[ink,eyes(22,36,20,4)],sparkle(21,35),
    ['#e84734',eyes(15,46,34,4.8)],[ink,'M29 40h6l-3 3zM23 45q5 5 9 0q5 5 10-1q-4 9-10 4q-6 5-9-3z']]},
  stitch:{name:'Stitch',body:'#bfe4ee',pip:'#182e52',side:'#577a92',portrait:[
    ['#4185ba','M19 28Q7 13 1 14Q0 36 16 40Q12 56 32 59Q51 58 49 40Q64 33 63 12Q52 17 45 26Q40 20 35 20L40 13L31 18L29 11L25 20Q19 21 19 28Z'],
    ['#e49eb4','M4 19q8 5 12 13l-1 5Q6 32 4 19ZM60 18q-1 11-12 18l-1-5z'],['#9bd1e6',ellipse(32,45,14,10)],
    [ink,'M15 33q5-8 11 5q-6 8-11-1zM49 33q-5-8-11 5q6 8 11-1z'],[white,eyes(21,33,20,1.6)],
    ['#193965',ellipse(32,41,6,4)],[ink,'M22 48q10 7 21-1q-5 13-21 1z'],[white,'M26 50l4 1-1 4zM37 51l4-2-2 5z']]},
  totoro:{name:'Totoro',body:'#dde2ce',pip:'#233a31',side:'#768278',portrait:[
    ['#747c77','M11 56q-4-18 8-33Q14 12 19 3q8 6 8 16h9q1-12 9-16q4 12-1 21q12 12 10 31q-20 9-43 1z'],
    ['#f5e5be',ellipse(32,47,17,12)],[white,eyes(23,27,18,4.4)],[ink,eyes(23,27,18,1.9)],[ink,'M28 30q4-3 8 0l-4 3zM1 30l17 3v2zM2 40l15-4v2zM63 30l-17 3v2zM62 40l-15-4v2z'],
    ['#727b72','M20 45l5-6 5 6-5-2zM33 44l5-6 5 6-5-2zM27 52l5-6 5 6-5-2z']]},
  noface:{name:'No-Face',body:'#e6dbea',pip:'#35273e',side:'#786782',portrait:[
    ['#28252e','M9 62Q12 7 28 4Q48-4 53 39l4 23z'],['#fff4dd','M18 25Q17 6 32 6Q48 6 46 26Q44 45 32 48Q20 43 18 25Z'],
    ['#9a71a1','M20 18l7-7-2 7zM44 18l-7-7 2 7zM21 26l6 1-1 10zM43 26l-6 1 1 10z'],
    [ink,ellipse(24,22,3.6,1.6)+ellipse(40,22,3.6,1.6)+ellipse(32,39,4,1.4)]]},
  susuwatari:{name:'Susuwatari',body:'#f5dfbf',pip:'#302728',side:'#8d7259',portrait:[
    [ink,soot],[white,ellipse(25,32,6.6,8)+ellipse(38,31,6.4,8)],[ink,eyes(27,33,11,2.8)],
    ['#ee8ba8','M52 3l3 4 5-1-1 5 4 3-5 2-2 5-3-5-5-1 3-4z'],['#64bba8','M7 45l3 5 5 1-4 4v5l-5-3-5 2 1-6-2-3 5-1z']]},
  phoenix:{name:'Phoenix',body:'#ffe0b8',pip:'#522721',side:'#a46950',portrait:[
    ['#bf3339','M2 15l17 13-6-18 17 21Q32 14 49 3l-5 12 11-4-9 13q10-1 15 6l-12 5Q44 49 34 51l4 10-11-7-9 5 3-11Q7 44 2 27l12 8z'],
    ['#fb8035','M6 24l19 14-5-19 12 16Q35 19 46 15l-7 12q8-4 13 1l-10 9q-2 8-12 13Q15 44 9 35l12 5z'],
    ['#ffd253','M24 36l8 4 7-9-3 13-6 4zM49 27q7-2 13 4l-14 4 4-4z'],[ink,ellipse(45,27,2.6,2.2)]]},
  dragon:{name:'Dragon',body:'#d1edd8',pip:'#193e34',side:'#67897c',portrait:[
    ['#b48643','M18 27Q10 13 15 3l9 16zM40 20L53 3q2 12-7 24z'],['#f8df9d','M15 3l2 11 5 2zM53 3l-7 11 4 1z'],
    ['#348465','M16 25L3 17l5 17 9 3Q12 54 30 56q18 5 21-14l9-22-15 7q-18-19-29-2z'],
    ['#a3d8a2',ellipse(33,46,18,10)],['#ffce64','M17 30l11 4q-7 7-11-1zM46 30l-11 4q7 7 11-1z'],[ink,ellipse(23,34,1.3,2)+ellipse(40,34,1.3,2)+eyes(25,44,16,2)],
    [ink,'M23 49q11 4 22-1-9 8-22 1z'],[white,'M38 51l4-1-2 4z']]},
  tabby:{name:'Tabby Cat',body:'#f7ddbe',pip:'#392c27',side:'#92725a',portrait:[
    ['#d58a49','M10 32L9 6l18 11q6-2 12 0L56 6l-2 27q10 20-14 25Q8 64 7 45q-1-7 3-13z'],
    ['#eeb2a4','M13 12l2 15 7-8zM51 13l-2 14-7-8z'],['#835132','M22 19l4 11 6-8 6 8 4-11-5 5-5-8-6 8zM9 35l10 3-11 2zM54 35l-9 3 11 2z'],
    ['#ffedcc',ellipse(25,46,8,6)+ellipse(39,46,8,6)],[ink,eyes(22,35,20,3.6)],sparkle(21,34),
    ['#ba716d','M27 41q5-3 10 0l-5 5z'],[ink,'M3 43l17 2v1zM3 51l17-4v1zM61 43l-17 2v1zM61 51l-17-4v1z']]},
  ivory: {name:'Ivory', body:'#fff0d5', pip:'#101713', side:'#937a60'},
  jade: {name:'Jade', body:'#116746', pip:'#fff9d3', side:'#aad8ae'},
  navy: {name:'Navy', body:'#122951', pip:'#fff9df', side:'#adc2df'},
  burgundy: {name:'Burgundy', body:'#79203d', pip:'#fff5df', side:'#d7a6aa'},
  ice: {name:'Glacier ice', body:'#b1e8f2', pip:'#133750', side:'#497786',
    accent:'#d9f6f6', motif:'M0 0h38L11 22z M49 64l15-24v24z'},
  birch: {name:'Birch', body:'#ebc997', pip:'#362813', side:'#856543',
    accent:'#c49967', motif:'M0 9q22 6 50 0Q26 20 0 13z M18 40q21-8 46-6v3q-27 0-46 3z M0 55q13-4 32-1L0 58z'},
  egg: {name:'Speckled egg', body:'#e1e9ce', pip:'#263d40', side:'#72877b',
    accent:'#a1b198', motif:'M7 8h3v3H7z M49 11h4v3h-4z M22 44h3v4h-3z M58 53h3v3h-3z M6 37h2v2H6z'},
  spark: {name:'Spark', body:'#553891', pip:'#fff9da', side:'#c3abeb',
    accent:'#9575c3', motif:'M13 2l1 7 7 1-7 2-1 7-2-7-7-2 7-1z M47 39l2 6 6 2-6 1-2 7-1-7-6-1 6-2z'},
  calico: {name:'Calico', body:'#ffe6c7', pip:'#211c1c', side:'#806756',
    accent:'#ca8d63', motif:'M0 0h23q3 14-10 16L0 22z M64 45v19H44q-4-12 9-16z'},
  hound: {name:'Houndstooth', body:'#38404c', pip:'#fff9e9', side:'#bcc2ca',
    accent:'#586270', motif:'M0 0h12l6 6-6 6-6-6-6 6z M32 32h12l6 6-6 6-6-6-6 6z'}
};

export const isDiceSet = id => typeof id === 'string' && Object.hasOwn(diceSets,id);
// Saved offline finishes are bounded pairs. The hosted dice-set allowlist stays independent.
const newColor = (name, body, pip = '#222c36') => ({name, body, pip, side:pip});
export const offlineColors = {
  ...diceSets,
  white:newColor('White','#ffffff'), sky:newColor('Sky','#d0e7f3'),
  rose:newColor('Rose','#f3cfdb'), mint:newColor('Mint','#d2e9d8'),
  darkgreen:newColor('Dark green','#165139','#ffffff'), yellow:newColor('Yellow','#ffe138'),
  pink:newColor('Pink','#ff94bf'), black:newColor('Black','#212329','#ffffff'),
  fire:newColor('Fire','#ed4a21'), gold:newColor('Gold','#dca932'),
  purple:newColor('Purple','#663f9d','#ffffff'), darkgrey:newColor('Dark grey','#4c5259','#ffffff'),
  brown:newColor('Brown','#744b38','#ffffff'), silver:newColor('Silver','#c9cdd4')
};

function flower(petals, fill, center) {
  const ring = Array.from({length:petals}, (_,i)=>{
    const angle = i*2*Math.PI/petals;
    return ellipse(32+15*Math.cos(angle),32+15*Math.sin(angle),11,11);
  }).join('');
  return [[fill,ring],[center,ellipse(32,32,8,8)]];
}
const animalEyes = [ink,eyes(24,30,16,2.5)];
export const offlinePrints = {
  none:{name:'None',layers:[]},
  daisy:{name:'Daisy',layers:flower(9,'#d8ad38','#8c641c')},
  blossom:{name:'Cherry blossom',layers:flower(5,'#db6a9c','#ffa94c')},
  hibiscus:{name:'Hibiscus',layers:[...flower(5,'#cb375a','#ef812b'),['#b24b23','M31 35l11-20 3 2-11 21z']]},
  cat:{name:'Cute cat',layers:[['#d79b64','M9 35L9 7l18 12q6-2 11 0L55 7v28q5 20-23 23Q7 57 9 35z'],animalEyes,[ink,'M28 39h8l-4 5zM6 39l16 3v2zM58 39l-16 3v2z']]},
  panda:{name:'Panda',layers:[[ink,eyes(15,14,34,10)],['#faf7e9',ellipse(32,35,24,22)],[ink,ellipse(22,32,8,7)+ellipse(42,32,8,7)+ellipse(32,43,5,3)],[white,eyes(23,30,18,2)]]},
  monkey:{name:'Monkey',layers:[['#995d36',eyes(9,33,46,8)+ellipse(32,32,22,24)],['#f3c88f',eyes(23,29,18,11)+ellipse(32,43,16,12)],animalEyes,[ink,'M23 44q9 6 18 0-8 12-18 0z']]},
  elephant:{name:'Elephant',layers:[['#798eac',ellipse(13,30,12,17)+ellipse(51,30,12,17)],['#a7b9cc','M15 28q0-20 17-20t17 20q0 15-11 17l-1 9q-3 10-13 3l2-3q6 3 5-3l-2-8Q15 42 15 28z'],animalEyes]}
};
for (const [id,theme] of Object.entries(diceSets)) {
  const layers = theme.portrait || (theme.motif && [[theme.accent,theme.motif]]);
  if (layers) offlinePrints[id] = {name:theme.name,layers};
}

export const dotStyles = ['classic','recessed','raised'];
export const validLight = value => Number.isInteger(value) && value >= -12 && value <= 12;
export function offlineFinish(player) {
  return {
    dotStyle:dotStyles.includes(player?.dotStyle) ? player.dotStyle : 'classic',
    light:validLight(player?.light) ? player.light : -7
  };
}

const offlineThemes = new Map();
export function makeOfflineDiceSet(color, print) {
  if (!Object.hasOwn(offlineColors,color) || !Object.hasOwn(offlinePrints,print))
    throw new Error('Choose an available dice color and print.');
  return 'offline:' + color + ':' + print;
}

function offlineTheme(id) {
  if (typeof id !== 'string' || !id.startsWith('offline:')) return;
  if (offlineThemes.has(id)) return offlineThemes.get(id);
  const parts = id.split(':');
  const [,color,print] = parts;
  if (parts.length !== 3 || !Object.hasOwn(offlineColors,color) || !Object.hasOwn(offlinePrints,print)) return;
  const {name,body,pip} = offlineColors[color];
  const art = offlinePrints[print];
  const theme = {name:print === 'none' ? name : name + ' / ' + art.name,body,pip,side:pip,
    offline:true,color,print,printLayers:art.layers};
  offlineThemes.set(id,theme);
  return theme;
}

export function offlineDiceSetId(id) {
  if (offlineTheme(id)) return id;
  const legacy = isDiceSet(id) ? id : 'ivory';
  return makeOfflineDiceSet(legacy,Object.hasOwn(offlinePrints,legacy) ? legacy : 'none');
}

export const diceSetFor = id => offlineTheme(id) || diceSets[isDiceSet(id) ? id : 'ivory'];

export function portraitMarkup(theme) {
  return theme.portrait.map(([fill,path]) => '<path fill="' + fill + '" d="' + path + '"/>').join('');
}

export function portraitImage(theme) {
  if (!theme.portrait) return 'none';
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' + portraitMarkup(theme) + '</svg>';
  return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
}

export function dicePattern(theme) {
  if (theme.printLayers?.length) {
    const paths = theme.printLayers.map(([fill,path])=>'<path fill="'+fill+'" d="'+path+'"/>').join('');
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><g opacity=".28">'+paths+'</g></svg>';
    return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
  }
  if (!theme.motif) return 'none';
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path fill="' +
    theme.accent + '" d="' + theme.motif + '"/></svg>';
  return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
}
