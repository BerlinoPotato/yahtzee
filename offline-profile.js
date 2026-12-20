import {dotStyles,offlineFinish,diceSetFor, makeOfflineDiceSet, offlineColors, offlineDiceSetId, offlinePrints} from './js/dice-sets.mjs';
import {FACE_PIPS} from './dice-model.js';

// Project a small die without allocating another WebGL context in Settings.
function faceMarkup(theme, value, style, light, id) {
  const raised = style === 'raised', classic = style === 'classic';
  const x = 50 + light * (raised ? 3 : -3);
  const y = raised ? 24 : 76;
  const [red,green,blue] = theme.pip.slice(1).match(/../g).map(hex=>parseInt(hex,16));
  const bright = .213*red+.715*green+.072*blue > 128;
  const highlight = bright ? '#fff' : '#b7c5cc';
  const shadow = bright ? '#838a98' : '#06080b';
  const fill = classic ? theme.pip : 'url(#'+id+')';
  const layers = theme.printLayers.map(([fill,path])=>'<path fill="'+fill+'" d="'+path+'"/>').join('');
  const dots = FACE_PIPS[value].map(spot=>{
    const x = 15 + (spot % 3)*17, y = 15 + Math.floor(spot/3)*17;
    return '<circle cx="'+x+'" cy="'+y+'" r="6.5"/>';
  }).join('');
  // Face facing the camera for each top value in dice-model's faceUp pose.
  const front = [null,2,6,2,2,1,5][value];
  const side = FACE_PIPS[front].map(i=>
    '<ellipse cx="'+(15+i%3*17)+'" cy="'+(56+Math.floor(i/3)*7)+'" rx="5" ry="2.5"/>').join('');
  return `<svg role="img" aria-label="Face ${value}" viewBox="-9 -6 82 92">
    <defs><radialGradient id="${id}" cx="${x}%" cy="${y}%" r="78%">
      <stop stop-color="${highlight}"/><stop offset="${bright?'.36':'.26'}" stop-color="${theme.pip}"/>
      <stop offset="1" stop-color="${shadow}"/></radialGradient></defs>
    <g transform="rotate(-7 32 38)">
      <rect width="64" height="78" rx="7" fill="${theme.body}"/>
      <rect width="64" height="78" rx="7" opacity=".36"/>
      <g fill="${theme.pip}" opacity=".36">${side}</g>
      <g transform="scale(1 .79)"><rect width="64" height="64" rx="7" fill="${theme.body}"/>
        <g opacity=".28">${layers}</g>
        <g fill="${fill}">${dots}</g>
      </g>
    </g></svg>`;
}

export function mountFinishEditor(form) {
  const result = form.querySelector('.finish-result');
  const choices = {color:form.querySelector('[data-choices=color]'),print:form.querySelector('[data-choices=print]')};
  const palette = ['white','ivory','sky','rose','mint','navy','burgundy','darkgreen','yellow','pink',
    'black','fire','gold','purple','darkgrey','brown','silver'];
  const prints = [...new Set(['none','daisy','blossom','hibiscus','cat','tabby','panda','monkey','dragon','elephant',...Object.keys(offlinePrints)])];
  let color, print, dotStyle, light;
  const slider = form.querySelector('#dot-light');
  const examples = slider ? dotStyles.map(style=>{
    const button=document.createElement('button');
    button.type='button';
    button.setAttribute('aria-label',style[0].toUpperCase()+style.slice(1));
    button.onclick=()=>{ dotStyle=style; renderSelection(); };
    form.querySelector('#dot-styles').append(button);
    return button;
  }) : [];
  if(slider)slider.oninput=()=>{light=Number(slider.value); renderSelection();};

  function renderSelection() {
    for (const button of form.querySelectorAll('[data-finish]')) {
      button.setAttribute('aria-pressed',String(button.value === (button.dataset.finish === 'color' ? color : print)));
    }
    const theme = diceSetFor(makeOfflineDiceSet(color,print));
    if(slider){
      slider.value=light;
      slider.disabled=dotStyle==='classic';
      slider.style.setProperty('--progress',(light+12)/24*100+'%');
      slider.setAttribute('aria-valuetext',light===0?'Center':Math.abs(light)+(light<0?' steps left':' steps right'));
    }
    examples.forEach((button,i)=>{
      button.setAttribute('aria-pressed',String(dotStyles[i]===dotStyle));
      button.innerHTML=faceMarkup(theme,3,dotStyles[i],light,'example-'+i);
    });
    result.innerHTML=[1,2,3,4,5,6].map(value=>faceMarkup(theme,value,dotStyle,light,'result-'+value)).join('');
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
    load(id,player) {
      ({dotStyle,light}=offlineFinish(player));
      ({color,print} = diceSetFor(offlineDiceSetId(id)));
      buttons('color',palette.includes(color) ? palette : [...palette,color],offlineColors);
      renderSelection();
    },
    selection() { return {color,print,dotStyle,light}; }
  };
}
