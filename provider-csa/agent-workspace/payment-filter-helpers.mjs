// Reference labels: 1000004808.mp4, 33.5–41.5 seconds.
// All filtering is over the existing authorized, loaded payment rows.
// No endpoint, account access, amount, state or financial payload is changed.

export function AWPaymentMethod(row) {
  if (String(row?.method || '').toLowerCase() === 'agent') return 'EPOS';
  const value = row?.payment_method || row?.method || '';
  const normalized = String(value).trim().toLowerCase().replace(/[_-]+/g, ' ');
  if (normalized === 'epos') return 'EPOS';
  if (normalized === 'p2p' || normalized === 'p2p transfer') return 'P2P Transfer';
  return String(value);
}

export function AWPaymentState(value) {
  return ({completed:'Approved', approved:'Approved', paid:'Approved', pending:'Pending', rejected:'Rejected', cancelled:'Cancelled', failed:'Failed'})[String(value || '').toLowerCase()] || String(value || '');
}

export function AWPaymentValue(row, field, requests = false) {
  if (field === 'request_id') return row.request_id || (requests ? row.id : null);
  if (field === 'transaction_id') return row.transaction_id || row.transfer_id || row.id;
  if (field === 'player_external_id') return row.public_id || row.player_external_id;
  if (field === 'created') return row.created_at;
  if (field === 'transaction') return row.processed_at || row.completed_at || row.created_at;
  return row[field];
}

// Date inputs are Addis Ababa local time, independently of the device timezone.
// The inclusive upper limit covers the complete selected day/minute/second.
export function AWPaymentMillis(value, inclusiveEnd = false) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
  const text = String(value || '').trim();
  if (!text) return NaN;
  const local = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?$/;
  const parts = text.match(local);
  let source = text.replace(' ', 'T');
  if (parts) {
    const year=Number(parts[1]), month=Number(parts[2]), day=Number(parts[3]);
    const check=new Date(Date.UTC(year,month-1,day));
    if(check.getUTCFullYear()!==year || check.getUTCMonth()!==month-1 || check.getUTCDate()!==day || Number(parts[4]||0)>23 || Number(parts[5]||0)>59 || Number(parts[6]||0)>59) return NaN;
    if (source.length === 10) source += 'T00:00:00';
    source += '+03:00';
  }
  const milliseconds = Date.parse(source);
  if (!Number.isFinite(milliseconds)) return NaN;
  if (!inclusiveEnd || !parts) return milliseconds;
  return milliseconds + (text.length === 10 ? 86399999 : text.length === 16 ? 59999 : text.length === 19 ? 999 : 0);
}

export function AWPaymentMatches(row, filters = {}, requests = false) {
  for (const field of ['request_id','transaction_id','player_external_id']) {
    const wanted=String(filters[field] ?? '').trim();
    if (wanted && String(AWPaymentValue(row,field,requests) ?? '').trim() !== wanted) return false;
  }
  if (filters.method && AWPaymentMethod(row) !== filters.method) return false;
  if (filters.status && AWPaymentState(row.status) !== filters.status) return false;
  for (const field of ['created','transaction']) {
    const from=filters[field+'_from'] || (field==='created' ? filters.from : '');
    const to=filters[field+'_to'] || (field==='created' ? filters.to : '');
    if (!from && !to) continue;
    const actual=AWPaymentMillis(AWPaymentValue(row,field,requests));
    if (!Number.isFinite(actual)) return false;
    if (from) { const start=AWPaymentMillis(from); if (!Number.isFinite(start) || actual<start) return false; }
    if (to) { const end=AWPaymentMillis(to,true); if (!Number.isFinite(end) || actual>end) return false; }
  }
  return true;
}

export function AWPaymentStateOptions(rows = [], selected = '') {
  const actual=[...new Set(rows.map(row=>AWPaymentState(row.status)).filter(Boolean))];
  if (selected && !actual.includes(selected)) actual.push(selected);
  return [['','Both'],...actual.sort((a,b)=>a.localeCompare(b)).map(value=>[value,value])];
}

