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

export function AWPaymentTimeList({id,label,value,count,onChange}) {
  const list=m.useRef(null);
  m.useEffect(()=>{
    const option=list.current?.querySelector('[data-time-value="'+value+'"]');
    if(option)list.current.scrollTop=option.offsetTop-(list.current.clientHeight-option.offsetHeight)/2;
  },[value]);
  return AWEl('div',{ref:list,id,className:'aw-calendar-time-list',role:'listbox',tabIndex:0,'aria-label':label,'aria-activedescendant':id+'-'+value,onKeyDown:event=>{
    const next=event.key==='ArrowDown'?value+1:event.key==='ArrowUp'?value-1:event.key==='Home'?0:event.key==='End'?count-1:null;
    if(next===null)return;event.preventDefault();onChange(Math.max(0,Math.min(count-1,next)));
  }},Array.from({length:count},(_,number)=>AWEl('button',{key:number,id:id+'-'+number,type:'button',role:'option',tabIndex:-1,'data-time-value':number,'aria-selected':number===value,onClick:()=>onChange(number)},String(number).padStart(2,'0'))));
}

export function AWPaymentRangePicker({title,from='',to='',anchorRef,onApply,onClose}) {
  const today=AWPaymentPresetRange('Today').from.slice(0,10);
  const [range,setRange]=m.useState({from,to}),[month,setMonth]=m.useState((from||to||today).slice(0,7)),[choosing,setChoosing]=m.useState('from'),[timeField,setTimeField]=m.useState('from'),[error,setError]=m.useState(''),[position,setPosition]=m.useState(null),popover=m.useRef(null);
  const [year,monthNumber]=month.split('-').map(Number),monthIndex=monthNumber-1;
  const months=['January','February','March','April','May','June','July','August','September','October','November','December'];
  const calendarDays=AWPaymentCalendarDays(year,monthIndex),leading=calendarDays.indexOf(1),previousMonthDays=new Date(Date.UTC(year,monthIndex,0)).getUTCDate();
  const selectedTime=range[timeField]||today+'T'+(timeField==='from'?'00:00':'23:59'),hour=Number(selectedTime.slice(11,13)),minute=Number(selectedTime.slice(14,16));
  const pickerId='aw-calendar-'+title.toLowerCase().replace(/[^a-z0-9]+/g,'-');
  m.useEffect(()=>{
    const panel=popover.current,anchor=anchorRef?.current;
    if(!panel)return;
    function place(event) {
      if(event?.type==='scroll'&&panel.contains(event.target))return;
      const viewport=window.visualViewport,viewportTop=viewport?.offsetTop||0,viewportHeight=viewport?.height||innerHeight,viewportWidth=document.documentElement.clientWidth||innerWidth;
      const rect=anchor?.getBoundingClientRect()||{left:16,top:viewportTop+16,bottom:viewportTop+16,width:viewportWidth-32};
      const width=Math.min(500,viewportWidth-32,Math.max(280,rect.width)),height=Math.min(panel.getBoundingClientRect().height,viewportHeight-24);
      const left=Math.max(16,Math.min(rect.left,viewportWidth-width-16)),above=rect.top-height-8;
      const top=above>=viewportTop+12?above:Math.max(viewportTop+12,Math.min(rect.bottom+8,viewportTop+viewportHeight-height-12));
      setPosition({left,top,width,maxHeight:viewportHeight-24});
    }
    function outside(event) {if(!panel.contains(event.target)&&!anchor?.contains(event.target))onClose();}
    place();panel.focus({preventScroll:true});
    window.addEventListener('resize',place);window.addEventListener('scroll',place,true);window.visualViewport?.addEventListener('resize',place);window.visualViewport?.addEventListener('scroll',place);
    document.addEventListener('pointerdown',outside,true);
    return ()=>{window.removeEventListener('resize',place);window.removeEventListener('scroll',place,true);window.visualViewport?.removeEventListener('resize',place);window.visualViewport?.removeEventListener('scroll',place);document.removeEventListener('pointerdown',outside,true);};
  },[anchorRef]);
  function close() {anchorRef?.current?.focus({preventScroll:true});onClose();}
  function move(amount) {const next=new Date(Date.UTC(year,monthIndex+amount,1));setMonth(next.toISOString().slice(0,7));}
  function update(field,value) {setRange(previous=>({...previous,[field]:value}));setError('');if(value)setMonth(value.slice(0,7));}
  function choose(day) {
    const date=month+'-'+String(day).padStart(2,'0');setError('');
    if(choosing==='from' || !range.from || date<range.from.slice(0,10)) {
      setRange({from:date+'T'+(range.from.slice(11,16)||'00:00'),to:''});setChoosing('to');setTimeField('from');
    } else {setRange(previous=>({...previous,to:date+'T'+(previous.to.slice(11,16)||'23:59')}));setChoosing('from');setTimeField('to');}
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
    onApply({...range});close();
  }
  return AWEl('div',{ref:popover,id:pickerId,role:'dialog','aria-label':title+' date and time range',tabIndex:-1,className:'aw-payment-calendar-popover',style:position?{...position,visibility:'visible'}:{visibility:'hidden'},onKeyDown:event=>{
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();}
  }},AWEl('div',{className:'aw-payment-calendar'},
    AWEl('div',{className:'aw-calendar-body'},AWEl('section',{className:'aw-calendar-month'},
      AWEl('header',null,AWEl('button',{type:'button','aria-label':'Previous year',onClick:()=>move(-12)},'«'),AWEl('button',{type:'button','aria-label':'Previous month',onClick:()=>move(-1)},'‹'),AWEl('strong',null,months[monthIndex].slice(0,3)+' '+year),AWEl('button',{type:'button','aria-label':'Next month',onClick:()=>move(1)},'›'),AWEl('button',{type:'button','aria-label':'Next year',onClick:()=>move(12)},'»')),
      AWEl('div',{className:'aw-calendar-grid'},['Mo','Tu','We','Th','Fr','Sa','Su'].map(day=>AWEl('span',{key:day,className:'aw-calendar-weekday'},day)),[...calendarDays,...Array(42-calendarDays.length).fill(undefined)].map((day,index)=>{
        if(!day)return AWEl('span',{key:'adjacent'+index,className:'aw-calendar-adjacent','aria-hidden':true},day===null?previousMonthDays-leading+index+1:index-calendarDays.length+1);
        const value=month+'-'+String(day).padStart(2,'0'),first=range.from.slice(0,10),last=range.to.slice(0,10),selected=value===first||value===last,inside=first&&last&&value>first&&value<last;
        return AWEl('button',{key:value,type:'button',className:(selected?'selected ':'')+(inside?'in-range ':''),'aria-label':value,'aria-pressed':selected,onClick:()=>choose(day)},day);
      }))),
      AWEl('section',{className:'aw-calendar-times','aria-label':'Range time'},
        AWEl('strong',{className:'aw-calendar-current-time'},String(hour).padStart(2,'0')+':'+String(minute).padStart(2,'0')),
        AWEl('div',{className:'aw-calendar-time-targets'},['from','to'].map(field=>AWEl('button',{key:field,type:'button','aria-pressed':timeField===field,title:(field==='from'?'From':'To')+' '+(range[field]||'').replace('T',' '),onClick:()=>{setTimeField(field);setChoosing(field);}},field==='from'?'From':'To'))),
        AWEl('div',{className:'aw-calendar-time-columns'},AWEl(AWPaymentTimeList,{id:pickerId+'-'+timeField+'-hour',label:(timeField==='from'?'From':'To')+' hour',value:hour,count:24,onChange:value=>time(timeField,'hour',value)}),AWEl(AWPaymentTimeList,{id:pickerId+'-'+timeField+'-minute',label:(timeField==='from'?'From':'To')+' minute',value:minute,count:60,onChange:value=>time(timeField,'minute',value)})))),
    AWEl('div',{className:'aw-calendar-presets'},['Today','Yesterday','This Month','Last Month','Last 90 Days'].map(preset=>AWEl('button',{type:'button',key:preset,onClick:()=>{const next=AWPaymentPresetRange(preset);setRange(next);setMonth(next.from.slice(0,7));setChoosing('from');setTimeField('from');setError('');}},preset))),
    error&&AWEl('p',{role:'alert',className:'aw-error'},error),AWEl('footer',null,AWEl('span',{className:'aw-sr-only'},(range.from?range.from.replace('T',' '):'From')+' — '+(range.to?range.to.replace('T',' '):'To')),AWEl('button',{type:'button',className:'teal',onClick:apply},'OK'))));
}

