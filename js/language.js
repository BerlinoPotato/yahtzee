import {thai} from './thai.js';

export function preference(storage) {
  const key='yahtzee.language';
  let current='en';
  try {
    storage ??= globalThis.localStorage;
    if(storage?.getItem(key)==='th') current='th';
  } catch { /* Private browsing can block storage. */ }
  return {
    get:()=>current,
    set(value){
      current=value==='th'?'th':'en';
      try {storage?.setItem(key,current);} catch { /* Remember for this page. */ }
    }
  };
}

export const language=preference();
const faces=['ones','twos','threes','fours','fives','sixes'];
const patterns=[
  [/^Round (\d+) scorecard$/,'ใบบันทึกคะแนนรอบที่ $1'],
  [/^Round (\d+) confirmed\. Waiting for the admin\.$/,'ยืนยันรอบที่ $1 แล้ว รอผู้จัดเกม'],
  [/^Confirm & lock round (\d+)$/,'ยืนยันและล็อกรอบที่ $1'],
  [/^(\d+) robots?$/,'คู่แข่งคอมพิวเตอร์ $1 คน'],
  [/^(?:(\d+) rounds? · )?Join as (.+)\?$/,(_,r,p)=>(r?r+' รอบ · ':'')+'เข้าเกมในชื่อ '+p+' หรือไม่'],
  [/^(.+) · (.+) · (\d+) rounds$/,'$1 · $2 · $3 รอบ'],
  [/^(\d+) (above|below) the (.+) standard of (\d+)$/,(_,n,d,c,s)=>translate(c,'th')+(d==='above'?' สูงกว่า':' ต่ำกว่า')+'เกณฑ์ '+s+' อยู่ '+n+' คะแนน'],
  [/^(Table scorecards|Upper scorecard|Lower scorecard), round (\d+)$/,(_,table,r)=>({ 'Table scorecards':'ใบบันทึกคะแนน','Upper scorecard':'คะแนนส่วนบน','Lower scorecard':'คะแนนส่วนล่าง'})[table]+' รอบที่ '+r],
  [/^All player scores for round (\d+)$/,'คะแนนผู้เล่นทุกคนรอบที่ $1'],
  [/^Face (\d)$/,'หน้า $1'], [/^(\d), excluded$/,'$1 ไม่นับคะแนน'],
  [/^Die (\d+): unknown$/,'ลูกที่ $1 ยังไม่ระบุแต้ม'], [/^Die (\d+): (\d)$/,'ลูกที่ $1 แต้ม $2'],
  [/^Example dice (.+)$/,'ตัวอย่างลูกเต๋า $1'], [/^Selected dice: (.+)$/,'ลูกเต๋าที่เลือก $1'], [/^Confirmed dice: (.+)$/,'ลูกเต๋าที่ยืนยัน $1'],
  [/^Roll dice, (.*?)?(\d+) left$/,'ทอยลูกเต๋า $1เหลือ $2 ครั้ง'],
  [/^(.+) (locked|crossed out) (.+?) · (\d+) points?(.*)$/,(_,name,action,label,n,tail)=>
    name+(action==='locked'?' ลง':' ขีดทิ้ง')+translate(label,'th')+' · '+n+' คะแนน'+tail.replace('upper bonus','โบนัสส่วนบน').replace('Yahtzee bonus','โบนัสยัตเซ').replace('Timeout','หมดเวลา').replace(/R(\d+)/,'รอบ $1')],
  [/^(.+) · (Crossed out|\d+ points?)(.*)$/,(_,label,score,extra)=>translate(label,'th')+' · '+translate(score,'th')+extra.replace('upper bonus','โบนัสส่วนบน').replace('Yahtzee bonus','โบนัสยัตเซ')],
  [/^Round (\d+) of (\d+)(?: · Turn (\d+) of 13)?$/,(_,r,n,t)=>'รอบที่ '+r+' จาก '+n+(t?' · ตาที่ '+t+' จาก 13':'')],
  [/^Round (\d+) · (\d+)\/13 categories$/,'รอบที่ $1 · ลงแล้ว $2/13 หมวด'],
  [/^Turn (\d+) of 13(?: · (.+) to play)?$/,(_,n,p)=>'ตาที่ '+n+' จาก 13'+(p?' · ตาของ'+p:'')],
  [/^Round (\d+)$/,'รอบที่ $1'], [/^R(\d+)$/,'รอบ $1'],
  [/^(\d+)\/13 categories$/,'ลงแล้ว $1/13 หมวด'],
  [/^My scorecard · (\d+)\/13 categories this round$/,'คะแนนของฉัน · รอบนี้ลงแล้ว $1/13 หมวด'],
  [/^Upper (\d+)\/63 · \+(\d+) bonus$/,'ส่วนบน $1/63 · โบนัส +$2'],
  [/^Yahtzee bonus \+(\d+)$/,'โบนัสยัตเซ +$1'],
  [/^Viewing round (\d+) · Return to round (\d+)$/,'กำลังดูรอบที่ $1 · กลับรอบที่ $2'],
  [/^(?:View )?[Rr]ound (\d+) results$/,'ผลรอบที่ $1'],
  [/^Ready for round (\d+)\?$/,'พร้อมเล่นรอบที่ $1 หรือยัง'],
  [/^(\d+) of (\d+) players ready$/,'พร้อมแล้ว $1 จาก $2 คน'],
  [/^Round (\d+) playground$/,'เตรียมเล่นรอบที่ $1'],
  [/^Player (\d+)$/,'ผู้เล่น $1'], [/^Seat (\d+)$/,'ที่นั่ง $1'],
  [/^(\d+) seconds?$/,'$1 วินาที'], [/^(\d+) points?$/,'$1 คะแนน'],
  [/^Rank (\d+)$/,'อันดับ $1'], [/^Target (\d+)$/,'เป้าหมาย $1'],
  [/^Sum of (ones|twos|threes|fours|fives|sixes)$/,(_,f)=>'รวมเฉพาะลูกที่ออก '+(faces.indexOf(f)+1)],
  [/^(.+)\. Target (\d+)\.$/,(_,rule,n)=>translate(rule,'th')+' เป้าหมาย '+n+' คะแนน'],
  [/^Confirm (\d+)$/,'ยืนยัน $1'], [/^Confirm (\d+) points?$/,'ยืนยัน $1 คะแนน'],
  [/^Points so far \((\d+)\/5 dice\)$/,'คะแนนตอนนี้ (ลูกเต๋า $1/5 ลูก)'],
  [/^(.+) \/ Round (\d+) \/ (.+)$/,'$1 / รอบที่ $2 / $3'],
  [/^(.+) · Round (\d+)$/,'$1 · รอบที่ $2'],
  [/^(.+) · Menu$/,'$1 · เมนู'],
  [/^(.+) (?:win|wins) the round!$/,'$1 ชนะรอบนี้!'],
  [/^(.+) (?:win|wins) the match!$/,'$1 ชนะเกมนี้!'],
  [/^(.+) tie for first!$/,'$1 ได้ที่หนึ่งร่วมกัน!'],
  [/^(.+) starts?!$/,'$1 เริ่มก่อน!'],
  [/^(.+) is rolling…$/,'$1 กำลังทอย…'],
  [/^(.+) is playing$/,'$1 กำลังเล่น'],
  [/^(.+)’s turn$/,'ตาของ $1'],
  [/^(.+) · Next · (.+)$/,'$1 · คนถัดไป $2'],
  [/^Next · (.+)$/,'คนถัดไป · $1'],
  [/^Your score · (\d+)$/,'คะแนนของคุณ · $1'],
  [/^Leader: (.+)$/,'ผู้นำคือ $1'], [/^Winner: (.+)$/,'ผู้ชนะคือ $1'],
  [/^Tie(?:d)?: (.+)$/,'เสมอกัน $1'],
  [/^Winning roll · (\d)$/,'แต้มที่ชนะ · $1'],
  [/^Tied on (\d) · Only the leaders reroll$/,'เสมอที่ $1 · เฉพาะคนที่ได้แต้มสูงสุดทอยใหม่'],
  [/^(\d+) (?:dice|to reroll) · (\d+) rolls? left$/,'ทอย $1 ลูก · เหลืออีก $2 ครั้ง'],
  [/^(\d+) left$/,'เหลือ $1 ครั้ง'],
  [/^Roll for (.+)$/,'ทอยให้ $1'],
  [/^Roll dice, (.+), (\d+) rolls? left$/,'ทอยลูกเต๋า $1 เหลืออีก $2 ครั้ง'],
  [/^(.+), roll the dice$/,'$1 ทอยลูกเต๋า'],
  [/^Waiting for (.+) to roll$/,'รอ $1 ทอยลูกเต๋า'],
  [/^Hold die (\d+), (\d)$/,'เก็บลูกที่ $1 แต้ม $2'],
  [/^Release die (\d+), (\d)$/,'ปล่อยลูกที่ $1 แต้ม $2'],
  [/^Die (\d+) is rolling$/,'กำลังทอยลูกที่ $1'],
  [/^You’ll play as (.+)\.$/,'คุณจะเล่นในชื่อ $1'],
  [/^Enter (.+) score$/,(_,label)=>'ลงคะแนน '+translate(label,'th')],

  [/^(Preview|Lock|Confirm) (.+?), (.+)$/,(_,verb,label,points)=>
    (verb==='Preview'?'ดูคะแนน ':'ยืนยัน ')+translate(label,'th')+' '+points.replace(/points?/,'คะแนน')
    .replace('upper bonus','โบนัสส่วนบน').replace('Yahtzee bonus','โบนัสยัตเซ').replace('highest immediate score','คะแนนสูงสุด').replace('Cross out','ขีดทิ้ง')],
  [/^Hip, hip, hooray! (.+) wins with (\d+) points?!$/,'ไชโย! $1 ชนะด้วยคะแนน $2 คะแนน!'],
  [/^Hip, hip, hooray! (.+) tie for first with (\d+) points?!$/,'ไชโย! $1 ได้ที่หนึ่งร่วมกันที่ $2 คะแนน!'],
  [/^Playground in (\d+)s$/,'กลับไปเล่นใน $1 วินาที'],
  [/^(\d+) steps left$/,'ไปทางซ้าย $1 ระดับ'], [/^(\d+) steps right$/,'ไปทางขวา $1 ระดับ'],
  [/^(.+) score$/,(_,label)=>'คะแนน '+translate(label,'th')],
  [/^(.+) dice$/,(_,color)=>'ลูกเต๋า'+translate(color,'th')]
];

export function translate(text,locale=language.get()) {
  if(locale!=='th'||!/[a-z]/i.test(text))return text;
  const key=text.trim().replace(/\s+/g,' ');
  let value=Object.hasOwn(thai,key)?thai[key]:undefined;
  if(value===undefined){
    for(const [pattern,replacement] of patterns){
      if(pattern.test(key)){value=key.replace(pattern,replacement);break;}
    }
  }
  return value===undefined?text:text.replace(text.trim(),()=>value);
}