export function AWPaymentPresetRange(preset, now = Date.now()) {
  const local=new Date(Number(now)+10800000), year=local.getUTCFullYear(), month=local.getUTCMonth(), day=local.getUTCDate();
  let start=new Date(Date.UTC(year,month,day)), end=new Date(start);
  if(preset==='Yesterday') {start.setUTCDate(start.getUTCDate()-1);end=new Date(start);}
  else if(preset==='This Month') {start=new Date(Date.UTC(year,month,1));end=new Date(Date.UTC(year,month+1,0));}
  else if(preset==='Last Month') {start=new Date(Date.UTC(year,month-1,1));end=new Date(Date.UTC(year,month,0));}
  else if(preset==='Last 90 Days') start.setUTCDate(start.getUTCDate()-89);
  return {from:start.toISOString().slice(0,10)+'T00:00',to:end.toISOString().slice(0,10)+'T23:59'};
}

export function AWPaymentCalendarDays(year, month) {
  const leading=(new Date(Date.UTC(year,month,1)).getUTCDay()+6)%7;
  const count=new Date(Date.UTC(year,month+1,0)).getUTCDate();
  return [...Array(leading).fill(null),...Array.from({length:count},(_,index)=>index+1)];
}

export function AWPaymentRangePicker({title,from='',to='',onApply,onClose}) {
  const today=AWPaymentPresetRange('Today').from.slice(0,10);
  const [range,setRange]=m.useState({from,to}),[month,setMonth]=m.useState((from||to||today).slice(0,7)),[choosing,setChoosing]=m.useState('from'),[error,setError]=m.useState('');
  const [year,monthNumber]=month.split('-').map(Number),monthIndex=monthNumber-1;
  const months=['January','February','March','April','May','June','July','August','September','October','November','December'];
  function move(amount) {const next=new Date(Date.UTC(year,monthIndex+amount,1));setMonth(next.toISOString().slice(0,7));}
  function update(field,value) {setRange(previous=>({...previous,[field]:value}));setError('');if(value)setMonth(value.slice(0,7));}
  function choose(day) {
    const date=month+'-'+String(day).padStart(2,'0');setError('');
    if(choosing==='from' || !range.from || date<range.from.slice(0,10)) {
      setRange({from:date+'T'+(range.from.slice(11,16)||'00:00'),to:''});setChoosing('to');
    } else {setRange(previous=>({...previous,to:date+'T'+(previous.to.slice(11,16)||'23:59')}));setChoosing('from');}
  }
  function time(field,part,value) {
    if(value==='')return;
    const bounded=Math.max(0,Math.min(part==='hour'?23:59,Number(value)||0));
    const current=range[field]||today+'T'+(field==='from'?'00:00':'23:59');
    const hours=part==='hour'?String(bounded).padStart(2,'0'):current.slice(11,13);
    const minutes=part==='minute'?String(bounded).padStart(2,'0'):current.slice(14,16);
    update(field,current.slice(0,10)+'T'+hours+':'+minutes);
  }
  function apply(event) {
    event.preventDefault();
    if((range.from&&!Number.isFinite(AWPaymentMillis(range.from))) || (range.to&&!Number.isFinite(AWPaymentMillis(range.to)))) {setError('Enter a valid date and time.');return;}
    if(range.from&&range.to&&AWPaymentMillis(range.from)>AWPaymentMillis(range.to,true)) {setError('End date must be on or after the start date.');return;}
    onApply({...range});onClose();
  }
  return AWEl(SWStaffSheet,{title,onClose},AWEl('form',{className:'aw-payment-calendar',onSubmit:apply},
    AWEl('div',{className:'aw-calendar-inputs'},['from','to'].map(field=>AWEl('label',{key:field},field==='from'?'From':'To',AWEl('input',{type:'datetime-local',step:60,value:range[field],'aria-label':title+' '+(field==='from'?'From':'To'),onChange:event=>update(field,event.target.value)})))),
    AWEl('div',{className:'aw-calendar-body'},AWEl('section',{className:'aw-calendar-month'},
      AWEl('header',null,AWEl('button',{type:'button','aria-label':'Previous year',onClick:()=>move(-12)},'«'),AWEl('button',{type:'button','aria-label':'Previous month',onClick:()=>move(-1)},'‹'),AWEl('strong',null,months[monthIndex]+' '+year),AWEl('button',{type:'button','aria-label':'Next month',onClick:()=>move(1)},'›'),AWEl('button',{type:'button','aria-label':'Next year',onClick:()=>move(12)},'»')),
      AWEl('div',{className:'aw-calendar-grid'},['Mo','Tu','We','Th','Fr','Sa','Su'].map(day=>AWEl('span',{key:day,className:'aw-calendar-weekday'},day)),AWPaymentCalendarDays(year,monthIndex).map((day,index)=>{
        if(!day)return AWEl('span',{key:'blank'+index});
        const value=month+'-'+String(day).padStart(2,'0'),first=range.from.slice(0,10),last=range.to.slice(0,10),selected=value===first||value===last,inside=first&&last&&value>first&&value<last;
        return AWEl('button',{key:value,type:'button',className:(selected?'selected ':'')+(inside?'in-range ':''),'aria-label':value,'aria-pressed':selected,onClick:()=>choose(day)},day);
      }))),
      AWEl('div',{className:'aw-calendar-times'},['from','to'].map(field=>AWEl('fieldset',{key:field},AWEl('legend',null,field==='from'?'From':'To'),AWEl('label',null,'Hour',AWEl('input',{type:'number',min:0,max:23,value:range[field]?Number(range[field].slice(11,13)):field==='from'?0:23,'aria-label':(field==='from'?'From':'To')+' hour',onChange:event=>time(field,'hour',event.target.value)})),AWEl('label',null,'Minute',AWEl('input',{type:'number',min:0,max:59,value:range[field]?Number(range[field].slice(14,16)):field==='from'?0:59,'aria-label':(field==='from'?'From':'To')+' minute',onChange:event=>time(field,'minute',event.target.value)})))))),
    AWEl('div',{className:'aw-calendar-presets'},['Today','Yesterday','This Month','Last Month','Last 90 Days'].map(preset=>AWEl('button',{type:'button',key:preset,onClick:()=>{const next=AWPaymentPresetRange(preset);setRange(next);setMonth(next.from.slice(0,7));setChoosing('from');setError('');}},preset))),
    error&&AWEl('p',{role:'alert',className:'aw-error'},error),AWEl('footer',null,AWEl('button',{type:'submit',className:'teal'},'OK'))));
}

