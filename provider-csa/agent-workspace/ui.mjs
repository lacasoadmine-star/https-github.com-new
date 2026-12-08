// An additive Agent workspace. Data and mutations use the existing authenticated API.
export const WORKSPACE_REVISION = 'agent-workspace-20261208-r12';

export function AWEl(type, props, ...children) {
  return m.createElement(type, props, ...children.flat());
}

export function AWText(value) {
  if (value === undefined || value === null || value === '') return '—';
  return typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value);
}

export function AWCompare(left, right) {
  if (left === undefined || left === null || left === '') return right == null || right === '' ? 0 : 1;
  if (right === undefined || right === null || right === '') return -1;
  if (/^-?\d+$/.test(String(left)) && /^-?\d+$/.test(String(right))) {
    const a = BigInt(left), b = BigInt(right);
    return a < b ? -1 : a > b ? 1 : 0;
  }
  return String(left).localeCompare(String(right), undefined, {numeric:true,sensitivity:'base'});
}

export function AWRows(rows, columns, query, sort) {
  const term = query.trim().toLowerCase();
  const filtered = rows.filter(row => !term || columns.some(column => AWText(column.value(row)).toLowerCase().includes(term)));
  const column = columns.find(item => item.id === sort?.id);
  if (!column) return filtered;
  return filtered.map((row,index)=>({row,index})).sort((a,b)=>
    AWCompare(column.sortValue ? column.sortValue(a.row) : column.value(a.row), column.sortValue ? column.sortValue(b.row) : column.value(b.row)) * (sort.direction === 'desc' ? -1 : 1) || a.index-b.index
  ).map(item=>item.row);
}

export function AWCSV(columns, rows) {
  const cell = value => {
    let text = AWText(value);
    // Protect spreadsheet users from executable formulas in account names/notes.
    if (/^[\s]*[=+@-]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"','""') + '"';
  };
  return '\ufeff' + [columns.map(column=>cell(column.label)).join(','), ...rows.map(row=>columns.map(column=>cell(column.value(row))).join(','))].join('\r\n');
}

export function AWPreferences() {
  try {return JSON.parse(localStorage.getItem('superwin:agent:format')||'{}');} catch {return {};}
}
export function AWMoney(value) {
  const text=SRMoney(value),preferences=AWPreferences();
  return preferences.numberFormat==='comma'?text.replaceAll(' ',','):text;
}
export function AWDisplayDate(value) {
  if(!value||!Number.isFinite(Date.parse(value)))return '—';
  const preferences=AWPreferences(),date=new Date(value),zone=preferences.timeZone||'Africa/Addis_Ababa';
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:preferences.timeFormat==='12'}).formatToParts(date);
  const part=key=>parts.find(value=>value.type===key)?.value||'';
  const day=preferences.dateFormat==='day'?part('day')+'/'+part('month')+'/'+part('year'):part('year')+'-'+part('month')+'-'+part('day');
  return day+' '+part('hour')+':'+part('minute')+(preferences.timeFormat==='12'?' '+part('dayPeriod').toUpperCase():'');
}

export function AWColumn(id,label,value,extra={}) { return {id,label,value,...extra}; }
export function AWSum(rows,field) {
  return rows.reduce((sum,row)=>sum+(/^-?\d+$/.test(String(row[field]))?BigInt(row[field]):0n),0n);
}

export function AWUseLoad(path) {
  const [state,setState]=m.useState({path,data:null,error:'',loading:Boolean(path)}),[revision,setRevision]=m.useState(0);
  m.useEffect(()=>{
    let live=true;
    setState(previous=>({path,data:previous.path===path?previous.data:null,error:'',loading:Boolean(path)}));
    if(path)ie(path).then(data=>{if(live)setState({path,data,error:'',loading:false});}).catch(value=>{
      if(live)setState(previous=>({path,data:[401,403].includes(value.status)?null:previous.data,error:value.message||'The records could not load.',loading:false}));
    });
    return ()=>{live=false;};
  },[path,revision]);
  return {...(state.path===path?state:{data:null,error:'',loading:Boolean(path)}),reload:()=>setRevision(value=>value+1)};
}

export function AWLoading({label='Loading records'}) {
  return AWEl('div',{className:'aw-loading',role:'status','aria-label':label},AWEl('span',{'aria-hidden':true}));
}

export function AWEmpty({message='No Data Found'}) {
  return AWEl('div',{className:'aw-empty'},AWEl(SWStaffIcon,{name:'file',size:48}),AWEl('strong',null,'No Data'),AWEl('small',null,message));
}

