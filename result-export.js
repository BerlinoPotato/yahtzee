import {translate} from './js/language.js';
import {fontCSS,fileLanguage} from './js/language-ui.js';
import {license} from './js/thai-font.js';
import {CATEGORIES, escape} from './views.js';
import {gameTotals, scoreTotals} from './js/dice-scoring.mjs';

const sheetStyle = `
*{box-sizing:border-box}body{max-width:68rem;margin:auto;padding:1rem;color:#193d33;background:#fff;font:1rem/1.5 system-ui,sans-serif}
h1,h2{line-height:1.2;overflow-wrap:anywhere}h1{font-size:2rem}section{margin:2rem 0}.scroll{overflow:auto}
table{border-collapse:separate;border-spacing:0;width:100%;font-variant-numeric:tabular-nums}
th,td{padding:.45rem .65rem;border-bottom:1px solid #cbd9d2;text-align:right;white-space:nowrap}
thead th{background:#edf4ee}th[scope=row]{text-align:left}table.detail tr>:first-child{position:sticky;left:0;text-align:left;background:#edf4ee}
@media print{body{max-width:none}.scroll{overflow:visible}table.detail{font-size:.75rem}th,td{padding:.2rem}}
`;

function categoryTables(game, scores, t) {
  const rounds = Array.from({length:game.max_rounds}, (_,i)=>i+1);
  const columns = rounds.map(round=>scores.filter(entry=>entry.round === round));
  const sums = columns.map((entries,index)=>{
    if (game.ruleset === 'column13') return scoreTotals(entries);
    const before = scoreTotals(scores.filter(entry=>entry.round < index+1));
    const after = scoreTotals(scores.filter(entry=>entry.round <= index+1));
    return {upperBonus:after.upperBonus-before.upperBonus, extra:after.extra-before.extra, grand:after.grand-before.grand};
  });
  const row = (label,values)=>'<tr><th scope="row">'+t(label)+'</th>'+values.map(value=>'<td>'+escape(value)+'</td>').join('')+'</tr>';
  // Short groups also fit a printed landscape page when a game has 50 columns.
  let html = '';
  for (let start=0; start<rounds.length; start+=5) {
    const group = rounds.slice(start,start+5);
    const groupValues = fn=>group.map(round=>fn(round-1));
    html += '<div class="scroll"><table class="detail"><thead><tr><th scope="col">'+t('Category')+'</th>'+
      group.map(round=>'<th scope="col">'+t('Round '+round)+'</th>').join('')+'</tr></thead><tbody>'+
      CATEGORIES.map(({label},category)=>row(label,groupValues(i=>{
        const entry = columns[i].find(score=>score.category === category);
        return entry?.crossed ? t('Crossed') : entry?.value ?? '—';
      }))).join('')+
      [['Upper bonus','upperBonus'],['Yahtzee bonus','extra'],['Round total','grand']].map(([label,key])=>
        row(label,groupValues(i=>columns[i].length ? sums[i][key] : '—'))).join('')+'</tbody></table></div>';
  }
  return html;
}

export function resultHtml(game,players,mode,locale='en') {
  const th=locale==='th';
  const t=text=>translate(text,locale);
  const ordered = players.map((player,i)=>({name:escape(player.name || t('Player '+(i+1))),
    scores:player.scores, totals:gameTotals(game,player.scores)})).sort((a,b)=>b.totals.grand-a.totals.grand);
  const title = game.status === 'finished' ? 'Final results' : 'Current results';
  const status = game.status === 'setup' ? 'Setup' : game.status === 'finished' ? 'Finished' : 'In progress';
  let rank = 0;
  const rows = ordered.map(({name,totals},i)=>{
    if (i === 0 || totals.grand !== ordered[i-1].totals.grand) rank=i+1;
    const points = [totals.grand, totals.upper, totals.lower, totals.upperBonus, totals.extra];
    return '<tr><td>'+rank+'</td><th scope="row">'+name+'</th>'+
      points.map(value=>'<td>'+escape(value)+'</td>').join('')+'</tr>';
  }).join('');
  return '<!doctype html><html lang="'+(th?'th':'en')+'"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" '+
    'content="default-src &apos;none&apos;; style-src &apos;unsafe-inline&apos;; '+(th?'font-src data:; ':'')+'base-uri &apos;none&apos;; form-action &apos;none&apos;">'+
    '<meta name="viewport" content="width=device-width, initial-scale=1"><title>'+escape(game.name)+' · '+t(title)+
    '</title><style>'+sheetStyle+(th?'/*'+license+'*/'+fontCSS+'body{font-family:"Noto Sans Thai",system-ui,sans-serif}':'')+'</style></head><body><main><p>'+t('Yahtzee Live')+' · '+t(mode === 'online' ? 'Online' : 'Physical')+
    '</p><h1>'+escape(game.name)+'</h1><p>'+t(title)+' · '+t(status)+' · '+escape(t('Round '+game.round+' of '+game.max_rounds))+
    '</p><section><h2>'+t('Standings')+'</h2>'+(ordered.length ? '<div class="scroll"><table><thead><tr>'+
      ['Rank','Player','Score','Upper subtotal','Lower subtotal','Upper bonus','Yahtzee bonus'].map(label=>'<th scope="col">'+t(label)+'</th>').join('')+
      '</tr></thead><tbody>'+rows+'</tbody></table></div>' : '<p>'+t('No players yet.')+'</p>')+'</section>'+
    ordered.map(({name,scores})=>'<section><h2>'+name+'</h2>'+categoryTables(game,scores,t)+'</section>').join('')+
    '</main></body></html>';
}

function downloadFile(file) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href=url; link.download=file.name;
  document.body.append(link); link.click(); link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}

export async function deliverResult(action,game,players,mode,nav=navigator,download=downloadFile) {
  const file = new File([resultHtml(game,players,mode,fileLanguage)],'yahtzee-'+mode+'-results.html',{type:'text/html'});
  if (action === 'share-result') {
    try {
      if (nav.share && nav.canShare?.({files:[file]})) {
        await nav.share({files:[file],title:fileLanguage==='th'?'ผลคะแนนยัตเซ':'Yahtzee results'});
        return 'Result shared.';
      }
    } catch (error) {
      if (error.name === 'AbortError') return '';
    }
  }
  download(file);
  return 'Result saved as an HTML file.';
}