export function AWPaymentFilters({value={},source=[],requests=false,onApply,onClose}) {
  const [draft,setDraft]=m.useState({...value}),[picker,setPicker]=m.useState(null);
  const update=(field,next)=>setDraft(previous=>({...previous,[field]:next}));
  const methodOptions=[['','Both'],['P2P Transfer','P2P Transfer'],['EPOS','EPOS']];
  // Keep any additional real method usable without mislabeling it as EPOS/P2P.
  for(const method of [...new Set(source.map(AWPaymentMethod).filter(Boolean))])if(!methodOptions.some(([id])=>id===method))methodOptions.push([method,method]);
  const states=AWPaymentStateOptions(source,draft.status);
  const selector=(field,label,options)=>AWEl('label',{key:field},label,AWEl('button',{type:'button',className:'aw-filter-select','aria-label':label,onClick:()=>setPicker({field,label,options})},AWEl('span',null,options.find(([id])=>id===(draft[field]||''))?.[1]||'Both'),AWEl('span',{'aria-hidden':true},'⌄')));
  const range=(field,label)=>AWEl('label',{key:field},label,AWEl('button',{type:'button',className:'aw-filter-select aw-payment-range','aria-label':label,onClick:()=>setPicker({field,label,date:true})},AWEl('span',null,(draft[field+'_from']||'From').replace('T',' ')+' — '+(draft[field+'_to']||'To').replace('T',' ')),AWEl('svg',{width:18,height:18,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.8,'aria-hidden':true},AWEl('path',{d:'M7 3v4M17 3v4M3 10h18M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z'}))));
  const idFields=requests?[['request_id','Request ID'],['player_external_id','Player External ID']]:[['request_id','Request ID'],['transaction_id','Transaction ID'],['player_external_id','Player External ID']];
  return AWEl(SWStaffSheet,{title:'Filters',onClose},AWEl('form',{className:'aw-filter-form aw-payment-filters',onSubmit:event=>{event.preventDefault();onApply({...draft});onClose();}},
    idFields.map(([field,label])=>AWEl('label',{key:field},label,AWEl('input',{value:draft[field]||'','aria-label':label,placeholder:'Enter '+label,autoComplete:'off',onChange:event=>update(field,event.target.value)}))),
    selector('method','Payment Method',methodOptions),!requests&&selector('status','Transaction State',states),range('created','Creation Date'),!requests&&range('transaction','Transaction Date'),
    AWEl('footer',null,AWEl('button',{type:'button',onClick:()=>setDraft({})},'Reset'),AWEl('button',{type:'submit',className:'teal'},'Apply'))),
    picker&&(picker.date?AWEl(AWPaymentRangePicker,{title:picker.label,from:draft[picker.field+'_from']||'',to:draft[picker.field+'_to']||'',onApply:next=>setDraft(previous=>({...previous,[picker.field+'_from']:next.from,[picker.field+'_to']:next.to})),onClose:()=>setPicker(null)}):AWEl(_1,{title:'Select '+picker.label,options:picker.options.map(([id,label])=>({id,label})),value:[draft[picker.field]||''],multiple:false,onChange:values=>{update(picker.field,values[0]||'');setPicker(null);},onClose:()=>setPicker(null)})));
}

