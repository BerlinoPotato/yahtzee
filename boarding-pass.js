import qrcode from './js/qrcode.mjs';

// Render once so the preview, download and native share all use the same pixels.
async function drawPass({player,game,pin},rounds,code,url) {
  const logo=new Image();
  logo.src=new URL('./yahtzee-online-180.png',import.meta.url);
  await logo.decode();
  const canvas=document.createElement('canvas'), scale=2;
  canvas.width=420*scale; canvas.height=566*scale;
  const ctx=canvas.getContext('2d'), blue='#143fc4', navy='#0b2650';
  ctx.scale(scale,scale);
  function box(x,y,w,h,color,r=0) {
    ctx.fillStyle=color;
    if (!r || !ctx.roundRect) return ctx.fillRect(x,y,w,h);
    ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();
  }
  function label(text,x,y,size,color,width,align='left',face='Arial, sans-serif') {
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
  label('Yahtzee Live',69,46,20,'white',170);
  label('PLAYER PASS',394,46,14,'white',135,'right');
  label('PLAYER',26,115,14,blue,200);
  label(player,22,178,64,navy,260);
  box(301,98,93,89,'#e2efff',14);
  label('ROUNDS',348,122,13,blue,82,'center');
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
  for(let x=17;x<403;x+=10)box(x,324,5,1,'#96acce');
  const qr=qrcode(0,'M');
  qr.addData(url.href);qr.make();
  const n=qr.getModuleCount(), unit=Math.floor(162*scale/(n+8))/scale;
  box(18,335,162,162,'white');
  for(let row=0;row<n;row++)for(let col=0;col<n;col++){
    if(qr.isDark(row,col))box(99+(col-n/2)*unit,416+(row-n/2)*unit,unit,unit,navy);
  }
  label('INVITE CODE',200,364,14,blue,200);
  label(code,198,405,35,navy,200,'left','monospace');
  label('PIN',200,437,14,blue,200);
  label(pin,198,476,35,navy,200,'left','monospace');
  box(0,509,420,57,blue);
  label(url.host+url.pathname,20,544,16,'white',291);
  label('Join \u2197',397,544,20,'white',75,'right');
  return canvas;
}

export async function boardingPass(result,rounds) {
  const {game,player,pin,expires}=result;
  const url=new URL('./',location.href);
  url.hash='join/'+result.code;
  const code=result.code.slice(0,3)+' '+result.code.slice(3);
  const text=player+', come play '+game+' on Yahtzee Live!\n'+rounds+' '+(rounds===1?'round':'rounds')+
    ' \u00b7 Code '+code+' \u00b7 PIN '+pin+'\nExpires '+new Date(expires).toLocaleString()+'\n'+url.href;
  const canvas=await drawPass(result,rounds,code,url);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve));
  if(!blob)throw Error('Cannot export badge');
  const section=document.createElement('section');
  section.className='boarding-pass';
  section.innerHTML='<a target="_blank" rel="noopener noreferrer"></a>'+
    '<div><button class="primary" data-share>Share badge</button><button data-save>Save PNG</button>'+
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
  section.querySelector('[data-copy]').onclick=async()=>{
    try{await navigator.clipboard.writeText(text);status.textContent='Invitation copied.';}
    catch{
      const area=section.querySelector('textarea');
      area.hidden=false;area.value=text;area.focus();area.select();
    }
  };
  return section;
}
