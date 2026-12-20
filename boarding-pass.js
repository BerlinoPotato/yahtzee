import {language} from './js/language.js';
import {languageChoice,loadThaiFont} from './js/language-ui.js';
import qrcode from './js/qrcode.mjs';

// Render once so the preview, download and native share all use the same pixels.
async function drawPass({player,game,pin},rounds,code,url,close=false,thai=false) {
  if(thai){
    loadThaiFont();
    await document.fonts.load('bold 20px "Noto Sans Thai"','ยัตเซ');
  }
  const logo=new Image();
  logo.src=new URL('./yahtzee-online-180.png',import.meta.url);
  await logo.decode();
  const canvas=document.createElement('canvas'), scale=2;
  canvas.width=420*scale; canvas.height=(url?566:324)*scale;
  const ctx=canvas.getContext('2d'), blue='#143fc4', navy='#0b2650';
  ctx.scale(scale,scale);
  function box(x,y,w,h,color,r=0) {
    ctx.fillStyle=color;
    if (!r || !ctx.roundRect) return ctx.fillRect(x,y,w,h);
    ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();
  }
  function label(text,x,y,size,color,width,align='left',face='Arial, sans-serif') {
    if(thai && /[ก-๛]/.test(text))face='"Noto Sans Thai", Arial, sans-serif';
    ctx.fillStyle=color;ctx.textAlign=align;
    ctx.font='bold '+size+'px '+face;
    ctx.fillText(text,x,y,width);
  }
  function die(x,y,angle,color,pips,spots) {
    ctx.save();ctx.translate(x,y);ctx.rotate(angle);
    box(-19,-19,38,38,color,7);
    ctx.fillStyle=pips;
    for(const [a,b] of spots){ctx.beginPath();ctx.arc(a,b,3,0,Math.PI*2);ctx.fill();}
    ctx.restore();
  }
  box(0,0,420,566,'#f9fcff');
  box(0,0,420,77,blue);
  ctx.drawImage(logo,22,19,39,39);
  label(thai?'ยัตเซ':'Yahtzee Live',69,46,20,'white',170);
  label(thai?'บัตรเชิญ':'PLAYER PASS',close?353:394,46,14,'white',close?100:135,'right');
  label(thai?'ผู้เล่น':'PLAYER',26,115,14,blue,200);
  label(player,22,178,64,navy,260);
  box(301,98,93,89,'#e2efff',14);
  label(thai?'รอบ':'ROUNDS',348,122,13,blue,82,'center');
  label(String(rounds).padStart(2,'0'),348,168,45,blue,82,'center');
  ctx.strokeStyle='#4a95fba0';
  for(let j=0;j<10;j++) {
    ctx.beginPath();ctx.moveTo(-15,203+j*4);
    ctx.quadraticCurveTo(99,172+j*5,203,218+j*2);
    ctx.quadraticCurveTo(307,264-j,440,202+j*4);
    ctx.stroke();
  }
  box(0,254,420,70,'#e7f1ff');
  label(game,24,299,31,navy,277);
  die(335,288,-.24,blue,'white',[[-10,-10],[0,0],[10,10]]);
  die(371,284,.28,'#ffa446',navy,[[-9,-9],[9,-9],[-9,9],[9,9]]);
  if(!url)return canvas;
  for(let x=17;x<403;x+=10)box(x,324,5,1,'#96acce');
  const qr=qrcode(0,'M');
  qr.addData(url.href);qr.make();
  const n=qr.getModuleCount(), unit=Math.floor(162*scale/(n+8))/scale;
  box(18,335,162,162,'white');
  for(let row=0;row<n;row++)for(let col=0;col<n;col++){
    if(qr.isDark(row,col))box(99+(col-n/2)*unit,416+(row-n/2)*unit,unit,unit,navy);
  }
  label(thai?'รหัสเชิญ':'INVITE CODE',200,364,14,blue,200);
  label(code,198,405,35,navy,200,'left','monospace');
  label(thai?'รหัสลับ':'PIN',200,437,14,blue,200);
  label(pin,198,476,35,navy,200,'left','monospace');
  box(0,509,420,57,blue);
  label(url.host+url.pathname,20,544,16,'white',291);
  label(thai?'เข้าร่วม \u2197':'Join \u2197',397,544,20,'white',75,'right');
  return canvas;
}