export function AWPaymentFilters({value={},source=[],requests=false,onApply,onClose}) {
  const [draft,setDraft]=m.useState({...value}),[picker,setPicker]=m.useState(null),calendarAnchor=m.useRef(null);
  const update=(field,next)=>setDraft(previous=>({...previous,[field]:next}));
  const methodOptions=[['','Both'],['P2P Transfer','P2P Transfer'],['EPOS','EPOS']];
  // Keep any additional real method usable without mislabeling it as EPOS/P2P.
  for(const method of [...new Set(source.map(AWPaymentMethod).filter(Boolean))])if(!methodOptions.some(([id])=>id===method))methodOptions.push([method,method]);
  const states=AWPaymentStateOptions(source,draft.status);
  const selector=(field,label,options)=>AWEl('label',{key:field},label,AWEl('button',{type:'button',className:'aw-filter-select','aria-label':label,onClick:()=>setPicker({field,label,options})},AWEl('span',null,options.find(([id])=>id===(draft[field]||''))?.[1]||'Both'),AWEl('span',{'aria-hidden':true},'⌄')));
  const range=(field,label)=>AWEl('label',{key:field},label,AWEl('button',{type:'button',className:'aw-filter-select aw-payment-range','aria-label':label,'aria-haspopup':'dialog','aria-expanded':picker?.date&&picker.field===field||false,onClick:event=>{calendarAnchor.current=event.currentTarget;setPicker({field,label,date:true});}},AWEl('span',null,(draft[field+'_from']?draft[field+'_from'].replace('T',' '):'From')+' — '+(draft[field+'_to']?draft[field+'_to'].replace('T',' '):'To')),AWEl('svg',{width:18,height:18,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.8,'aria-hidden':true},AWEl('path',{d:'M7 3v4M17 3v4M3 10h18M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z'}))));
  const idFields=requests?[['request_id','Request ID'],['player_external_id','Player External ID']]:[['request_id','Request ID'],['transaction_id','Transaction ID'],['player_external_id','Player External ID']];
  return AWEl(SWStaffSheet,{title:'Filters',onClose},AWEl('form',{className:'aw-filter-form aw-payment-filters',onSubmit:event=>{event.preventDefault();onApply({...draft});onClose();}},
    idFields.map(([field,label])=>AWEl('label',{key:field},label,AWEl('input',{value:draft[field]||'','aria-label':label,placeholder:'Enter '+label,autoComplete:'off',onChange:event=>update(field,event.target.value)}))),
    selector('method','Payment Method',methodOptions),!requests&&selector('status','Transaction State',states),range('created','Creation Date'),!requests&&range('transaction','Transaction Date'),
    AWEl('footer',null,AWEl('button',{type:'button',onClick:()=>setDraft({})},'Reset'),AWEl('button',{type:'submit',className:'teal'},'Apply'))),
    picker&&(picker.date?AWEl(AWPaymentRangePicker,{key:picker.field,title:picker.label,anchorRef:calendarAnchor,from:draft[picker.field+'_from']||'',to:draft[picker.field+'_to']||'',onApply:next=>setDraft(previous=>({...previous,[picker.field+'_from']:next.from,[picker.field+'_to']:next.to})),onClose:()=>setPicker(null)}):AWEl(_1,{title:'Select '+picker.label,options:picker.options.map(([id,label])=>({id,label})),value:[draft[picker.field]||''],multiple:false,onChange:values=>{update(picker.field,values[0]||'');setPicker(null);},onClose:()=>setPicker(null)})));
}

