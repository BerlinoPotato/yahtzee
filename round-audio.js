function victoryBuffer(context){
 const sr=32000,buf=context.createBuffer(1,sr*7,sr),a=buf.getChannelData(0),pi=2*Math.PI;
 let state=7351;function rnd(){state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296}
 function add(time,duration,fn){
 const start=Math.round(time*sr),end=Math.min(a.length,start+Math.floor(duration*sr));
 for(let i=start;i<end;i++){const t=(i-start)/sr;a[i]+=fn(t,t/duration)}
 }
 for(let j=0;j<31;j++){
 const u=j/31;let last=0;
 add(.02+1.94*(1.5*u-.5*u*u),.117,(t,k)=>{
 const x=rnd()*2-1,high=x-last;last=x;
 return (.04+.105*u)*Math.exp(-5.6*k)*(.5*high+Math.sin(pi*(171+34*Math.exp(-65*t))*t))
 })
 }
 const brass=(start,hz,len,vol)=>{
 for(const shift of [.998,1.002])add(start,len,(t,k)=>{
 const p=pi*hz*shift*t+.043*Math.sin(pi*5*t);
 const env=Math.min(1,t/.026)*Math.min(1,(len-t)/.12)*(1-.32*k);
 return vol*.5*env*(Math.sin(p)+.39*Math.sin(2*p)+.17*Math.sin(3*p)+.07*Math.sin(4*p))
 })
 };
 for(const [s,hz,d] of [[1.96,392,.21],[2.15,523.25,.22],[2.34,659.25,.24],[2.55,784,.46],[2.99,659.25,.23],[3.2,784,.24],[3.41,1046.5,1.23]]){
 brass(s,hz,d,.125);brass(s,hz/2,d,.067);brass(s+.13,hz,d,.025)
 }
 for(const [s,tones,d] of [[1.96,[130.81,196,261.63],.69],[2.59,[146.83,196,246.94],.8],[3.41,[130.81,196,261.63,329.63,392],1.36]])for(const hz of tones)brass(s,hz,d,.055);
 for(let i=0;i<42;i++){
 const spacing=.19+rnd()*.24;
 for(let s=3.56+rnd()*.6;s<6.92;s+=spacing*(.86+.32*rnd())){
 const amplitude=(.012+.057*rnd())*Math.min(1,(s-3.5)*2,(7-s)*.8);let prev=0;
 for(const delay of [0,.009,.023])add(s+delay,.075,(t,k)=>{
 const v=rnd()*2-1;prev=.42*prev+.58*v;return amplitude*prev*Math.exp(-5*k)
 })
 }}
 for(const [s,f] of [[2.55,1568],[3.41,2093],[3.62,2637],[3.84,3136],[4.05,4186]])add(s,.79,(t,k)=>.033*Math.min(1,t/.007)*Math.exp(-5*k)*Math.sin(pi*f*t));
 for(let j=0;j<a.length;j++)a[j]=.85*Math.tanh(a[j]*1.45)*Math.min(1,(a.length-j)/1600);
 return buf
}
function runnerUpBuffer(context){
 const sr=32000,buffer=context.createBuffer(1,sr*3.6,sr),a=buffer.getChannelData(0);
 const pi=2*Math.PI;
 function wah(start,duration,from,to){
   let phase=0;
   for(let i=0;i<duration*sr;i++){
     const t=i/sr,u=t/duration;
     const pitch=from+(to-from)*(1-Math.pow(1-u,2))+2.6*Math.sin(5.3*pi*t)*u;
     phase+=pi*pitch/sr;
     const gain=.125*Math.min(1,t/.042,(duration-t)/.14)*(1-.35*u);
     a[Math.floor(start*sr)+i]+=gain*(Math.sin(phase)+.56*Math.sin(2*phase)+(.47-.28*u)*Math.sin(3*phase)+.12*Math.sin(5*phase));
   }
 }
 wah(.025,.29,344,298);wah(.38,.76,273,181);
 let state=596;
 const rnd=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296};
 for(let i=0;i<23;i++){
   const spacing=.23+.19*rnd();
   for(let t=.91+.5*rnd();t<3.45;t+=spacing*(.88+rnd()*.24)){
     const gain=(.023+.043*rnd())*Math.min(1,(t-.9)*2.7,(3.46-t)*.92);
     let last=0;
     for(const lag of [0,.011,.026]){
       const begin=Math.floor(sr*(t+lag));
       for(let j=0;j<sr*.069;j++){
         last=.48*last+.52*(rnd()*2-1);
         a[begin+j]+=gain*last*Math.exp(-j/(sr*.014));
       }
     }
   }
 }
 return buffer
}

const buffers = new WeakMap();
export function playResult(context, first) {
  let sounds = buffers.get(context);
  if (!sounds) buffers.set(context,sounds={});
  const source = context.createBufferSource();
  source.buffer = sounds[first] ??= first ? victoryBuffer(context) : runnerUpBuffer(context);
  return source;
}