export async function boardingPass(result,rounds,path,thai=false) {
  const {game,player,pin,expires}=result;
  const url=new URL('./',location.href);
  if(thai)url.searchParams.set('lang','th');
  url.hash=path;
  const code=result.code.slice(0,3)+' '+result.code.slice(3);
  const text=thai?player+' มาเล่นยัตเซด้วยกันนะ!\n'+game+' · '+rounds+' รอบ\nรหัสเชิญ '+code+
    ' · รหัสลับ '+pin+'\nรหัสหมดอายุ '+new Date(expires).toLocaleString('th-TH')+'\n'+url.href:player+', come play '+game+' on Yahtzee Live!\n'+rounds+' '+(rounds===1?'round':'rounds')+
    ' \u00b7 Code '+code+' \u00b7 PIN '+pin+'\nCode expires '+new Date(expires).toLocaleString()+'\n'+url.href;
  const canvas=await drawPass(result,rounds,code,url,false,thai);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve));
  if(!blob)throw Error('Cannot export badge');
  const section=document.createElement('section');
  section.className='boarding-pass';
  section.innerHTML='<a target="_blank" rel="noopener noreferrer"></a>'+
    '<small>Share privately. Anyone with this badge can play until you replace the player link.</small><div><button class="primary" data-share>Share badge + link</button><button data-link>Copy link</button><button data-save>Save PNG</button>'+
    '<button data-copy>Copy text</button></div><p role="status"></p><textarea hidden readonly aria-label="Invitation"></textarea>';
  const link=section.querySelector('a'),status=section.querySelector('p');
  link.href=url.href;link.setAttribute('aria-label',text);link.append(canvas);
  const filename='Yahtzee-pass.png';
  const share=section.querySelector('[data-share]');
  const payload={files:[new File([blob],filename,{type:'image/png'})],text};
  share.hidden=!navigator.share||!navigator.canShare?.(payload);
  share.onclick=async()=>{
    try{await navigator.share(payload);}
    catch(error){if(error.name!=='AbortError')status.textContent='Share unavailable. Save the PNG and copy the text.';}
  };
  section.querySelector('[data-save]').onclick=()=>{
    const a=document.createElement('a');
    a.href=canvas.toDataURL();a.download=filename;a.click();
  };
  section.querySelector('[data-copy]').onclick=()=>copy(text);
  section.querySelector('[data-link]').onclick=()=>copy(url.href);
  async function copy(value){
    try{await navigator.clipboard.writeText(value);status.textContent='Invitation copied.';}
    catch{
      const area=section.querySelector('textarea');
      area.hidden=false;area.value=value;area.focus();area.select();
    }
  };
  return section;
}

export async function showGuestPass(app,read,active,start,options={}) {
  const card=document.createElement('article');
  card.className='guest-pass';
  app.replaceChildren(card);
  const close=document.createElement('button');
  close.className='dismiss-pass';
  close.setAttribute('aria-label','Cancel');
  close.textContent='×';
  close.onclick=()=>{if(active())options.cancel?.()};
  function dismissible(){if(options.cancel)card.append(close)}
  function message(text,retry=false) {
    const status=document.createElement('p');
    status.setAttribute('role','status');
    status.textContent=text;
    card.replaceChildren(status);
    dismissible();
    if(retry){
      const button=document.createElement('button');
      button.textContent='Try again';
      button.onclick=()=>showGuestPass(app,read,active,start,options);
      card.append(button);
    }
  }
  message('Checking your player pass…');
  let timer;
  try {
    if(!navigator.onLine)throw Error();
    const {game,player}=await Promise.race([read(),new Promise((_,reject)=>{timer=setTimeout(reject,18000);})]);
    if(!active())return;
    if(!player || player.robot)throw {status:403};
    if(game.status==='finished' && options.onUnavailable)return options.onUnavailable();
    if(game.status==='finished')return message('This game has ended. Ask the host for a new game invitation.');
    options.onValid?.();
    if(options.pasted){
      close.disabled=true;
      return start(false);
    }
    if(options.resume && ['playing','opening','intermission'].includes(game.status))return start(true);
    const name=player.name||'Player '+(Number(player.id)+1);
    const label=()=>name+' · '+game.name+' · '+game.max_rounds+(language.get()==='th'?' รอบ':' rounds');
    try{
      const top=await drawPass({player:name,game:game.name},game.max_rounds,undefined,undefined,!!options.cancel,language.get()==='th');
      top.setAttribute('role','img');
      top.setAttribute('aria-label',label());
      card.replaceChildren(top);
    }catch{message(label());}
    if(!active())return;
    const info=document.createElement('p');
    info.textContent='You’ll play as '+name+'.';
    const button=document.createElement('button');
    button.textContent='START GAME';
    button.onclick=()=>{
      if(!active())return;
      if(!navigator.onLine)return message('You’re offline. Reconnect to open your game.',true);
      button.disabled=true;
      close.disabled=true;
      start(false);
    };
    card.append(info,button);
    card.insertAdjacentHTML('afterend',languageChoice());
    const choice=card.nextElementSibling;
    choice.addEventListener('click',async event=>{
      const code=event.target.closest('[data-language]')?.dataset.language;
      if(!code)return;
      try {
        const image=await drawPass({player:name,game:game.name},game.max_rounds,undefined,undefined,!!options.cancel,code==='th');
        if(!active()||language.get()!==code)return;
        image.setAttribute('role','img');
        image.setAttribute('aria-label',label());
        card.querySelector('canvas')?.replaceWith(image);
      }catch{ /* The text and Start button remain available. */ }
    });
    dismissible();
  }catch(error){
    if(!active())return;
    if([403,404].includes(error.status)&&options.onUnavailable)return options.onUnavailable();
    if([401,403,404].includes(error.status))message('This player link is no longer available. Ask the host for a fresh badge.');
    else if(error.status===429)message('Too many attempts. Wait a moment, then try again.',true);
    else message(navigator.onLine?'The game server isn’t responding. Try again in a moment.':'You’re offline. Reconnect to open your game.',true);
  }finally{clearTimeout(timer);}
}
