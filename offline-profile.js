import {diceSetFor, makeOfflineDiceSet, offlineColors, offlineDiceSetId, offlinePrints} from './js/dice-sets.mjs';
import {FACE_PIPS} from './dice-model.js';

function faceMarkup(theme, value) {
  const layers = theme.printLayers.map(([fill,path])=>'<path fill="'+fill+'" d="'+path+'"/>').join('');
  const dots = FACE_PIPS[value].map(spot=>{
    const x = 15 + (spot % 3)*17, y = 15 + Math.floor(spot/3)*17;
    return '<circle cx="'+x+'" cy="'+y+'" r="5.3"/>';
  }).join('');
  return '<svg role="img" aria-label="Face '+value+'" viewBox="0 0 64 64"><rect width="64" height="64" rx="10" fill="'+theme.body+'"/>' +
    '<g opacity=".28">'+layers+'</g><g fill="'+theme.pip+'">'+dots+'</g></svg>';
}

export function mountFinishEditor(form) {
  const result = form.querySelector('.finish-result');
  const choices = {color:form.querySelector('[data-choices=color]'),print:form.querySelector('[data-choices=print]')};
  const palette = ['white','ivory','sky','rose','mint','navy','burgundy','darkgreen','yellow','pink',
    'black','fire','gold','purple','darkgrey','brown','silver'];
  const prints = [...new Set(['none','daisy','blossom','hibiscus','cat','tabby','panda','monkey','dragon','elephant',...Object.keys(offlinePrints)])];
  let color, print;

  function renderSelection() {
    for (const button of form.querySelectorAll('[data-finish]')) {
      button.setAttribute('aria-pressed',String(button.value === (button.dataset.finish === 'color' ? color : print)));
    }
    const theme = diceSetFor(makeOfflineDiceSet(color,print));
    result.innerHTML = [1,2,3,4,5,6].map(value=>faceMarkup(theme,value)).join('');
  }

  function buttons(kind, ids, catalog) {
    choices[kind].replaceChildren(...ids.map(id=>{
      const button = document.createElement('button');
      button.type = 'button';
      button.value = id;
      button.dataset.finish = kind;
      button.title = catalog[id].name;
      button.setAttribute('aria-label',catalog[id].name);
      if (kind === 'color') button.style.setProperty('--swatch',catalog[id].body);
      else {
        const art = id === 'none'
          ? '<circle cx="32" cy="32" r="21" fill="none" stroke="currentColor" stroke-width="3"/><path d="M17 47L47 17" stroke="currentColor" stroke-width="3"/>'
          : catalog[id].layers.map(([fill,path])=>'<path fill="'+fill+'" d="'+path+'"/>').join('');
        button.innerHTML = '<svg viewBox="0 0 64 64" aria-hidden="true">'+art+'</svg>';
      }
      button.onclick = ()=>{
        if (kind === 'color') color = id;
        else print = id;
        renderSelection();
      };
      return button;
    }));
  }

  buttons('print',prints,offlinePrints);
  return {
    load(id) {
      ({color,print} = diceSetFor(offlineDiceSetId(id)));
      buttons('color',palette.includes(color) ? palette : [...palette,color],offlineColors);
      renderSelection();
    },
    selection() { return {color,print}; }
  };
}
