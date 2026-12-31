import {writeFile} from 'node:fs/promises';
import {mountRace} from './panel.mjs';
import {allocations,openSlots,slotAmount,awards,dayMs,places,prizeTable,prizePool} from '../server/daily-pool.mjs';
import {standings} from '../server/daily-race.mjs';

const pool=prizeTable;
const demo=`<!doctype html><html lang="so"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none';script-src 'unsafe-inline';style-src 'unsafe-inline'">
<title>Superwinn · Tartanka maalinlaha ah</title>
<style>
*{box-sizing:border-box}body{background:#04111d;color:#ebf3f7;margin:0 auto;width:min(100%,540px);padding:14px;font:15px/1.5 system-ui,sans-serif}
header{display:flex;align-items:center;justify-content:space-between;margin:6px 0 16px}header b{font-size:21px;letter-spacing:-1px;font-style:italic}header b i{color:#6be4b5}header span{font-size:11px;letter-spacing:.1em;color:#ffdb9a;border:1px solid #695a38;padding:4px 8px;border-radius:7px}
aside,main{background:#0c2032;border:1px solid #20354a;border-radius:17px;overflow:hidden}aside{padding:14px;margin-bottom:13px}
label{display:flex;align-items:center;justify-content:space-between;gap:5px;font-size:14px;font-weight:600}
output{font-variant-numeric:tabular-nums;color:#85ebbc}
input{margin:10px 0 13px;width:100%;accent-color:#61dca5;cursor:pointer}aside p,footer{font-size:13px;color:#b9cede;line-height:1.6;margin:0}footer{padding:15px 5px}
</style>
<header><b>SUPER<i>WINN</i></b><span>TUSAALE</span></header>
<aside>
<label for="people">Guuleystayaasha <output id="count"></output></label>
<input id="people" type="range" min="0" max="1200" value="1000">
<label for="hour">Waqtiga Itoobiya <output id="time"></output></label>
<input id="hour" type="range" min="0" max="1439" value="1439">
<p>Beddel tirada iyo waqtiga si aad u aragto sida gunnadu u qaybsanto. Xogta tusaalahan waa mala-awaal. Lacag lama dirayo.</p>
</aside>
<main></main>
<footer>Games Reserve ayaa bixiya ilaa 300,000 ETB maalintii marka tartanka la hawlgeliyo. Guusha ciyaarta iyo abaalmarinta tartanka si kala gaar ah ayaa loo diiwaangeliyaa. Lacagta aan la bixin waxay ku haraysaa kaydka.</footer>
<script>
const pool=${JSON.stringify(pool)},awards=${JSON.stringify(awards)},dayMs=${dayMs},places=${places},prizeTable=pool,prizePool=${prizePool};
${[mountRace,allocations,slotAmount,openSlots,standings].map(f=>f.toString()).join('\n')}
const get=id=>document.getElementById(id);
function sample(){
 const people=+get('people').value,minute=+get('hour').value;
 get('count').textContent=people.toLocaleString('en-US');
 get('time').textContent=[Math.floor(minute/60),minute%60].map(n=>String(n).padStart(2,'0')).join(':');
 const start=Date.parse(new Date(Date.now()+10800000).toISOString().slice(0,10)+'T00:00:00+03:00');
 const at=start+minute*60000;
 const rows=Array.from({length:people},(_,i)=>({user_id:'sample-'+i,public_id:String(10800001+i*13),
  first_win:start+Math.floor((at-start)*(i%2?people-(i+1)/2:i/2)/Math.max(1,people)),score:1+Math.floor((people-i-1)/17),deposit_minor:i%3===1?30000:100000}));
 const r=standings(rows,start,at);
 const me=r.byUser.get('sample-0')??null;
 if(me?.prize)me.officialMinor='325000';
 return {...r.summary,now:at,me};
}
const panel=mountRace(document.querySelector('main'),sample);
for(const node of document.querySelectorAll('input'))node.oninput=()=>panel.refresh();
</script></html>`;
await writeFile(process.argv[2],demo);