export function AWPaymentActiveFilters(filters={}) {
  return {...Object.fromEntries(['request_id','transaction_id','player_external_id','method','status'].map(key=>[key,filters[key]||''])),created:filters.created_from||filters.created_to||filters.from||filters.to||'',transaction:filters.transaction_from||filters.transaction_to||''};
}

// Replace existing AWPayments with this function, renaming it to AWPayments.
export function AWPayments({operations,requests,user,action,busy,open,onRefresh,loading=false,error}) {
  const [tab,setTab]=m.useState(requests?'withdrawal':'deposit'),[query,setQuery]=m.useState(''),[filters,setFilters]=m.useState({}),[showFilter,setFilter]=m.useState(false),[selected,setSelected]=m.useState(null),[detailTab,setDetailTab]=m.useState('Details'),[rejecting,setRejecting]=m.useState(false),[rejectReason,setRejectReason]=m.useState('');
  const paged=AWUseReportPage(user.role==='owner'?'owner/payment-records?'+new URLSearchParams({type:tab,pending:requests?'true':'',q:query,filters:JSON.stringify(filters)}):null);
  const perform=async(fn,message)=>{const result=await action(fn,message);if(result&&user.role==='owner')paged.reload();return result;};
  const source=user.role==='owner'?paged.data?.rows||[]:(tab==='deposit'?operations.deposits:operations.withdrawals)||[];
  const records=user.role==='owner'?source:source.filter(row=>(!requests||String(row.status).toLowerCase()==='pending')&&AWPaymentMatches(row,filters,requests));
  const labels=requests?['Request ID','Payment Method','Player External ID','Player Username','Currency','Amount','Agent Username','Creation Date','P2P Method Name']:['Transaction ID','Request ID','Payment Method','Payment Location','Transaction Date','Player External ID','Player Username','Currency','Amount','Transaction State','Agent Username','Operated By','Creation Date','Processing Time','Notes'];
  const columns=labels.map(label=>AWColumn(label,label,row=>SRPaymentFields(row,requests).find(([name])=>name===label)?.[1],{required:label===(requests?'Request ID':'Transaction ID'),copy:/ID$/.test(label)}));
  // Reference cards: video 1 at 40s (Requests), video 2 at 27s (History).
  // These IDs order the mobile cards while retaining the complete desktop list.
  const mobileColumns=requests?['Request ID','Creation Date','Payment Method','Player Username','Currency','Amount','P2P Method Name']:['Payment Method','Transaction Date','Transaction State','Player External ID','Amount','Currency'];
  return AWEl(m.Fragment,null,AWEl(SRTabs,{label:'Payment type',items:requests?[['withdrawal','Withdrawal']]:[['deposit','Deposit'],['withdrawal','Withdrawal']],value:tab,onChange:value=>{setTab(value);setQuery('');}}),
    AWEl(AWTable,{name:requests?'Payment Requests':'History',searchPlaceholder:'Agent Username or ID',columns,mobileColumns,rows:records,query,setQuery,pagination:user.role==='owner'?paged.pagination:undefined,onRefresh:user.role==='owner'?paged.reload:onRefresh,loading:user.role==='owner'?paged.loading:loading,error:user.role==='owner'?paged.error:error,onOpen:row=>{setSelected(row);setDetailTab('Details');},tools:AWEl(AWFilterButton,{filters:AWPaymentActiveFilters(filters),onClick:()=>setFilter(true),expanded:showFilter})}),
    showFilter&&AWEl(AWPaymentFilters,{value:filters,source,requests,onApply:setFilters,onClose:()=>setFilter(false)}),
    selected&&AWEl(SWStaffSheet,{title:'Full View',busy,onClose:()=>setSelected(null)},!requests&&AWEl(SRTabs,{label:'Payment details',items:[['Details','Details'],['EPOS Info','EPOS Info']],value:detailTab,onChange:setDetailTab}),
      AWEl(SRFields,{rows:detailTab==='EPOS Info'?[['City',selected.city||selected.epos_city],['Address',selected.address||selected.epos_address]]:SRPaymentFields(selected,requests)}),
      requests&&AWEl('div',{className:'aw-page-actions'},selected.method==='agent'&&AWPlayerPaymentAllowed(user,'withdraw')&&AWEl('button',{type:'button',disabled:busy,onClick:()=>{setSelected(null);open('player-withdraw');}},'Process cash withdrawal'),AWEl('button',{type:'button',disabled:busy,onClick:()=>open('player-info',{id:selected.user_id})},'See Player Info'),user.role==='owner'&&AWEl('button',{type:'button',disabled:busy,onClick:()=>{setRejectReason('');setRejecting(true);}},'Reject withdrawal'),AWEl('button',{type:'button',disabled:busy,onClick:async()=>{const result=await perform(()=>ie('withdrawal-cancel',{id:selected.id}),'Request cancelled; held credit returned to the player.');if(result)setSelected(null);}},'Cancel request')),
      requests&&user.role==='owner'&&rejecting&&AWEl('form',{className:'aw-owner-editor',onSubmit:async e=>{e.preventDefault();if(busy||rejectReason.trim().length<5)return;const r=await perform(()=>ie('withdrawal-cancel',{id:selected.id,action:'reject',reason:rejectReason.trim()}),'Withdrawal rejected; held ETB returned to the same Player.');if(r){setRejecting(false);setSelected(null);}}},AWEl('label',null,'Rejection reason',AWEl('textarea',{value:rejectReason,onChange:e=>setRejectReason(e.target.value),minLength:5,maxLength:300,required:true})),AWEl('label',null,AWEl('input',{type:'checkbox',required:true}),'Reject this request and return its held ETB to the Player.'),AWEl('button',{type:'submit',disabled:busy},'Confirm rejection'))));
}