export function AWTable({name,columns,mobileColumns,compact=false,searchPlaceholder='Username or Id',rows=[],query='',setQuery,onSearch,tools,beforeRows,totals,expand,onOpen,onView,onRefresh,loading=false,error='',emptyMessage}) {
  const [sort,setSort]=m.useState(null),[size,setSize]=m.useState(10),[page,setPage]=m.useState(1),[expanded,setExpanded]=m.useState(null),[showTotals,setTotals]=m.useState(false),[copyNotice,setCopyNotice]=m.useState(''),[mobileSearch,setMobileSearch]=m.useState(false),searchInput=m.useRef(null);
  const [hidden,setHidden]=m.useState(()=>{
    try {const value=JSON.parse(localStorage.getItem('superwin:agent:columns:'+name)||'[]');return new Set(Array.isArray(value)?value:[]);} catch {return new Set();}
  });
  const shown=AWRows(rows,columns,query,sort),visible=columns.filter(column=>compact||column.required||!hidden.has(column.id)),rendered=columns.filter(column=>compact||column.required||!hidden.has(column.id)||mobileColumns?.includes(column.id));
  const pages=Math.max(1,Math.ceil(shown.length/size)),current=Math.min(page,pages),start=(current-1)*size;
  m.useEffect(()=>setPage(1),[query,size]);
  function toggleColumn(id) {
    setHidden(previous=>{const next=new Set(previous);next.has(id)?next.delete(id):next.add(id);try{localStorage.setItem('superwin:agent:columns:'+name,JSON.stringify([...next]));}catch{}return next;});
  }
  function exportRows() {
    const blob=new Blob([AWCSV(visible,shown)],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),link=document.createElement('a');
    link.href=url;link.download='superwin-'+name.replace(/[^a-z0-9]+/gi,'-').toLowerCase()+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  async function copy(value) {
    try {await navigator.clipboard.writeText(AWText(value));setCopyNotice('Copied');} catch {setCopyNotice('Select the identifier to copy it.');}
  }
  return AWEl('section',{className:'aw-data'+(mobileColumns?' aw-mobile-summary':'')+(compact?' aw-compact':''),'aria-label':name,'aria-busy':loading},
    !compact&&AWEl('div',{className:'aw-toolbar'},AWEl('h1',{className:'aw-mobile-title'},name),
      setQuery&&AWEl('label',{className:'aw-search'+(mobileSearch?' aw-search-open':'')},AWEl(SWStaffIcon,{name:'search',size:19}),AWEl('input',{ref:searchInput,type:'search',value:query,placeholder:searchPlaceholder,'aria-label':'Search '+name,onChange:event=>setQuery(event.target.value),onKeyDown:event=>{if(onSearch&&event.key==='Enter'){event.preventDefault();onSearch();}}})),
      AWEl('div',{className:'aw-tools'},tools,setQuery&&AWEl('button',{type:'button',className:'aw-icon-button aw-mobile-search','aria-label':'Toggle search '+name,'aria-expanded':mobileSearch,onClick:()=>{setMobileSearch(value=>!value);if(!mobileSearch)requestAnimationFrame(()=>searchInput.current?.focus({preventScroll:true}));}},AWEl(SWStaffIcon,{name:'search',size:19})),
        AWEl('details',{className:'aw-columns'},AWEl('summary',null,'Columns ',AWEl('span',{'aria-hidden':true},'⌄')),
          AWEl('div',{className:'aw-column-menu'},AWEl('button',{type:'button',onClick:()=>setHidden(new Set()),children:'Select All'}),
            columns.filter(column=>!column.required).map(column=>AWEl('label',{key:column.id},AWEl('input',{type:'checkbox',checked:!hidden.has(column.id),onChange:()=>toggleColumn(column.id)}),column.label)))),
        AWEl('button',{type:'button',className:'aw-text-button',onClick:exportRows,disabled:!shown.length,'aria-label':'Export '+name},'Export ↓'),
        onRefresh&&AWEl('button',{type:'button',className:'aw-icon-button',onClick:onRefresh,disabled:loading,'aria-label':'Refresh '+name},'↻'))),
    beforeRows&&AWEl('div',{className:'aw-before-rows'},beforeRows),
    error&&AWEl('p',{role:'alert',className:'aw-error'},error),
    AWEl('div',{className:'aw-panel'},
      totals&&AWEl('section',{className:'aw-totals'},AWEl('button',{type:'button','aria-expanded':showTotals,onClick:()=>setTotals(!showTotals)},AWEl('span',{'aria-hidden':true},showTotals?'⌃':'⌄'),' Totals'),showTotals&&AWEl(SRFields,{grid:true,rows:totals(shown)})),
      loading&&!shown.length?AWEl(AWLoading,{}):shown.length?AWEl('div',{className:'aw-table-scroll',tabIndex:0,'aria-label':name+' table'},
        AWEl('table',{className:'aw-table'},AWEl('thead',null,AWEl('tr',null,
          expand&&AWEl('th',{scope:'col',className:'aw-expand-cell'},AWEl('span',{className:'aw-sr-only'},'Expand')),
          visible.map(column=>AWEl('th',{key:column.id,scope:'col',className:!compact&&hidden.has(column.id)&&!column.required?'aw-mobile-only':'','aria-sort':sort?.id===column.id?(sort.direction==='asc'?'ascending':'descending'):'none'},compact?column.label:AWEl('button',{type:'button',onClick:()=>{setSort(previous=>({id:column.id,direction:previous?.id===column.id&&previous.direction==='asc'?'desc':'asc'}));setPage(1);}},column.label,AWEl('span',{'aria-hidden':true},' ↕')))),
          (onOpen||onView)&&AWEl('th',{scope:'col',className:'aw-open-cell'},AWEl('span',{className:'aw-sr-only'},'Open')))),
        AWEl('tbody',null,(compact?shown:shown.slice(start,start+size)).map((row,index)=>{
          const key=String(row.id??row.public_id??row.game??row.day??index),open=expanded===key;
          return AWEl(m.Fragment,{key},AWEl('tr',null,
            expand&&AWEl('td',{className:'aw-expand-cell'},AWEl('button',{type:'button','aria-label':'Expand '+AWText(row.username||row.public_id||row.id),'aria-expanded':open,onClick:()=>setExpanded(open?null:key)},open?'⌃':'⌄')),
            rendered.map(column=>AWEl('td',{key:column.id,'data-label':column.label,'data-column':column.id,className:[column.className,mobileColumns&&!mobileColumns.includes(column.id)?'aw-desktop-only':'',!compact&&hidden.has(column.id)&&!column.required?'aw-mobile-only':''].filter(Boolean).join(' '),style:mobileColumns?.includes(column.id)?{'--aw-card-order':mobileColumns.indexOf(column.id)}:undefined},column.render?column.render(row):column.copy?AWEl('span',{className:'aw-id-value',title:AWText(column.value(row)),tabIndex:0},AWText(column.value(row))):AWText(column.value(row)),column.copy&&column.value(row)!=null&&AWEl('button',{type:'button',className:'aw-copy','aria-label':'Copy '+column.label,onClick:()=>void copy(column.value(row))},'⧉'))),
            (onOpen||onView)&&AWEl('td',{className:'aw-open-cell'},onOpen&&AWEl('button',{type:'button','aria-label':'Open '+AWText(row.username||row.game||row.public_id||row.id),onClick:()=>onOpen(row)},AWEl(SWStaffIcon,{name:onView?'edit':'eye',size:22})),onView&&AWEl('button',{type:'button',className:'aw-view-record','aria-label':'View '+AWText(row.username||row.public_id||row.id),onClick:()=>onView(row)},AWEl(SWStaffIcon,{name:'eye',size:22})))),
            open&&AWEl('tr',{className:'aw-expanded'},AWEl('td',{colSpan:visible.length+(expand?1:0)+((onOpen||onView)?1:0)},expand(row))));
        })))):AWEl(AWEmpty,{message:emptyMessage}),
      !compact&&shown.length>10&&AWEl('div',{className:'aw-pagination'},AWEl('span',null,(start+1)+' - '+Math.min(start+size,shown.length)+' of '+shown.length),
        AWEl('button',{type:'button',disabled:current===1,'aria-label':'Previous Page',onClick:()=>setPage(current-1)},'‹'),
        AWEl('label',null,'Page ',AWEl('input',{type:'number',min:1,max:pages,value:current,'aria-label':'Page number',onChange:event=>setPage(Math.max(1,Math.min(pages,Number(event.target.value)||1)))}),' / '+pages),
        AWEl('button',{type:'button',disabled:current===pages,'aria-label':'Next Page',onClick:()=>setPage(current+1)},'›'),
        AWEl('select',{'aria-label':'Page Size',value:size,onChange:event=>setSize(Number(event.target.value))},[10,25,50,100].map(value=>AWEl('option',{key:value,value},value+' / page'))))),
    copyNotice&&AWEl('p',{className:'aw-copy-notice',role:'status'},copyNotice));
}

export function AWFilters({fields,value,onApply,onClose}) {
  const [draft,setDraft]=m.useState({...value}),[error,setError]=m.useState(''),[picker,setPicker]=m.useState(null);
  return AWEl(SWStaffSheet,{title:'Filters',onClose},AWEl('form',{className:'aw-filter-form',onSubmit:event=>{
    event.preventDefault();if(draft.from&&draft.to&&draft.from>draft.to){setError('End date must be on or after the start date.');return;}onApply({...draft});onClose();
  }},fields.map(field=>AWEl('label',{key:field.id},field.label,field.options?
    AWEl('button',{type:'button',className:'aw-filter-select','aria-label':field.label,onClick:()=>setPicker(field)},AWEl('span',null,field.options.find(option=>option[0]===(draft[field.id]||''))?.[1]||'All'),AWEl('span',{'aria-hidden':true},'⌄')):
    AWEl('input',{type:field.type||'text',value:draft[field.id]||'','aria-label':field.label,onChange:event=>setDraft(previous=>({...previous,[field.id]:event.target.value}))}))),error&&AWEl('p',{role:'alert',className:'aw-error'},error),
    AWEl('footer',null,AWEl('button',{type:'button',onClick:()=>{setDraft({...value,...Object.fromEntries(fields.map(field=>[field.id,'']))});setError('');}},'Reset'),AWEl('button',{type:'submit',className:'teal'},'Apply'))),
    picker&&AWEl(_1,{title:'Select '+picker.label,options:picker.options.map(([id,label])=>({id,label})),value:[draft[picker.id]||''],multiple:false,onChange:values=>{setDraft(previous=>({...previous,[picker.id]:values[0]}));setPicker(null);},onClose:()=>setPicker(null)}));
}

export function AWTransactionQuery(filters={}) {
  const params=new URLSearchParams();
  for(const key of ['from','to'])if(filters[key])params.set(key,filters[key].length===16?filters[key]+':00+03:00':filters[key]);
  for(const kind of [...new Set(filters.kinds||[])])if(kind)params.append('kind',kind);
  for(const key of ['participant_1_type','participant_2_type','participant_1_id','participant_2_id'])if(filters[key])params.set(key,filters[key]);
  params.set('include_related',String(filters.include_related!==false));
  return params.toString();
}

export function AWTransactionFilters({value,options,onApply,onClose}) {
  const [draft,setDraft]=m.useState({...value,kinds:[...(value.kinds||[])],include_related:value.include_related!==false}),[picker,setPicker]=m.useState(null);
  const update=(key,next)=>setDraft(previous=>({...previous,[key]:next}));
  const kinds=options?.kinds||[],roles=[{id:'',label:'All'},...(options?.participant_roles||[]).map(id=>({id,label:id[0].toUpperCase()+id.slice(1)}))];
  return AWEl(SWStaffSheet,{title:'Filters',onClose},AWEl('form',{className:'aw-filter-form aw-transaction-filters',onSubmit:event=>{event.preventDefault();onApply(draft);onClose();}},
    AWEl('label',null,'Transaction Type',AWEl('button',{type:'button',className:'aw-filter-select','aria-label':'Transaction Type',disabled:!options,onClick:()=>setPicker('kinds')},AWEl('span',null,draft.kinds.length?draft.kinds.length+' selected':'Select Transaction Type'),AWEl('span',{'aria-hidden':true},'⌄'))),
    draft.kinds.length>0&&AWEl('div',{className:'aw-filter-chips'},draft.kinds.map(kind=>AWEl('button',{type:'button',key:kind,'aria-label':'Remove '+(kinds.find(row=>row.id===kind)?.label||kind),onClick:()=>update('kinds',draft.kinds.filter(row=>row!==kind))},kinds.find(row=>row.id===kind)?.label||kind,' ×'))),
    [1,2].map(index=>{const key='participant_'+index+'_type',id='participant_'+index+'_id';return AWEl('fieldset',{key:index},AWEl('legend',null,'Participant '+index),
      AWEl('label',null,'Participant Type',AWEl('button',{type:'button',className:'aw-filter-select','aria-label':'Participant '+index+' Type',disabled:!options,onClick:()=>setPicker(key)},AWEl('span',null,roles.find(row=>row.id===(draft[key]||''))?.label||'All'),AWEl('span',{'aria-hidden':true},'⌄'))),
      (draft[key]||draft[id])&&AWEl('label',null,'Participant '+index+' ID',AWEl('input',{'aria-label':'Participant '+index+' ID',inputMode:'numeric',pattern:'[0-9]{0,20}',maxLength:20,value:draft[id]||'',onChange:event=>update(id,event.target.value)})));}),
    AWEl('label',{className:'aw-related-check'},AWEl('input',{type:'checkbox',checked:draft.include_related,onChange:event=>update('include_related',event.target.checked)}),'Include related transactions out of this filters'),
    AWEl('footer',null,AWEl('button',{type:'button',onClick:()=>setDraft({from:value.from,to:value.to,kinds:[],include_related:true})},'Reset'),AWEl('button',{type:'submit',className:'teal'},'Apply'))),
    picker&&AWEl(_1,{title:picker==='kinds'?'Select Transaction Type':'Select Participant Type',multiple:picker==='kinds',options:picker==='kinds'?kinds:roles,value:picker==='kinds'?draft.kinds:[draft[picker]||''],onChange:values=>{update(picker,picker==='kinds'?values:values[0]);if(picker!=='kinds')setPicker(null);},onClose:()=>setPicker(null)}));
}

export function AWAccountWallet({account}) {
  const load=AWUseLoad('account-detail?id='+encodeURIComponent(account.id));
  return load.error?AWEl('p',{role:'alert'},load.error):!load.data?AWEl(AWLoading,{label:'Loading wallet'}):AWEl('div',{className:'aw-wallet-row'},
    [['Currency','ETB'],['Balance',AWMoney(load.data.wallet?.balance)],['Credit',load.data.credit_facility?.outstanding==null?'—':AWMoney(-BigInt(load.data.credit_facility.outstanding))],['Credit Line',AWMoney(load.data.credit_facility?.available)]].map(([label,value])=>AWEl('span',{key:label},AWEl('small',null,label),AWEl('strong',null,value))));
}

export function AWAccounts({accounts,user,kind,open,onRefresh,loading}) {
  const [query,setQuery]=m.useState(''),[filters,setFilters]=m.useState({}),[showFilter,setFilter]=m.useState(false),[preview,setPreview]=m.useState(null);
  const [found,setFound]=m.useState(null),[lookupError,setLookupError]=m.useState(''),[finding,setFinding]=m.useState(false),sequence=m.useRef(0);
  const players=kind==='players',all=found&&!accounts.some(row=>row.id===found.id)?[...accounts,found]:accounts,byId=new Map(all.map(row=>[String(row.id),row]));
  m.useEffect(()=>()=>{sequence.current++;},[]);
  const changeQuery=value=>{sequence.current++;setFinding(false);setFound(null);setLookupError('');setQuery(value);};
  async function find(){
    if(!query.trim()||finding)return;
    const request=++sequence.current;setFinding(true);setLookupError('');
    try{const row=await ie('lookup?q='+encodeURIComponent(query.trim()));if(request!==sequence.current)return;if(row.role!=='player')throw Error('No matching Player account.');setFound(row);}
    catch(error){if(request===sequence.current){setFound(null);setLookupError(error.message||'No matching Player account.');}}
    finally{if(request===sequence.current)setFinding(false);}
  }
  const records=all.filter(row=>(players?row.role==='player':['agent','cashier','owner'].includes(row.role))&&
    (!filters.status||row.status===filters.status)&&(!filters.from||SRDate(row.created_at).slice(0,10)>=filters.from)&&(!filters.to||SRDate(row.created_at).slice(0,10)<=filters.to)&&
    ['email','country','phone'].every(key=>!filters[key]||String(row[key]||'').toLowerCase().includes(filters[key].toLowerCase()))&&
    (!filters.parent||String(byId.get(String(row.parent_id))?.username||row.parent_username||row.parent_id||'').toLowerCase().includes(filters.parent.toLowerCase())));
  const columns=[AWColumn('id','ID',row=>row.public_id,{required:true,copy:true}),AWColumn('username','Username',row=>row.username,{required:true,render:row=>AWEl('button',{type:'button',className:'aw-user-link',onClick:()=>open(row)},row.username)}),
    ...(!players?[AWColumn('level','Agent Level',row=>row.level??row.agent_level)]:[]),AWColumn('parent','Belongs To',row=>byId.get(String(row.parent_id))?.username||row.parent_username),AWColumn('country','Country',row=>row.country),
    AWColumn('status','Status',row=>row.status,{render:row=>AWEl('span',{className:'aw-state '+(row.status==='active'?'active':'')},row.status==='active'?'Active':AWText(row.status))}),AWColumn('currency','Currencies',()=> 'ETB'),
    ...(!players?[AWColumn('agents','Sub Agents',row=>row.subagents??accounts.filter(child=>String(child.parent_id)===String(row.id)&&['agent','cashier'].includes(child.role)).length),AWColumn('players','Players',row=>row.players??accounts.filter(child=>String(child.parent_id)===String(row.id)&&child.role==='player').length)]:[]),
    AWColumn('registration','Registration Date',row=>AWDisplayDate(row.created_at),{sortValue:row=>row.created_at}),AWColumn('login','Last Login Date',row=>AWDisplayDate(row.last_login||row.last_login_at)),AWColumn('label','Label',row=>row.label)];
  const searched=Boolean(query.trim()||Object.values(filters).some(Boolean));
  return AWEl(m.Fragment,null,AWEl(AWTable,{key:kind,name:players?'Players':'Agents',columns,mobileColumns:players?undefined:['username','registration','country','currency','status'],rows:players&&!searched?[]:records,query,setQuery:changeQuery,onSearch:players?find:undefined,loading:loading||finding,error:lookupError,onRefresh,onOpen:open,onView:setPreview,expand:row=>AWEl(AWAccountWallet,{account:row}),
    totals:players?undefined:rows=>[['Accounts',rows.length],['Currency','ETB']],emptyMessage:players&&!searched?'Enter player username/ID or use the filter in order to find player':'No Data Found',
    tools:AWEl(m.Fragment,null,players&&AWEl('button',{type:'button',className:'aw-text-button','aria-label':'Find Player',disabled:finding||!query.trim(),onClick:find},'Find'),AWEl('button',{type:'button',className:'aw-icon-button','aria-label':'Filters',onClick:()=>setFilter(true)},AWEl(SWStaffIcon,{name:'filter',size:19})))}),
    preview&&AWEl(AWRecordDetail,{columns,row:preview,onClose:()=>setPreview(null)}),
    showFilter&&AWEl(AWFilters,{value:filters,onApply:setFilters,onClose:()=>setFilter(false),fields:[{id:'from',label:'Registration Date · From',type:'date'},{id:'to',label:'Registration Date · To',type:'date'},{id:'status',label:'Status',options:[['','All'],['active','Active'],['blocked','Blocked']]},{id:'email',label:'Email'},{id:'phone',label:'Phone Number'},{id:'parent',label:'Belongs To'},{id:'country',label:'Country'}]}));
}

export function AWRecordDetail({title='Full View',columns,row,onClose}) {
  return AWEl(SWStaffSheet,{title,onClose},AWEl(SRFields,{rows:columns.map(column=>[column.label,AWText(column.value(row))])}));
}

export function AWTransferToPlayer({user,busy,action,onClose}) {
  const [findBy,setFindBy]=m.useState('Player ID'),[query,setQuery]=m.useState(''),[target,setTarget]=m.useState(null),[error,setError]=m.useState(''),[finding,setFinding]=m.useState(false),[key,setKey]=m.useState(()=>crypto.randomUUID()),[receipt,setReceipt]=m.useState(null),sequence=m.useRef(0);
  m.useEffect(()=>()=>{sequence.current++;},[]);
  function resetQuery(value){sequence.current++;setFinding(false);setQuery(value);setError('');setTarget(null);}
  async function find(){
    if(finding||!query.trim())return;
    const request=++sequence.current;setFinding(true);setError('');
    try{
      // Preserve the original server-authorized payment lookup and transfer
      // payload. The selected field changes input guidance, never permissions.
      const row=await ie('lookup?purpose=payment&q='+encodeURIComponent(query.trim()));
      if(row.role!=='player'||row.status!=='active')throw Error('Select an active Superwin player.');
      if(request===sequence.current){setTarget(row);setKey(crypto.randomUUID());}
    }catch(value){if(request===sequence.current)setError(value.message);}
    finally{if(request===sequence.current)setFinding(false);}
  }
  return AWEl(SWStaffSheet,{title:receipt?'Transfer Successful!':'Transfer To Player',onClose,busy:busy||finding},
    error&&AWEl('p',{role:'alert',className:'sw-staff-error'},error),
    receipt?AWEl(m.Fragment,null,AWEl(SRFields,{rows:[['Player ID',target.public_id],['Player Username',target.username],['Currency','ETB'],['Amount',AWMoney(receipt.amount)],['Transaction ID',receipt.id||receipt.transfer_id],['Transaction State',receipt.status?SRState(receipt.status):'—']]}),AWEl('div',{className:'sw-staff-footer'},AWEl('button',{type:'button',className:'teal',onClick:onClose},'Close'))):
    target?AWEl(Ct,{busy,button:'Transfer',onSubmit:async values=>{const result=await action(()=>ie('transfer',{...values,recipient:String(target.public_id),key}));if(result)setReceipt(result);}},
      AWEl('button',{type:'button',className:'sw-staff-back',onClick:()=>{setTarget(null);setKey(crypto.randomUUID());}},'‹ Back'),
      AWEl(SRFields,{grid:true,rows:[['Username',target.username],['Player ID',target.public_id],['Currency','ETB']]}),
      AWEl(Ne,{label:'Amount (Br) *',name:'amount',type:'number',min:'0.01',step:'0.01',required:true,placeholder:'Enter Amount'}),
      AWEl(Ne,{label:'Notes'},AWEl('textarea',{name:'notes',placeholder:'Enter Notes'})),AWEl('input',{type:'hidden',name:'funding',value:'balance'}),
      AWEl('button',{type:'button',className:'cancel-link',onClick:onClose},'Cancel')):
    AWEl(Ct,{button:'Find',busy:finding,onSubmit:find},
      AWEl(Ne,{label:'Find By'},AWEl('select',{'aria-label':'Find By',value:findBy,onChange:event=>{setFindBy(event.target.value);resetQuery('');}},['Player ID','Username','Email','Phone Number'].map(value=>AWEl('option',{key:value,value},value)))),
      AWEl(Ne,{label:findBy+' *'},AWEl('input',{type:findBy==='Email'?'email':'text',inputMode:findBy==='Player ID'?'numeric':findBy==='Phone Number'?'tel':'text',value:query,onChange:event=>resetQuery(event.target.value),autoComplete:'off',placeholder:'Enter '+findBy,maxLength:100,required:true})),
      AWEl('button',{type:'button',className:'cancel-link',onClick:onClose},'Cancel')));
}

export function AWPayments({operations,requests,user,action,busy,open,onRefresh,loading=false}) {
  const [tab,setTab]=m.useState(requests?'withdrawal':'deposit'),[query,setQuery]=m.useState(''),[filters,setFilters]=m.useState({}),[showFilter,setFilter]=m.useState(false),[selected,setSelected]=m.useState(null),[detailTab,setDetailTab]=m.useState('Details');
  const source=(tab==='deposit'?operations.deposits:operations.withdrawals)||[];
  const records=source.filter(row=>(!requests||row.status==='pending')&&(!filters.status||SRState(row.status)===filters.status)&&SRMatches(row,'',filters.from,filters.to));
  const labels=requests?['Request ID','Payment Method','Player External ID','Player Username','Currency','Amount','Agent Username','Creation Date']:['Transaction ID','Request ID','Payment Method','Payment Location','Transaction Date','Player External ID','Player Username','Currency','Amount','Transaction State','Agent Username','Operated By','Creation Date','Processing Time','Notes'];
  const columns=labels.map(label=>AWColumn(label,label,row=>SRPaymentFields(row,requests).find(([name])=>name===label)?.[1],{required:label===(requests?'Request ID':'Transaction ID'),copy:/ID$/.test(label)}));
  return AWEl(m.Fragment,null,AWEl(SRTabs,{label:'Payment type',items:requests?[['withdrawal','Withdrawal']]:[['deposit','Deposit'],['withdrawal','Withdrawal']],value:tab,onChange:value=>{setTab(value);setQuery('');}}),
    requests&&AWEl('div',{className:'aw-page-actions'},AWEl('button',{type:'button',className:'teal',onClick:()=>open('player-withdraw')},'Find withdrawal')),
    AWEl(AWTable,{name:requests?'Payment Requests':'History',searchPlaceholder:'Agent Username or ID',columns,rows:records,query,setQuery,onRefresh,loading,onOpen:row=>{setSelected(row);setDetailTab('Details');},tools:AWEl('button',{type:'button',className:'aw-icon-button','aria-label':'Filters',onClick:()=>setFilter(true)},AWEl(SWStaffIcon,{name:'filter',size:19}))}),
    showFilter&&AWEl(AWFilters,{value:filters,onApply:setFilters,onClose:()=>setFilter(false),fields:[{id:'from',label:'Creation Date · From',type:'date'},{id:'to',label:'Creation Date · To',type:'date'},{id:'status',label:'Transaction State',options:[['','All'],...['Approved','Pending','Cancelled','Rejected','Failed'].map(value=>[value,value])]}]}),
    selected&&AWEl(SWStaffSheet,{title:'Full View',busy,onClose:()=>setSelected(null)},!requests&&AWEl(SRTabs,{label:'Payment details',items:[['Details','Details'],['EPOS Info','EPOS Info']],value:detailTab,onChange:setDetailTab}),
      AWEl(SRFields,{rows:detailTab==='EPOS Info'?[['City',selected.city||selected.epos_city],['Address',selected.address||selected.epos_address]]:SRPaymentFields(selected,requests)}),
      requests&&AWEl('div',{className:'aw-page-actions'},AWEl('button',{type:'button',disabled:busy,onClick:()=>open('player-info',{id:selected.user_id})},'See Player Info'),AWEl('button',{type:'button',disabled:busy,onClick:async()=>{const result=await action(()=>ie('withdrawal-cancel',{id:selected.id}),'Request cancelled; held credit returned to the player.');if(result)setSelected(null);}},'Cancel request'))));
}

export function AWTransactions({user}) {
  const [filters,setFilters]=m.useState({kinds:[],include_related:true}),[showFilter,setFilter]=m.useState(false),[showDate,setDate]=m.useState(false),[query,setQuery]=m.useState(''),[selected,setSelected]=m.useState(null);
  const params=AWTransactionQuery(filters);
  const load=AWUseLoad('transactions?'+params),options=AWUseLoad('report-options');
  const columns=[AWColumn('group','Transaction Group Id',row=>row.group_id,{required:true,copy:true}),AWColumn('date','Date',row=>AWDisplayDate(row.created_at),{sortValue:row=>row.created_at}),
    AWColumn('amount','Amount (Br)',row=>AWMoney(row.amount),{sortValue:row=>row.amount}),AWColumn('type','Transaction Type',row=>(options.data?.kinds||[]).find(option=>option.id===row.kind)?.label||SRTransactionLabel(row)),
    AWColumn('participants','Participants',row=>row.participant_count,{render:row=>AWEl('button',{type:'button',className:'aw-participants',onClick:()=>setSelected(row.id)},row.participant_count?row.participant_count+' Participants':'View participants')})];
  return AWEl(m.Fragment,null,AWEl(AWTable,{name:'User Transactions',columns,rows:Array.isArray(load.data)?load.data:[],query,setQuery,onRefresh:load.reload,loading:load.loading,error:load.error,onOpen:row=>setSelected(row.id),
    beforeRows:AWEl(SRRange,{from:filters.from?.replace('T',' '),to:filters.to?.replace('T',' '),onClick:()=>setDate(true)}),
    totals:rows=>[['Transactions',rows.length],['Movement Amount',AWMoney(AWSum(rows,'amount'))+' ETB']],tools:AWEl('button',{type:'button',className:'aw-icon-button','aria-label':'Filters',onClick:()=>setFilter(true)},AWEl(SWStaffIcon,{name:'filter',size:19}))}),
    showFilter&&AWEl(AWTransactionFilters,{value:filters,options:options.data,onApply:setFilters,onClose:()=>setFilter(false)}),
    showDate&&AWEl(AWFilters,{value:filters,onApply:values=>setFilters(previous=>({...previous,...values})),onClose:()=>setDate(false),fields:[{id:'from',label:'From · Addis Ababa',type:'datetime-local'},{id:'to',label:'To · Addis Ababa',type:'datetime-local'}]}),
    selected&&AWEl(SWStaffTransactionDetail,{id:selected,onClose:()=>setSelected(null)}));
}

// Aggregate only the authenticated, already-loaded records. No lifetime or FTD
// figures are inferred from a possibly bounded payment/round response.
export function AWReportRows(accounts,operations,filters={}) {
  const inRange=row=>{
    const value=row.created_at||row.day;
    if(!filters.from&&!filters.to)return true;
    if(!value||!Number.isFinite(Date.parse(value)))return false;
    const day=new Date(Date.parse(value)+10800000).toISOString().slice(0,10);
    return (!filters.from||day>=filters.from)&&(!filters.to||day<=filters.to);
  };
  const unique=rows=>{const seen=new Set();return (rows||[]).filter((row,index)=>{const key=String(row.transaction_id||row.transfer_id||row.id||index);if(seen.has(key))return false;seen.add(key);return true;});};
  const paid=rows=>unique(rows).filter(row=>['approved','completed','settled','confirmed','paid','processed'].includes(String(row.status||row.state||'').toLowerCase())&&/^\d+$/.test(String(row.amount))&&inRange(row));
  const deposits=paid(operations.deposits),withdrawals=paid(operations.withdrawals);
  const byId=new Map(accounts.map(row=>[String(row.id),row]));
  const base=row=>({...row,signups:0,ftd_count:null,deposit_count:0,withdrawal_count:0,deposit_amount:'0',withdrawal_amount:'0'});
  const agents=accounts.filter(row=>['owner','agent','cashier'].includes(row.role)).map(base),players=accounts.filter(row=>row.role==='player').map(base);
  function playerFor(row){
    const id=row.user_id||row.player_id,publicId=row.public_id||row.player_public_id||row.player_external_id;
    let player=players.find(value=>id&&String(value.id)===String(id)||publicId&&String(value.public_id)===String(publicId));
    if(!player&&(id||publicId)&&!byId.has(String(id))){player=base({id:id||'player:'+publicId,public_id:publicId,username:row.username||row.player_username,role:'player'});players.push(player);}
    return player;
  }
  for(const [kind,records] of [['deposit',deposits],['withdrawal',withdrawals]])for(const row of records){
    const player=playerFor(row),agent=agents.find(value=>row.agent_id&&String(value.id)===String(row.agent_id)||row.agent_username&&value.username===row.agent_username)||agents.find(value=>player?.parent_id&&String(value.id)===String(player.parent_id));
    for(const target of [player,agent].filter(Boolean)){target[kind+'_count']++;target[kind+'_amount']=(BigInt(target[kind+'_amount'])+BigInt(row.amount)).toString();}
  }
  for(const player of players)if(player.created_at&&inRange(player)){const agent=agents.find(row=>String(row.id)===String(player.parent_id));if(agent)agent.signups++;}
  const products=new Map();
  for(const row of unique(operations.rounds)){
    if(!inRange(row)||['pending','open','failed','cancelled','refunded','reversed'].includes(String(row.status||row.state||'').toLowerCase())||!/^\d+$/.test(String(row.bet))||!/^\d+$/.test(String(row.payout)))continue;
    const game=row.game||row.game_id||'—';
    if(!products.has(game))products.set(game,{id:game,game,bet_count:0,bets:0n,returns:0n,identities:new Set(),missingIdentity:false});
    const product=products.get(game),identity=row.user_id||row.player_id||row.public_id||row.username;
    product.bet_count++;product.bets+=BigInt(row.bet);product.returns+=BigInt(row.payout);if(identity)product.identities.add(String(identity));else product.missingIdentity=true;
  }
  return {agents,players,items:[...products.values()].map(row=>({id:row.id,game:row.game,players:row.missingIdentity?null:row.identities.size,bet_count:row.bet_count,bets:row.bets.toString(),returns:row.returns.toString(),ggr:(row.bets-row.returns).toString()}))};
}

export function AWReports({type,user,accounts=[],operations={},loading=false,onRefresh}) {
  const [scope,setScope]=m.useState('agents'),[query,setQuery]=m.useState(''),[filters,setFilters]=m.useState({}),[showFilter,setFilter]=m.useState(false),[selected,setSelected]=m.useState(null);
  const commission=type==='commissions',product=type==='product',title=commission?'Commission Calculations':product?'Product Report':'Performance Report';
  const load=AWUseLoad(commission?'agent-operations':null),report=AWReportRows(accounts,operations,filters);
  const rows=(commission?load.data?.daily:product?report.items:report[scope])||[];
  const records=rows.filter(row=>!commission||SRMatches({...row,created_at:row.day},'',filters.from,filters.to));
  const columns=commission?[
    AWColumn('id','Calculation ID',row=>row.calculation_id||row.id,{required:true,copy:true}),AWColumn('name','Commission Name',row=>row.name||'Daily commission'),AWColumn('from','From',row=>row.from||row.day),AWColumn('to','To',row=>row.to||row.day),
    AWColumn('source','Source',row=>row.source||'Deposit / Withdrawal'),AWColumn('sourceAmount','Source Amount',row=>AWMoney(BigInt(row.deposit_minor||0)+BigInt(row.withdrawal_minor||0))),
    AWColumn('calculated','Calculated Amount',row=>AWMoney(row.earned_minor),{sortValue:row=>row.earned_minor}),AWColumn('currency','Currency',()=> 'ETB'),AWColumn('agent','Agent Username',row=>row.username),AWColumn('pending','Pending Amount',row=>AWMoney(row.pending_minor)),AWColumn('paid','Paid Amount',row=>AWMoney(row.paid_minor))
  ]:product?[
    AWColumn('product','Product',row=>row.game,{required:true}),AWColumn('players','Players',row=>row.players),AWColumn('count','Bet Count',row=>row.bet_count),
    AWColumn('bets','Bets',row=>AWMoney(row.bets),{sortValue:row=>row.bets}),AWColumn('returns','Returns',row=>AWMoney(row.returns),{sortValue:row=>row.returns}),AWColumn('ggr','GGR',row=>AWMoney(row.ggr),{sortValue:row=>row.ggr}),AWColumn('currency','Currency',()=> 'ETB')
  ]:[
    AWColumn('id',scope==='agents'?'Agent ID':'Player ID',row=>row.public_id,{required:true,copy:true}),AWColumn('username',scope==='agents'?'Agent Username':'Player Username',row=>row.username,{required:true}),AWColumn('level','Agent Level',row=>row.level??row.agent_level),AWColumn('registration','Registration Date',row=>AWDisplayDate(row.created_at)),
    AWColumn('signups','Player Signups',row=>row.signups),AWColumn('ftd','FTD Count',row=>row.ftd_count),AWColumn('deposits','Deposit Count',row=>row.deposit_count),AWColumn('withdrawals','Withdraw Count',row=>row.withdrawal_count),
    AWColumn('depositAmount','Deposit Amount',row=>AWMoney(row.deposit_amount),{sortValue:row=>row.deposit_amount}),AWColumn('withdrawalAmount','Withdrawal Amount',row=>AWMoney(row.withdrawal_amount),{sortValue:row=>row.withdrawal_amount})
  ];
  return AWEl(m.Fragment,null,!commission&&!product&&AWEl(SRTabs,{label:'Account type',items:[['agents','Agent'],['players','Player']],value:scope,onChange:value=>{setScope(value);setQuery('');}}),
    !commission&&AWEl('p',{className:'aw-record-scope'},'Totals cover available records.'+(!product?' Lifetime FTD is unavailable.':'')),
    AWEl(AWTable,{key:title+scope,name:title,searchPlaceholder:commission?'Commission Plan Name or ID':product?'Product':'Search by '+(scope==='agents'?'Agent':'Player')+' Username or ID',columns,rows:records,query,setQuery,loading:commission?load.loading:loading,error:load.error,onRefresh:commission?load.reload:onRefresh,onOpen:setSelected,
      totals:items=>commission?[['Calculations',items.length],['Calculated Amount',AWMoney(AWSum(items,'earned_minor'))]]:product?[['Products',items.length],['Bets',AWMoney(AWSum(items,'bets'))],['Returns',AWMoney(AWSum(items,'returns'))],['GGR',AWMoney(AWSum(items,'ggr'))]]:[['Accounts',items.length],['Deposit Amount',AWMoney(AWSum(items,'deposit_amount'))],['Withdrawal Amount',AWMoney(AWSum(items,'withdrawal_amount'))]],
      tools:AWEl('button',{type:'button',className:'aw-icon-button','aria-label':'Filters',onClick:()=>setFilter(true)},AWEl(SWStaffIcon,{name:'filter',size:19}))}),
    showFilter&&AWEl(AWFilters,{value:filters,onApply:setFilters,onClose:()=>setFilter(false),fields:[{id:'from',label:'From · Addis Ababa',type:'date'},{id:'to',label:'To · Addis Ababa',type:'date'}]}),
    selected&&AWEl(AWRecordDetail,{columns,row:selected,onClose:()=>setSelected(null)}));
}

export function AWBets({rows=[],history=false,loading=false}) {
  const [tab,setTab]=m.useState('casino'),[query,setQuery]=m.useState(''),[filters,setFilters]=m.useState({}),[showFilter,setFilter]=m.useState(false),[selected,setSelected]=m.useState(null);
  const records=rows.filter(row=>(['sport','sports'].includes(row.product)?'sport':'casino')===tab&&SRMatches(row,'',filters.from,filters.to));
  const columns=[AWColumn('id','Bet ID',row=>row.id,{required:true,copy:true}),AWColumn('username','Player Username',row=>row.username,{required:true}),AWColumn('playerId','Player ID',row=>row.public_id),AWColumn('game','Game',row=>row.game),AWColumn('date','Bet Time',row=>AWDisplayDate(row.created_at)),
    AWColumn('bet','Amount',row=>AWMoney(row.bet),{sortValue:row=>row.bet}),AWColumn('payout','Win Amount',row=>AWMoney(row.payout),{sortValue:row=>row.payout}),AWColumn('currency','Currency',()=> 'ETB'),AWColumn('state','State',row=>row.status||row.state)];
  return AWEl(m.Fragment,null,AWEl(SRTabs,{label:'Bet type',items:[['casino',history?'Casino Bets (Aggregated)':'Casino Bets'],['sport','Sport Bets']],value:tab,onChange:setTab}),
    AWEl(AWTable,{name:history?'Bet History':'Real Time Bets',searchPlaceholder:'Player Username or ID',columns,rows:history||query.trim()?records:[],query,setQuery,loading:loading&&(history||Boolean(query.trim())),onOpen:setSelected,emptyMessage:history?'No Data Found':'Enter player username/ID in order to find bets.',
      totals:history?items=>[['Currency','ETB'],['Bets',items.length],['Amount',AWMoney(AWSum(items,'bet'))],['Win Amount',AWMoney(AWSum(items,'payout'))],['GGR',AWMoney(AWSum(items,'bet')-AWSum(items,'payout'))]]:undefined,
      tools:AWEl('button',{type:'button',className:'aw-icon-button','aria-label':'Filters',onClick:()=>setFilter(true)},AWEl(SWStaffIcon,{name:'filter',size:19}))}),
    showFilter&&AWEl(AWFilters,{value:filters,onApply:setFilters,onClose:()=>setFilter(false),fields:[{id:'from',label:'From · Addis Ababa',type:'date'},{id:'to',label:'To · Addis Ababa',type:'date'}]}),selected&&AWEl(AWRecordDetail,{columns,row:selected,onClose:()=>setSelected(null)}));
}

export function AWPaymentInfo({account,user,action,busy}) {
  const [tab,setTab]=m.useState('Configs'),load=AWUseLoad(user.role==='owner'?null:'account-payment-settings?id='+encodeURIComponent(account.id));
  const data=load.data;
  // The retained Owner editor already owns its tabs, request and save contract.
  if(user.role==='owner')return AWEl(j1,{account,user,action,busy});
  const weekdays=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
  const schedule=Object.entries(data?.schedule||{}).map(([day,value])=>({id:day,day,...value})).sort((a,b)=>weekdays.indexOf(a.day)-weekdays.indexOf(b.day));
  const translations=Object.entries(data?.translations||{}).map(([language,value])=>({id:language,language,...value}));
  if(!translations.length&&(data?.city||data?.address))translations.push({id:'address',language:data.language,city:data.city,address:data.address});
  return AWEl('section',{className:'aw-account-payments'},AWEl(SRTabs,{label:'Payment settings',items:[['Configs','Configs'],['EPOS','EPOS']],value:tab,onChange:setTab}),load.error&&AWEl('p',{role:'alert',className:'aw-error'},load.error),
    load.loading&&!data&&AWEl(AWLoading,{label:'Loading payment information'}),
    data&&tab==='Configs'&&AWEl(SRFields,{rows:[['Payment Model',data.payment_model||data.model||data.mode],['Currency','ETB'],['Minimum withdrawal',AWMoney(data.min_amount)],['Maximum withdrawal',AWMoney(data.max_amount)]]}),
    data&&tab==='EPOS'&&AWEl('div',{className:'aw-epos'},
      AWEl('section',null,AWEl('h3',null,'Schedule Of Work'),AWEl(AWTable,{name:'Schedule Of Work',compact:true,columns:[AWColumn('day','Day Of Week',row=>row.day,{required:true}),AWColumn('hours','Working Hours',row=>row.open&&row.close?row.open+' - '+row.close:'Closed')],rows:schedule})),
      AWEl('section',null,AWEl('h3',null,'Contact Channel'),AWEl(AWTable,{name:'Contact Channel',compact:true,columns:[AWColumn('channel','Channel',row=>row.channel,{required:true}),AWColumn('contact','Contact Number/Username',row=>row.contact),AWColumn('link','Channel Link',row=>row.link||row.url)],rows:(data.channels||[]).map((row,index)=>({...row,id:index}))})),
      AWEl('section',{className:'aw-epos-translations'},AWEl('h3',null,'Translations'),AWEl(AWTable,{name:'Translations',compact:true,columns:[AWColumn('language','Language',row=>row.language,{required:true}),AWColumn('city','City',row=>row.city),AWColumn('address','Address',row=>row.address,{className:'aw-address'})],rows:translations}))));
}

export function AWAccountAccess({detail,user,action,busy,onSaved,additional=false}) {
  const [tab,setTab]=m.useState('Groups');
  if(additional)return AWEl(T1,{additional:true,detail,user,action,busy,onSaved});
  const groups=Array.isArray(detail.groups)?detail.groups:Array.isArray(detail.permission_groups)?detail.permission_groups:[];
  return AWEl(m.Fragment,null,AWEl(SRTabs,{label:'Permissions And Groups',items:[['Groups','Groups'],['Permissions','Permissions']],value:tab,onChange:setTab}),
    tab==='Groups'?AWEl(AWTable,{name:'Permission Groups',columns:[AWColumn('name','Name',row=>row.name,{required:true}),AWColumn('description','Description',row=>row.description)],rows:groups.map((row,index)=>typeof row==='string'?{id:index,name:row}:row)}):AWEl(T1,{detail,user,action,busy,onSaved}));
}

export function AWAccount({account,user,action,busy,onBack}) {
  const load=AWUseLoad('account-detail?id='+encodeURIComponent(account.id)),[tab,setTab]=m.useState('General'),[selected,setSelected]=m.useState(null),data=load.data;
  const tabs=['General','Wallets','Commission Plans','Limits','Permissions And Groups','Additional Accesses','Sessions','Payments'];
  const sessionId=value=>typeof value==='string'&&/^[a-f0-9]{40,}$/i.test(value)?value.slice(0,8)+'…':AWText(value);
  const wallets=[AWColumn('id','Transaction ID',row=>row.id,{required:true,copy:true}),AWColumn('amount','Amount (Br)',row=>AWMoney(row.amount),{sortValue:row=>row.amount}),AWColumn('date','Transaction Time',row=>AWDisplayDate(row.created_at)),AWColumn('username','Username',()=>data?.user.username),AWColumn('kind','Transaction Type',SRTransactionLabel),AWColumn('notes','Notes',row=>row.notes)];
  const plans=[AWColumn('name','Name',row=>row.name,{required:true}),AWColumn('income','Income Type',row=>row.income_type||'Direct'),AWColumn('currency','Currency',()=> 'ETB'),AWColumn('state','State',row=>row.active?'Active':'Paused'),AWColumn('next','Next Calculation Time',row=>AWDisplayDate(row.next_calculation_at)),AWColumn('source','Source',row=>row.basis),AWColumn('rate','Rate',row=>row.rate_bps==null?'—':(row.rate_bps/100).toFixed(2)+'%')];
  const sessions=[AWColumn('id','Session Id',row=>sessionId(row.id),{required:true}),AWColumn('previous','Previous Username',row=>row.previous_username),AWColumn('start','Session Start',row=>AWDisplayDate(row.created_at)),AWColumn('end','Session End',row=>AWDisplayDate(row.ended_at)),AWColumn('application','Application',row=>row.application),AWColumn('ip','Login IP',row=>row.ip||row.login_ip),AWColumn('country','Country',row=>row.country)];
  return AWEl('section',{className:'aw-account'},AWEl('header',{className:'aw-account-heading'},AWEl('button',{type:'button','aria-label':'Back to accounts',onClick:onBack},'‹'),AWEl('h1',null,account.username),AWEl('span',null,'ID: '+AWText(account.public_id))),
    AWEl(SRTabs,{label:'Account details',items:tabs.map(value=>[value,value]),value:tab,onChange:value=>{setTab(value);setSelected(null);}}),load.error&&AWEl('p',{role:'alert',className:'aw-error'},load.error),load.loading&&!data&&AWEl(AWLoading,{label:'Loading account'}),
    data&&tab==='General'&&AWEl('div',{className:'aw-general'},AWEl('p',{className:'aw-id'},'ID : '+AWText(data.user.public_id)),[['Username',data.user.username],['Name',data.user.name],['Email',data.user.email],['Tel',data.user.phone],['Country',data.user.country],['Status',data.user.status],['Belongs To',data.parent?.username||data.parent?.public_id]].map(([label,value])=>AWEl('label',{key:label},label,AWEl('input',{value:AWText(value),disabled:true,readOnly:true}))),
      user.role==='owner'&&data.user.role!=='owner'&&AWEl(Vn,{label:'Assign parent',busy,onSubmit:async values=>{if(await action(()=>ie('account-parent',{...values,id:account.id})))load.reload();}},AWEl(hl,{label:'Parent Agent ID',name:'parent_public_id',inputMode:'numeric',pattern:'[0-9]{6}',required:true,defaultValue:data.parent?.public_id}))),
    data&&tab==='Wallets'&&AWEl(AWTable,{name:'Wallets',columns:wallets,rows:data.ledger||[],onOpen:row=>setSelected({kind:'transaction',row}),onRefresh:load.reload}),
    data&&tab==='Commission Plans'&&AWEl(AWTable,{name:'Commission Plans',columns:plans,rows:data.commissions||[],onOpen:row=>setSelected({kind:'plan',row}),onRefresh:load.reload}),
    data&&tab==='Limits'&&AWEl('div',{className:'aw-config-panel'},AWEl(w1,{detail:data,user,action,busy,onSaved:load.reload}),AWEl(SRFields,{rows:[['Credit Line Limit',AWMoney(data.credit_facility?.capacity)],['Outstanding',AWMoney(data.credit_facility?.outstanding)],['Available Credit Line',AWMoney(data.credit_facility?.available)]]})),
    data&&['Permissions And Groups','Additional Accesses'].includes(tab)&&AWEl('div',{className:'aw-config-panel'},AWEl(AWAccountAccess,{additional:tab==='Additional Accesses',detail:data,user,action,busy,onSaved:load.reload})),
    data&&tab==='Sessions'&&AWEl(AWTable,{name:'Sessions',columns:sessions,rows:data.sessions||[],onRefresh:load.reload}),
    data&&tab==='Payments'&&AWEl(AWPaymentInfo,{account:data.user,user,action,busy}),
    selected?.kind==='transaction'&&AWEl(SWStaffTransactionDetail,{id:selected.row.id,onClose:()=>setSelected(null)}),selected?.kind==='plan'&&AWEl(AWRecordDetail,{columns:plans,row:selected.row,onClose:()=>setSelected(null)}));
}

export function AWProfile({user}) {
  const [tab,setTab]=m.useState('General'),[settings,setSettings]=m.useState(()=>{try{return JSON.parse(localStorage.getItem('superwin:agent:format')||'{}');}catch{return {};}}),[saved,setSaved]=m.useState(false);
  return AWEl('section',{className:'aw-profile'},AWEl(SRTabs,{label:'Profile settings',items:[['General','General'],['Format Settings','Format Settings']],value:tab,onChange:setTab}),
    tab==='General'?AWEl('div',{className:'aw-general'},AWEl('h3',null,'Personal Information'),[['ID',user.public_id],['Username',user.username],['Email',user.email],['First Name',user.first_name||user.name?.split(' ')[0]],['Last Name',user.last_name],['Tel',user.phone],['Address',user.address]].map(([label,value])=>AWEl('label',{key:label},label,AWEl('input',{value:AWText(value),disabled:true,readOnly:true})))):
      AWEl('form',{className:'aw-filter-form',onSubmit:event=>{event.preventDefault();try{localStorage.setItem('superwin:agent:format',JSON.stringify(settings));setSaved(true);window.dispatchEvent(new Event('superwin-agent-format'));}catch{setSaved(false);}}},
        [['timeZone','Time Zone',[['Africa/Addis_Ababa','Addis Ababa (GMT+3)'],['UTC','UTC']]],['numberFormat','Number Format',[['space','1 234.50'],['comma','1,234.50']]],['timeFormat','Time Format',[['24','24-Hour Time'],['12','12-Hour Time AM/PM']]],['dateFormat','Date Format',[['iso','YYYY-MM-DD'],['day','DD/MM/YYYY']]]].map(([key,label,options])=>AWEl('label',{key},label,AWEl('select',{value:settings[key]||options[0][0],onChange:event=>{setSettings(previous=>({...previous,[key]:event.target.value}));setSaved(false);}},options.map(([value,text])=>AWEl('option',{key:value,value},text))))),AWEl('button',{className:'teal',type:'submit'},'Save'),saved&&AWEl('p',{role:'status'},'Format settings saved on this device.')));
}

export function AWRoute(hash) {
  const params=new URLSearchParams(String(hash||'').replace(/^#/,'')),known=['agents','players','permissions','network','requests','history','transactions','commissions','performance','product','real-time-bets','bet-history','profile','credit-lines','commission-plans'];
  return {view:known.includes(params.get('page'))?params.get('page'):'agents',account:/^\d{1,20}$/.test(params.get('account')||'')?params.get('account'):''};
}

export function AWApp({user,busy,action,logout,notice}) {
  const [route,setRoute]=m.useState(()=>AWRoute(location.hash)),[wide,setWide]=m.useState(false),[expanded,setExpanded]=m.useState({system:true,payments:false,reports:false,bets:false}),[sheet,setSheet]=m.useState(null),[accounts,setAccounts]=m.useState([]),[operations,setOperations]=m.useState({deposits:[],withdrawals:[],rounds:[]}),[error,setError]=m.useState(''),[loading,setLoading]=m.useState(true),[operationsLoading,setOperationsLoading]=m.useState(true),[resourceErrors,setResourceErrors]=m.useState({}),[detail,setDetail]=m.useState(null),[receipt,setReceipt]=m.useState(null),[formatRevision,setFormatRevision]=m.useState(0),generation=m.useRef(0),refreshPending=m.useRef({});
  m.useEffect(()=>{const change=()=>setFormatRevision(value=>value+1);window.addEventListener('superwin-agent-format',change);return()=>window.removeEventListener('superwin-agent-format',change);},[]);
  const owner=user.role==='owner',all=accounts.some(row=>row.id===user.id)?accounts:[user,...accounts],view=route.view;
  const needsOperations=!route.account&&['history','requests','performance','product','real-time-bets','bet-history'].includes(view);
  function readResource(key,read,apply,settle) {
    if(refreshPending.current[key])return refreshPending.current[key];
    const current=generation.current;
    const job=read().then(value=>{if(current===generation.current){apply(value);setResourceErrors(previous=>({...previous,[key]:''}));}})
      .catch(value=>{if(current===generation.current){if([401,403].includes(value.status))apply(null);setResourceErrors(previous=>({...previous,[key]:value.message||'The records could not load.'}));}})
      .finally(()=>{if(current===generation.current)settle(false);if(refreshPending.current[key]===job)delete refreshPending.current[key];});
    refreshPending.current[key]=job;return job;
  }
  const refreshAccounts=()=>readResource('accounts',()=>ie('users'),value=>setAccounts(value||[]),setLoading);
  const refreshOperations=()=>readResource('operations',async()=>{
    const [original,history]=await Promise.all([ie('operations'),ie('agent-payment-history')]);
    return {...original,deposits:[...(history.deposits||[]),...(original.deposits||[]).filter(row=>row.method!=='agent')],withdrawals:[...(history.withdrawals||[]),...(original.withdrawals||[]).filter(row=>row.method!=='agent')]};
  },value=>setOperations(value||{deposits:[],withdrawals:[],rounds:[]}),setOperationsLoading);
  const refresh=()=>Promise.all([refreshAccounts(),...(needsOperations?[refreshOperations()]:[])]);
  m.useEffect(()=>{void refreshAccounts();return()=>{generation.current++;};},[user.id]);
  m.useEffect(()=>{if(needsOperations)void refreshOperations();},[user.id,needsOperations]);
  m.useEffect(()=>{const timer=setInterval(()=>{if(!document.hidden&&!busy)void refresh();},60000);return()=>clearInterval(timer);},[user.id,busy,needsOperations]);
  m.useEffect(()=>{const onBack=()=>{setRoute(AWRoute(location.hash));setSheet(null);setDetail(null);};window.addEventListener('popstate',onBack);window.addEventListener('hashchange',onBack);return()=>{window.removeEventListener('popstate',onBack);window.removeEventListener('hashchange',onBack);};},[]);
  const titles={agents:'Agents',players:'Players',permissions:'Permissions',network:'Network Overview',requests:'Payment Requests',history:'History',transactions:'User Transactions',commissions:'Commission Calculations',performance:'Performance Report',product:'Product Report','real-time-bets':'Real Time Bets','bet-history':'Bet History',profile:'Profile','credit-lines':'Give Credit','commission-plans':'Commission Plans'};
  m.useEffect(()=>{document.title='Superwin | '+(titles[view]||'Agent System');},[view]);
  const currentAccount=detail||(route.account?all.find(row=>String(row.public_id)===route.account):null);
  function navigate(next,account=null) {
    const params=new URLSearchParams({page:next});if(account)params.set('account',String(account.public_id));
    history.pushState(null,'','#'+params);setRoute({view:next,account:account?String(account.public_id):''});setDetail(account);setSheet(null);setReceipt(null);if(innerWidth<700)setWide(false);window.scrollTo(0,0);
  }
  const openAccount=account=>navigate(view,account);
  const run=async(fn,message)=>{const result=await action(fn,message);if(result)await refresh();return result;};
  const open=(kind,options={})=>{if(kind==='player-info'){const account=all.find(row=>row.id===options.id);if(account)openAccount(account);else setError('This account is outside the loaded account list. Use the Player search.');}else setSheet({kind,...options});};
  const groups=[['system','Agent System','agent',[['agents','Agents'],['permissions','Permissions'],['network','Network Overview']]],['payments','Payments','wallet',[['requests','Payment Requests'],['history','History']]],['reports','Reports','file',[['transactions','User Transactions'],['commissions','Commission Calculations'],['performance','Performance Report'],['product','Product Report']]],['bets','Bets','file',[['real-time-bets','Real Time Bets'],['bet-history','Bet History']]]];
  let content;
  if(currentAccount)content=AWEl(AWAccount,{key:currentAccount.id,account:currentAccount,user,action:run,busy,onBack:()=>navigate(view)});
  else if(view==='agents'||view==='players')content=AWEl(AWAccounts,{key:view,accounts:all,user,kind:view,open:openAccount,onRefresh:refresh,loading});
  else if(view==='network')content=AWEl(SWStaffNetwork,{accounts:all,user,open:(kind,options)=>openAccount(options.account)});
  else if(view==='permissions')content=AWEl(SWStaffPermissions,{user});
  else if(view==='history'||view==='requests')content=AWEl(AWPayments,{key:view,operations,requests:view==='requests',user,action:run,busy,open,onRefresh:refresh,loading:operationsLoading});
  else if(view==='transactions')content=AWEl(AWTransactions,{user});
  else if(['commissions','performance','product'].includes(view))content=AWEl(AWReports,{key:view,type:view,user,accounts:all,operations,loading:loading||operationsLoading,onRefresh:refresh});
  else if(view==='profile')content=AWEl(m.Fragment,null,AWEl('div',{className:'aw-page-actions'},AWEl('button',{type:'button',onClick:()=>setSheet({kind:'password'})},'Change Password')),AWEl(AWProfile,{user}));
  else if(view==='credit-lines'&&owner)content=AWEl(N1,{user,action:run,busy});
  else if(view==='commission-plans'&&owner)content=AWEl(Jh,{user,action:run,busy});
  else content=AWEl(AWBets,{key:view,rows:operations.rounds||[],history:view==='bet-history',loading:operationsLoading});
  const close=()=>{setSheet(null);setReceipt(null);};
  const title={balance:'Balance',money:'',menu:'',notifications:'Notifications',language:'Language','deposit-target':'Deposit','withdraw-target':'Withdraw','agent-transfer':'Transfer To Agent','agent-withdraw':'Withdraw From Agent',password:'Change Password'}[sheet?.kind];
  return AWEl('div',{className:'app agent sw-staff-agent aw-app'+(wide?' aw-wide':''),'data-agent-role':user.role},
    wide&&AWEl('button',{type:'button',className:'aw-mobile-scrim','aria-label':'Close menu',onClick:()=>setWide(false)}),
    AWEl('aside',{className:'aw-rail','aria-label':'Agent System navigation'},AWEl('button',{type:'button',className:'aw-brand','aria-label':'Superwin Agents',onClick:()=>navigate('agents')},AWEl('span',null,'S'),wide&&AWEl('strong',null,'Superwin')),
      AWEl('nav',null,groups.map(([key,label,icon,children],index)=>AWEl(m.Fragment,{key},
        index===3&&AWEl('button',{type:'button',className:'aw-rail-group'+(view==='players'?' selected':''),'aria-label':'Players',title:'Players',onClick:()=>navigate('players')},AWEl(SWStaffIcon,{name:'player',size:20}),wide&&AWEl('span',null,'Players')),
        AWEl('button',{type:'button',className:'aw-rail-group'+(children.some(([id])=>id===view)?' selected':''),'aria-label':label,'aria-expanded':wide&&expanded[key],title:label,onClick:()=>{setWide(true);setExpanded(previous=>({...previous,[key]:!wide||!previous[key]}));}},AWEl(SWStaffIcon,{name:icon,size:20}),wide&&AWEl('span',null,label),wide&&AWEl('small',null,expanded[key]?'⌃':'⌄')),
        wide&&expanded[key]&&children.map(([id,text])=>AWEl('button',{key:id,type:'button',className:'aw-rail-child'+(view===id?' selected':''),onClick:()=>navigate(id)},text)))),
        owner&&wide&&AWEl('div',{className:'aw-owner-links'},AWEl('button',{type:'button',onClick:()=>navigate('commission-plans')},'Commission Plans'),AWEl('button',{type:'button',onClick:()=>navigate('credit-lines')},'Give Credit'),AWEl('a',{href:'/?owner-tools=1'},'Owner tools'))),
      AWEl('footer',null,wide&&AWEl(AMMenuClock,null),AWEl('button',{type:'button','aria-label':wide?'Collapse navigation':'Expand navigation',onClick:()=>setWide(!wide)},wide?'⇤':'⇥'))),
    AWEl('header',{className:'aw-header'},AWEl('button',{type:'button',className:'aw-mobile-menu','aria-label':wide?'Close navigation':'Open navigation','aria-expanded':wide,onClick:()=>setWide(value=>!value)},AWEl(SWStaffIcon,{name:'menu',size:22})),AWEl('div',{className:'aw-header-actions'},
      AWEl('button',{type:'button',className:'aw-balance','aria-label':'Balance',onClick:()=>setSheet({kind:'balance'})},AWEl(SWStaffIcon,{name:'wallet',size:22}),AWEl('b',null,'ETB'),AWEl('small',null,'⌄')),
      AWEl('button',{type:'button','aria-label':'Deposit and withdrawal',onClick:()=>setSheet({kind:'money'})},AWEl(SWStaffIcon,{name:'transfer',size:24})),
      AWEl('button',{type:'button','aria-label':'Notifications',onClick:()=>setSheet({kind:'notifications'})},AWEl('svg',{viewBox:'0 0 24 24',width:22,height:22,fill:'none',stroke:'currentColor',strokeWidth:1.8,'aria-hidden':true},AWEl('path',{d:'M5 17h14l-2-3V9a5 5 0 0 0-10 0v5zM10 20h4'}))),
      AWEl('button',{type:'button',className:'aw-account-menu','aria-label':'Account menu',onClick:()=>setSheet({kind:'menu'})},AWEl('span',{className:'aw-avatar','aria-hidden':true},(user.username||'').slice(0,1).toUpperCase()),AWEl('span',null,AWEl('strong',null,user.username),AWEl('small',null,'ID: '+AWText(user.public_id))),AWEl('small',null,'⌄')))),
    AWEl('main',{className:'agent-main aw-main'},AWEl('div',{className:'aw-breadcrumb'},AWEl('button',{type:'button','aria-label':'Agents home',onClick:()=>navigate('agents')},'⌂'),AWEl('span',null,' / '+titles[view]+(currentAccount?' / '+currentAccount.username:''))),[error,resourceErrors.accounts,needsOperations&&resourceErrors.operations].filter(Boolean).map(message=>AWEl('p',{key:message,role:'alert',className:'aw-error'},message)),content),
    sheet?.kind==='deposit'&&AWEl(AWTransferToPlayer,{user,busy,action:run,onClose:close}),sheet?.kind==='player-withdraw'&&AWEl(SWStaffWithdrawal,{busy,action:run,onClose:close}),
    sheet&&!['deposit','player-withdraw'].includes(sheet.kind)&&AWEl(SWStaffSheet,{title:receipt?'Transfer Successful!':title,busy,onClose:close},
      receipt?AWEl(SRFields,{rows:[['Transaction ID',receipt.id||receipt.transfer_id],['Amount',AWMoney(receipt.amount)],['Recipient',receipt.recipient_name],['Currency','ETB']]}):AWEl(m.Fragment,null,
        sheet.kind==='balance'&&AWEl(q1,{user}),
        sheet.kind==='money'&&AWEl('div',{className:'aw-action-menu'},[['Deposit',()=>setSheet({kind:'deposit-target'})],['Withdraw',()=>setSheet({kind:'withdraw-target'})],...(owner?[['Pay Commission',()=>navigate('commission-plans')],['Give Credit',()=>navigate('credit-lines')]]:[])].map(([text,onClick])=>AWEl('button',{key:text,type:'button',onClick},text))),
        sheet.kind==='deposit-target'&&AWEl('div',{className:'aw-action-menu'},(owner||user.permissions?.deposit_agents===true)&&AWEl('button',{type:'button',onClick:()=>setSheet({kind:'agent-transfer'})},'To Agent'),AWEl('button',{type:'button',onClick:()=>setSheet({kind:'deposit'})},'To Player')),
        sheet.kind==='withdraw-target'&&AWEl('div',{className:'aw-action-menu'},(owner||user.permissions?.withdraw_agents)&&AWEl('button',{type:'button',onClick:()=>setSheet({kind:'agent-withdraw'})},'From Agent'),AWEl('button',{type:'button',onClick:()=>setSheet({kind:'player-withdraw'})},'From Player')),
        ['agent-transfer','agent-withdraw'].includes(sheet.kind)&&AWEl(am,{operation:sheet.kind==='agent-withdraw'?'withdraw':'deposit',targetRole:'agent',allowCreditLine:owner,user,busy,onCancel:close,notify:message=>setError(message),onTransfer:async values=>{const result=await run(()=>ie(sheet.kind==='agent-withdraw'?'agent-withdraw':'transfer',values));if(result)setReceipt(result);}}),
        sheet.kind==='menu'&&AWEl('div',{className:'aw-action-menu'},AWEl('strong',null,user.username),AWEl('small',null,'ID: '+AWText(user.public_id)),AWEl('button',{type:'button',onClick:()=>navigate('profile')},'Profile'),AWEl('button',{type:'button',onClick:()=>setSheet({kind:'balance'})},'Currency · ETB'),AWEl('button',{type:'button',onClick:()=>setSheet({kind:'notifications'})},'Notifications'),AWEl('button',{type:'button',onClick:()=>setSheet({kind:'language'})},'Language: English'),AWEl('button',{type:'button',onClick:logout},'Logout')),
        sheet.kind==='notifications'&&AWEl(x1,{action:run}),sheet.kind==='language'&&AWEl('div',{className:'aw-action-menu'},AWEl('button',{type:'button',onClick:close},'English ✓')),
        sheet.kind==='password'&&AWEl(Ct,{busy,button:'Change Password',onSubmit:async values=>{if(await run(()=>ie('password',values),'Password changed. Log in again.'))logout();}},AWEl(Ne,{label:'Current Password',name:'current',type:'password',required:true}),AWEl(Ne,{label:'New Password (12–128 characters)',name:'password',type:'password',minLength:12,maxLength:128,required:true})))),
    notice&&AWEl('div',{className:'toast',role:'status'},notice));
}

export function patchAgentWorkspace(source) {
  const marker='/*agent-workspace-20261208-r12*/';
  if(source.includes(marker))return source;
  if(!source.includes('/*superwin-staff-agent-20261206-r6*/'))throw Error('AGENT_WORKSPACE_BASE_CHANGED');
  const root='Re&&["agent","cashier"].includes(d?.role)?a.jsx(SWStaffApp,';
  if(source.split(root).length!==2)throw Error('AGENT_WORKSPACE_ROOT_CHANGED');
  source=source.replace(root,'Re&&["owner","agent","cashier"].includes(d?.role)&&(d?.role!=="owner"||!new URLSearchParams(location.search).has("owner-tools"))?a.jsx(SWStaffApp,');
  const withdrawalStart=source.indexOf('function SWStaffWithdrawal('),withdrawalEnd=source.indexOf('\nfunction ',withdrawalStart+20),withdrawal=source.slice(withdrawalStart,withdrawalEnd);
  if(withdrawalStart<0||!withdrawal.includes("title:'Transfer To Player'"))throw Error('AGENT_WORKSPACE_WITHDRAWAL_HEADING_CHANGED');
  // Preserve the reference Transfer To Player heading and original withdrawal contract.
  const start=source.indexOf('function SWStaffApp('),end=source.indexOf('\nfunction ',start+20);
  if(start<0||end<start)throw Error('AGENT_WORKSPACE_APP_CHANGED');
  source=source.slice(0,start)+'function SWStaffApp(props){return AWEl(AWApp,props);}\n'+source.slice(end);
  const functions=[AWEl,AWText,AWCompare,AWRows,AWCSV,AWPreferences,AWMoney,AWDisplayDate,AWColumn,AWSum,AWUseLoad,AWLoading,AWEmpty,AWTable,AWFilters,AWTransactionQuery,AWTransactionFilters,AWAccountWallet,AWAccounts,AWRecordDetail,AWTransferToPlayer,AWPayments,AWTransactions,AWReportRows,AWReports,AWBets,AWPaymentInfo,AWAccountAccess,AWAccount,AWProfile,AWRoute,AWApp];
  return source+'\n'+functions.map(fn=>fn.toString()).join('\n')+'\n'+marker;
}