// Replace existing AWPayments with this function, renaming it to AWPayments.
export function AWPayments({operations,requests,user,action,busy,open,onRefresh,loading=false}) {
  const [tab,setTab]=m.useState(requests?'withdrawal':'deposit'),[query,setQuery]=m.useState(''),[filters,setFilters]=m.useState({}),[showFilter,setFilter]=m.useState(false),[selected,setSelected]=m.useState(null),[detailTab,setDetailTab]=m.useState('Details');
  const source=(tab==='deposit'?operations.deposits:operations.withdrawals)||[];
  const records=source.filter(row=>(!requests||String(row.status).toLowerCase()==='pending')&&AWPaymentMatches(row,filters,requests));
  const labels=requests?['Request ID','Payment Method','Player External ID','Player Username','Currency','Amount','Agent Username','Creation Date','P2P Method Name']:['Transaction ID','Request ID','Payment Method','Payment Location','Transaction Date','Player External ID','Player Username','Currency','Amount','Transaction State','Agent Username','Operated By','Creation Date','Processing Time','Notes'];
  const columns=labels.map(label=>AWColumn(label,label,row=>SRPaymentFields(row,requests).find(([name])=>name===label)?.[1],{required:label===(requests?'Request ID':'Transaction ID'),copy:/ID$/.test(label)}));
  // Reference cards: video 1 at 40s (Requests), video 2 at 27s (History).
  // These IDs order the mobile cards while retaining the complete desktop list.
  const mobileColumns=requests?['Request ID','Creation Date','Payment Method','Player Username','Currency','Amount','P2P Method Name']:['Payment Method','Transaction Date','Transaction State','Player External ID','Amount','Currency'];
  return AWEl(m.Fragment,null,AWEl(SRTabs,{label:'Payment type',items:requests?[['withdrawal','Withdrawal']]:[['deposit','Deposit'],['withdrawal','Withdrawal']],value:tab,onChange:value=>{setTab(value);setQuery('');}}),
    requests&&AWEl('div',{className:'aw-page-actions'},AWEl('button',{type:'button',className:'teal',onClick:()=>open('player-withdraw')},'Find withdrawal')),
    AWEl(AWTable,{name:requests?'Payment Requests':'History',searchPlaceholder:'Agent Username or ID',columns,mobileColumns,rows:records,query,setQuery,onRefresh,loading,onOpen:row=>{setSelected(row);setDetailTab('Details');},tools:AWEl('button',{type:'button',className:'aw-icon-button','aria-label':'Filters',onClick:()=>setFilter(true)},AWEl(AWIcon,{name:'filter',size:19}))}),
    showFilter&&AWEl(AWPaymentFilters,{value:filters,source,requests,onApply:setFilters,onClose:()=>setFilter(false)}),
    selected&&AWEl(SWStaffSheet,{title:'Full View',busy,onClose:()=>setSelected(null)},!requests&&AWEl(SRTabs,{label:'Payment details',items:[['Details','Details'],['EPOS Info','EPOS Info']],value:detailTab,onChange:setDetailTab}),
      AWEl(SRFields,{rows:detailTab==='EPOS Info'?[['City',selected.city||selected.epos_city],['Address',selected.address||selected.epos_address]]:SRPaymentFields(selected,requests)}),
      requests&&AWEl('div',{className:'aw-page-actions'},AWEl('button',{type:'button',disabled:busy,onClick:()=>open('player-info',{id:selected.user_id})},'See Player Info'),AWEl('button',{type:'button',disabled:busy,onClick:async()=>{const result=await action(()=>ie('withdrawal-cancel',{id:selected.id}),'Request cancelled; held credit returned to the player.');if(result)setSelected(null);}},'Cancel request'))));
}

