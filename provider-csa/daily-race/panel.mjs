// Embedded in the existing Winners component. The local example passes its
// own data loader and never receives credentials or connects to the server.
export function mountRace(host,example){
 const box=document.createElement('details');
 box.className='raceBox';
 host.append(box);
 const root=box;
 root.innerHTML=`<summary>Tartanka maalinlaha ah <span>ETB</span></summary><style>
 .raceBox{color:#f1f5fa;font:14px/1.5 system-ui,sans-serif;background:#0a1927;font-variant-numeric:tabular-nums;text-align:left;box-sizing:border-box}
 .raceBox *{box-sizing:border-box}
 .raceBox summary{cursor:pointer;list-style-position:inside;padding:13px 14px;font-weight:650;color:#85ebbc;border-bottom:1px solid #26394a}
 .raceBox summary span{float:right;color:#a5b9cc;font-size:12px}
 .raceBox .inside{padding:12px;display:grid;gap:14px;min-width:0;grid-template-columns:minmax(0,1fr)}
 .raceBox .stage{background:radial-gradient(ellipse at 95% 30%,#1b826a,transparent 65%),linear-gradient(115deg,#094639,#072c2f);position:relative;isolation:isolate;overflow:hidden;border:1px solid #29735e;border-radius:17px;padding:18px 14px}
 .raceBox .stage svg{width:40%;max-width:155px;position:absolute;right:-1%;top:3%;z-index:-1}
 .raceBox .stage b{display:block;margin:7px 0 0;font-size:clamp(27px,6vw,36px);line-height:1.08;letter-spacing:-1px;color:white}
 .raceBox .stage b em{font-size:15px;font-style:normal;letter-spacing:.01em}
 .raceBox small{color:#b7c9d8;font-size:12px;display:block}
 .raceBox .stage small{color:#b7efd9}
 .raceBox .stage .tag{color:#e1ff93;font-weight:800;font-size:11px;letter-spacing:.12em}
 .raceBox time{font-size:16px;letter-spacing:.03em;color:#e4ffab}
 .raceBox .row{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
 .raceBox .metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1px;background:#25384a;border:1px solid #25384a;border-radius:14px;overflow:hidden}
 .raceBox .metrics div{background:#112337;padding:10px 12px}
 .raceBox .metrics b{font-size:18px;overflow-wrap:anywhere}
 .raceBox .schedule{border-radius:12px;border:1px solid #2a3d4f;padding:0 10px}
 .raceBox .schedule summary{padding:10px 0;color:#d8e4ed;border:none}
 .raceBox table{width:100%;border-collapse:collapse;color:#ebf1f7;white-space:nowrap;font-size:clamp(11px,3.2vw,14px)}
 .raceBox td,.raceBox th{text-align:right;padding:9px 3px;border-bottom:1px solid #273a4b}
 .raceBox th{color:#acc0d1;font-weight:500}
 .raceBox td:first-child,.raceBox th:first-child{text-align:left}
 .raceBox td:last-child{color:#91eaba;font-weight:650}
 .raceBox tr:first-child td:first-child{color:#ffcf65}
 .raceBox tr.mine{background:#184637}
 .raceBox h3{font-size:16px;font-weight:650;color:white;margin:0}
 .raceBox p{margin:0;line-height:1.55;color:#bdcede;font-size:13px}
 .raceBox .hint{color:#ffe0a1}
 .raceBox .meter{margin-top:11px;height:6px;background:#284251;border-radius:6px;overflow:hidden}
 .raceBox .meter div{height:100%;background:#59d89d}
 .raceBox button{cursor:pointer;border:1px solid #34556b;border-radius:10px;padding:9px 13px;color:#fff;background:#153149;font:inherit}
 .raceBox button:disabled{opacity:.4}
 .raceBox .switcher{display:flex;border-radius:10px;background:#051423;padding:3px;margin:10px 0;gap:3px}
 .raceBox .switcher button{flex:1;padding:8px 4px;border:0;font-size:13px;background:none;color:#b6c9db}
 .raceBox .switcher button[aria-pressed="true"]{color:#effff9;background:#146047}
 .raceBox .payout{background:#11283a;border-radius:12px;padding:12px;line-height:1.8;font-size:13px}
 .raceBox .payout .row:last-child{margin-top:7px;padding-top:7px;border-top:1px solid #34556b;color:#97edc6}
 .raceBox .pick{display:flex;gap:5px;align-items:center;margin:12px 0;font-size:13px}
 .raceBox .pick input{color:white;border:1px solid #3f6076;background:#0b1f31;padding:8px 5px;width:69px;font:inherit;border-radius:8px}
 .raceBox .pick button{font-size:12px;padding:8px}
 .raceBox .pick button:last-child{margin-left:auto}
 .raceBox [hidden]{display:none!important}
 </style>
 <div class="inside">
  <div class="stage">
   <svg viewBox="0 0 160 154" aria-hidden="true">
    <defs><linearGradient id="race-gold"><stop stop-color="#cf7410"/><stop offset=".32" stop-color="#fff9bf"/><stop offset=".58" stop-color="#ffcf54"/><stop offset="1" stop-color="#bd5e0b"/></linearGradient></defs>
    <g fill="none" stroke="#b6ffce" opacity=".35" transform="rotate(-26 80 80)"><ellipse cx="84" cy="79" rx="102" ry="32"/><ellipse cx="84" cy="79" rx="92" ry="39"/><ellipse cx="84" cy="79" rx="84" ry="48"/></g>
    <g transform="rotate(9 80 82)">
    <path d="M52 40H26Q30 80 66 82M108 40H134Q130 80 94 82" fill="none" stroke="url(#race-gold)" stroke-width="8"/>
    <path d="M46 33H114Q112 84 87 92L86 106L101 111V119H59V111L74 106L73 92Q48 84 46 33" fill="url(#race-gold)"/>
    <rect x="42" y="28" width="76" height="9" rx="4" fill="#fff0a6"/>
    <path d="M80 44L86 56L100 58L90 68L92 81L80 74L68 81L70 68L60 58L74 56Z" fill="#ad5e11"/>
    <path d="M55 118H105L111 133H49Z" fill="#09253a"/><path d="M48 134H112" stroke="#efbb57" stroke-width="4"/>
    </g><path d="M22 5L25 15L35 18L25 21L22 31L19 21L9 18L19 15ZM134 91L137 99L145 102L137 105L134 113L131 105L123 102L131 99Z" fill="#fbf5bd"/>
   </svg>
   <div class="tag">SUPERWINN &nbsp; / &nbsp; MAANTA</div>
   <b>300,000 <em>ETB</em></b>
   <small>Ilaa 1,000 qof</small>
   <div style="margin-top:23px"><small>Waxaa harsan</small><time>--:--:--</time></div>
  </div>
  <p class="hint" role="status"></p>
  <div class="metrics" hidden>
   <div><small>Kaalintayda</small><b data-k="rank"></b></div>
   <div><small>Dhibcahayga</small><b data-k="score"></b></div>
   <div><small>Gunnadayda</small><b data-k="prize"></b></div>
   <div><small>Sugaya xaqiijin</small><b data-k="pending"></b></div>
  </div>
  <div class="payout" hidden>
   <div class="row"><span>Guusha ciyaarta</span><b data-k="win"></b></div>
   <div class="row"><span>Abaalmarinta tartanka</span><b data-k="bonus"></b></div>
   <div class="row"><span>Wadarta wareegga</span><b data-k="both"></b></div>
  </div>
  <div class="money" hidden>
    <div class="row"><b data-k="recipients"></b><small data-k="allocated"></small></div>
    <div class="meter"><div></div></div>
    <small style="margin-top:6px" data-k="balance"></small>
  </div>
  <div class="listing" hidden>
   <div class="row"><h3>Tartanka</h3><small data-k="participants"></small></div>
   <div class="switcher"><button class="slots" type="button">1,000 boos</button><button type="button" class="ranks">Dhibcaha</button></div>
   <small class="legend"></small>
   <div class="pick"><label>Boos <input type="number" min="1" max="1000" value="1"></label><button type="button" class="go">Eeg</button><button type="button" class="end">991–1,000</button></div>
   <table><thead><tr><th>#</th><th>Ciyaaryahan</th><th>Dhibco</th><th class="amount">Qaddar ETB</th></tr></thead><tbody></tbody></table>
   <div class="row pages" style="margin-top:12px"><button type="button" class="back">Hore</button><small data-k="page"></small><button type="button" class="next">Xiga</button></div>
  </div>
  <details class="schedule"><summary>Qaybinta gunnooyinka</summary>
    <table><thead><tr><th>Qofkiiba</th><th>Dad</th><th>Wadarta ETB</th></tr></thead><tbody></tbody></table>
  </details>
  <p>Hal dhibic ayaa lagu helaa wareeg rasmi ah oo la xaqiijiyey marka lacagta la helay ay ka badan tahay saamiga lagu ciyaaray. Marka dhibcuhu siman yihiin, qofkii hor gaaray ayaa horreeya.</p>
  <p>Dadka safka ku jira ee aan shalay gunno helin ayaa mudnaan leh. Kadib waxaa la raacaa waqtiga guushii ugu horreysay ee la xaqiijiyey. Maalintii hal gunno ayaa ugu badan qofkiiba. Lacagta aad dhigatay wax saamayn ah kuma laha kala sarreynta. Guul kasta oo rasmi ah si buuxda ayaad u helaysaa, xataa marka ay guuluhu isku xigaan.</p>
  <small data-k="date"></small><button type="button" class="reload">Cusboonaysii</button>
 </div>`;
 const q=s=>root.querySelector(s),set=(name,v)=>q('[data-k="'+name+'"]').textContent=v;
 const fmt=n=>n.toLocaleString('en-US');
 let current,mode="slots",page=0,clock,poll,controller,version=0;
 function add(table,values,mine=false){
  const row=table.insertRow();if(mine)row.className='mine';
  for(const v of values)row.insertCell().textContent=v;
 }
 function list(){
  const target=q('.listing tbody');target.replaceChildren();
  const prizes=mode==='slots',n=prizes?1000:current.board.length;
  q('.ranks').setAttribute('aria-pressed',String(!prizes));q('.slots').setAttribute('aria-pressed',String(prizes));
  q('.legend').textContent=prizes?'Jadwalka abaalmarinta. Calaamadda — waxay muujinaysaa boos bannaan.':'Kaalinta waxaa go’aamiya dhibcaha. Kala hormarinta gunnada ka eeg xeerarka hoose.';
  q('.amount').textContent=prizes?'Qaddar ETB':'Gunno ETB';
  q('.pick').hidden=!prizes;
  page=Math.max(0,Math.min(page,Math.ceil(n/10)-1));
  if(prizes){
   const entries=new Map(current.entries.map(v=>[v.slot,v]));
   for(let i=page*10;i<page*10+10;i++){
    const r=entries.get(i+1);
    add(target,[i+1,r?.player??'—',r?fmt(r.score):'—',fmt(current.prizeTable[i])],i+1===current.me?.slot);
   }
  }else for(const r of current.board.slice(page*10,page*10+10))add(target,[r.rank,r.player,fmt(r.score),r.prize?fmt(r.prize):'—'],r.rank===current.me?.rank);
  if(!n){const cell=target.insertRow().insertCell();cell.colSpan=4;cell.textContent='Weli guul la xaqiijiyey ma jirto.';}
  q('.pages').hidden=n<=10;
  q('.back').disabled=page===0;q('.next').disabled=(page+1)*10>=n;
  set('page',(page+1)+' / '+Math.ceil(n/10));
 }
 const clear=()=>{clearInterval(clock);clearTimeout(poll);controller?.abort();version++;};
 function hide(){
  current=null;page=0;mode="slots";q(".payout").hidden=true;
  for(const s of ['.metrics','.money','.listing','.schedule'])q(s).hidden=true;
  q('.listing tbody').replaceChildren();
  for(const el of root.querySelectorAll('[data-k]'))el.textContent='';
  q('time').textContent='--:--:--';
 }
 function show(data){
  if(!Array.isArray(data.prizeTable)||data.prizeTable.length!==1000||!Array.isArray(data.entries)||!Array.isArray(data.board)||data.board.length>1000||!Array.isArray(data.awards)||data.prizePool!==300000||
    !Number.isFinite(data.now)||data.ends-data.starts!==86400000||data.now<data.starts||data.now>=data.ends)throw Error('RACE_DATA');
  if(current?.starts!==data.starts)page=0;
  current=data;
  q('.hint').textContent=example?'Tusaale keliya • Xog iyo lacago tijaabo ah':data.paid?'Gunnooyinka la bixiyey oo keliya ayaa muuqda.':'Qorshe tijaabo ah • Lacag lama bixin.';
  for(const s of ['.metrics','.money','.listing','.schedule'])q(s).hidden=false;
  set('rank',data.me?.rank?'#'+fmt(data.me.rank):'—');set('score',fmt(data.me?.score??0));
  set('prize',fmt(data.me?.prize??0)+' ETB');set('pending',fmt(data.me?.pending??0));
  const hasWin=Boolean(data.me?.officialMinor&&data.me?.prize);
  q('.payout').hidden=!hasWin;
  if(hasWin){
   const cents=BigInt(data.me.officialMinor),bonus=BigInt(data.me.prize)*100n;
   const money=n=>fmt(n/100n)+(n%100n?'.'+String(n%100n).padStart(2,'0'):'')+' ETB';
   set('win',money(cents));set('bonus',money(bonus));set('both',money(cents+bonus));
  }
  set('recipients',fmt(data.recipients)+' / 1,000 qof');set('allocated',fmt(data.planned)+' ETB');
  set('balance','Waxaa haray '+fmt(data.remaining)+' ETB');
  q('.meter div').style.width=100*data.planned/data.prizePool+'%';
  set('participants',fmt(data.participants)+' ciyaaryahan');
  const tbody=q('.schedule tbody');tbody.replaceChildren();
  for(const [amount,count] of data.awards)add(tbody,[fmt(amount),fmt(count),fmt(amount*count)]);
  add(tbody,['Wadar','1,000','300,000']);
  set('date',new Date(data.starts+10800000).toISOString().slice(0,10)+' · Saqda dhexe ayaa la bilaabaa maalin cusub (UTC+3).');
  list();
  const origin=performance.now();
  const tick=()=>{
   const seconds=Math.ceil((data.ends-data.now-(example?0:performance.now()-origin))/1000);
   if(seconds<=0){hide();void refresh();return;}
   q('time').textContent=[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(v=>String(v).padStart(2,'0')).join(':');
  };
  tick();if(!example)clock=setInterval(tick,1000);
 }
 async function refresh(){
  clear();if(!box.open||document.hidden)return;
  const n=version;
  if(!current)q('.hint').textContent='Waa la hubinayaa…';
  try{
   if(example){show(example());return;}
   controller=new AbortController();
   const res=await fetch('/api/csa/daily-race',{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(8500)]),credentials:'same-origin',cache:'no-store',redirect:'error'});
   if(n!==version)return;
   if(res.status===401){hide();q('.hint').textContent='Gal akoonkaaga si aad u aragto kaalintaada.';return;}
   if(!res.ok)throw Error();
   const data=await res.json();if(n===version)show(data);
  }catch{if(n===version){hide();q('.hint').textContent='Xogta hadda lama heli karo. Dib u tijaabi.';}}
  if(n===version&&!example)poll=setTimeout(refresh,60000);
 }
 const toggle=()=>{if(box.open&&!document.hidden)void refresh();else{clear();hide();}};
 for(const type of ['slots','ranks'])q('.'+type).onclick=()=>{mode=type;page=0;list();};
 q('.go').onclick=()=>{
  const input=q('.pick input');
  if(input.value&&input.reportValidity()){page=Math.floor((input.valueAsNumber-1)/10);list();}
 };
 q('.end').onclick=()=>{page=99;q('.pick input').value=1000;list();};
 q('.back').onclick=()=>{page--;list();};q('.next').onclick=()=>{page++;list();};
 q('.reload').onclick=refresh;box.ontoggle=toggle;
 document.addEventListener('visibilitychange',toggle);
 hide();if(example)box.open=true;
 return {refresh,dispose(){clear();document.removeEventListener('visibilitychange',toggle);box.ontoggle=null;box.remove();}};
}