export const paymentFilterCss=`
.aw-payment-filters{gap:16px}.aw-payment-range>span{white-space:normal;text-align:left}
.aw-app .sw-staff-sheet:has(.aw-payment-filters){animation-fill-mode:backwards!important}
.aw-payment-calendar-popover{position:fixed;z-index:90;left:16px;top:16px;width:min(500px,calc(100vw - 32px));max-height:calc(100dvh - 24px);overflow:auto;overscroll-behavior:contain;border:1px solid #eeedf3;border-radius:4px;background:#fff;color:#171727;box-shadow:0 5px 24px #17172730;outline:0}
.aw-payment-calendar{display:block;padding:0;background:#fff}.aw-calendar-body{display:grid;grid-template-columns:minmax(0,1fr) 92px;gap:0}.aw-calendar-month{min-width:0;padding:4px 6px 8px}.aw-calendar-month>header{display:flex;align-items:center;gap:0;min-height:36px;margin:0 0 2px}.aw-calendar-month>header strong{flex:1;min-width:0;text-align:center;font-size:14px;font-weight:500;white-space:nowrap}.aw-calendar-month>header button{min-width:24px;min-height:32px;padding:0;background:transparent;border:0;color:#a0a3bd;font-size:20px}
.aw-calendar-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:0}.aw-calendar-grid>*{min-width:0;text-align:center;min-height:28px;height:28px;display:grid;place-items:center}.aw-calendar-grid button{border:0;border-radius:0;background:transparent;padding:0;font-size:14px;color:inherit}.aw-calendar-grid .selected{background:#0097c3;color:#fff;border-radius:4px}.aw-calendar-grid .in-range{background:#e2f4f8}.aw-calendar-weekday{font-size:13px;color:#171727}.aw-calendar-adjacent{font-size:14px;color:#aaa5b7}
.aw-calendar-times{display:flex;flex-direction:column;min-width:0;padding:4px 0 8px;border-left:1px solid #f0eff5}.aw-calendar-current-time{display:grid;place-items:center;min-height:36px;font-size:14px;font-weight:500}.aw-calendar-time-targets{display:flex;min-height:24px}.aw-calendar-time-targets>button{flex:1;min-width:0;padding:2px;border:0;background:#fff;color:#a0a3bd;font-size:11px}.aw-calendar-time-targets>button[aria-pressed=true]{color:#0097c3;background:#f0f9fc}.aw-calendar-time-columns{display:grid;grid-template-columns:1fr 1fr;min-height:0}.aw-calendar-time-list{position:relative;height:172px;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#b6b3bf transparent;padding:72px 0;scroll-snap-type:y proximity}.aw-calendar-time-list>button{display:block;width:100%;min-height:28px;height:28px;padding:0;border:0;background:#fff;color:#a0a3bd;font-size:13px;scroll-snap-align:center}.aw-calendar-time-list>button[aria-selected=true]{background:#e9f6fa;color:#171727;font-weight:500}
.aw-calendar-presets{display:flex;flex-wrap:nowrap;gap:0;overflow-x:auto;padding:0 6px;border-top:1px solid #f0eff5;scrollbar-width:none}.aw-calendar-presets button{flex:1 0 auto;white-space:nowrap;border:0;background:#fff;color:#171727;border-radius:0;padding:6px 4px;min-height:30px;font-size:12px}.aw-calendar-presets button:hover{color:#0097c3}.aw-payment-calendar footer{display:flex;justify-content:flex-end;min-height:44px;padding:8px;border-top:1px solid #f0eff5}.aw-app .aw-payment-calendar footer .teal{min-width:70px;min-height:32px;padding:5px 18px;font-size:14px!important}.aw-payment-calendar .aw-error{margin:4px 8px;font-size:12px}
@media(max-width:390px){.aw-calendar-body{grid-template-columns:minmax(0,1fr) 78px}.aw-calendar-month>header button{min-width:21px}.aw-calendar-month>header strong{font-size:13px}.aw-calendar-presets button{font-size:11px;padding-left:3px;padding-right:3px}}
`;
