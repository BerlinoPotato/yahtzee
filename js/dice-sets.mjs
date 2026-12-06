// Face markings share a 64 × 64 tile in the flat and WebGL renderers.
export const diceSets = {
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
export const diceSetFor = id => diceSets[isDiceSet(id) ? id : 'ivory'];

export function dicePattern(theme) {
  if (!theme.motif) return 'none';
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path fill="' +
    theme.accent + '" d="' + theme.motif + '"/></svg>';
  return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
}