export const paymentFilterCss=`
.aw-payment-filters{gap:16px}.aw-payment-range>span{white-space:normal;text-align:left}
.aw-payment-calendar{display:grid;gap:14px;padding:0 0 12px}.aw-calendar-inputs{display:grid;grid-template-columns:1fr 1fr;gap:10px}.aw-calendar-inputs label{display:grid;gap:6px;min-width:0}.aw-calendar-inputs input{min-width:0;width:100%;box-sizing:border-box}
.aw-calendar-body{display:grid;grid-template-columns:minmax(0,1fr) 90px;gap:14px}.aw-calendar-month>header{display:flex;align-items:center;gap:2px;margin-bottom:10px}.aw-calendar-month>header strong{flex:1;text-align:center;font-size:14px;font-weight:500}.aw-calendar-month>header button{min-width:26px;min-height:36px;padding:0;background:transparent;border:0;color:inherit}
.aw-calendar-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:2px}.aw-calendar-grid>*{text-align:center;min-height:34px;display:grid;place-items:center}.aw-calendar-grid button{border:0;border-radius:4px;background:transparent;padding:0;font-size:14px;color:inherit}.aw-calendar-grid .selected{background:#0097c3;color:#fff}.aw-calendar-grid .in-range{background:#e2f4f8}.aw-calendar-weekday{font-size:12px;color:#8d899e}
.aw-calendar-times{display:grid;align-content:start;gap:12px}.aw-calendar-times fieldset{margin:0;padding:6px;border:1px solid #e9e7ee;border-radius:5px;display:grid;gap:6px;min-width:0}.aw-calendar-times legend{font-size:12px}.aw-calendar-times label{font-size:11px;display:grid;gap:2px}.aw-calendar-times input{box-sizing:border-box;width:100%;min-width:0;height:34px;font-size:14px;padding:3px 6px}
.aw-calendar-presets{display:flex;flex-wrap:wrap;gap:6px}.aw-calendar-presets button{border:1px solid #e9e7ee;background:#fff;color:inherit;border-radius:4px;padding:5px 8px;min-height:32px;font-size:12px}.aw-payment-calendar footer{display:flex;justify-content:flex-end}.aw-payment-calendar footer .teal{min-width:86px}
@media(max-width:700px){.aw-calendar-inputs{grid-template-columns:1fr}.aw-calendar-body{gap:8px;grid-template-columns:minmax(0,1fr) 82px}.aw-calendar-grid>*{min-height:32px}.aw-calendar-month>header strong{font-size:13px}.aw-calendar-month>header button{min-width:24px}.aw-payment-calendar .aw-calendar-presets button{min-height:36px}}
`;
