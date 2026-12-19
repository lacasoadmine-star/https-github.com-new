import {AWFinanceMoney,AWFinanceCards,AWBalanceSummary} from '../management-finance-20261214/ui.mjs';
import {AWDepositWallet,AWControlCenter} from '../enhancements-20261214/ui.mjs';
// ZPLAY dashboard presentation. Data and mutations retain the authenticated API.
import {playerSearchDataUri as AW_SEARCH_ARTWORK,noDataArtworkUri as AW_NODATA_ARTWORK} from './artwork.mjs';
import {liveReferenceLogoDataUri as AW_ZPLAY_LOGO,liveReferenceIcons as AW_NATIVE_ICONS} from './reference-assets.mjs';
import {AWPaymentConfigs,accountConfigLiveHelpers} from './account-config-live-helpers.mjs';
import {AWLogo,AWIcon,AWProfileMenu,AWNetwork} from './dashboard-shell.mjs';
import {AWLogin} from './login-presentation-helpers.mjs';
import {SWCanFund,SWFundingMessage,SWFundingAmount,SWOwnerFunding} from '../owner-funding/ui-patch.mjs';
import * as ownerControls from './owner-controls.mjs';
const {AWUseReportPage,AWOwnerOverview,AWOwnerAccess,AWOwnerAuditLog,AWOwnerPaymentDelegation,AWPaymentReviewDesk,AWOwnerControls,AWOwnerPermissions,AWOwnerAccounts,AWOwnerAccountMaintenance,AWOwnerAudit,AWOwnerGateway,AWOwnerDirectory,AWOwnerPlayerPayments,AWOwnerAgentTransfer}=ownerControls;
import * as productPresentation from './product-report-helpers.mjs';
import * as paymentPresentation from './payment-filter-helpers.mjs';
import * as livePermissions from './permissions-live-helpers.mjs';
import {AWAgentTier,AWCreateAgent,agentCreationCss} from './agent-creation-ui.mjs';
const {AWPermissionsLive}=livePermissions;
import {AWAccount,AWAccountPreview,accountPresentationHelpers} from './account-presentation-helpers.mjs';
const {AWProductReport,AWPerformanceDetail,AWCommissionDetail}=productPresentation;
const {AWPayments,AWPaymentRangePicker}=paymentPresentation;
export const WORKSPACE_REVISION = 'superwin-workspace-20261214-r4';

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
  return AWEl('div',{className:'aw-loading aw-loading-text',role:'status'},label+'…');
}

export function AWEmpty({message='No Data Found'}) {
  const search=message.startsWith('Enter player');
  return AWEl('div',{className:'aw-empty'+(search?' aw-search-empty':'')},search?AWEl('img',{className:'aw-empty-artwork',src:AW_SEARCH_ARTWORK,alt:'',width:420,height:412,draggable:false}):AWEl('img',{className:'aw-nodata-artwork',src:AW_NODATA_ARTWORK,alt:'',width:200,height:252,draggable:false}),!search&&AWEl('strong',null,'No Data'),AWEl('small',null,message));
}

export function AWPermissionGroups() {
  return ['Dashboard','Agents','Payments','Reports','Players','Bets','Bet Shops','Cashiers','Bet Shop Managers','Permissions'];
}

export function AWPermissionEntries(permissions,group) {
  // Keep the existing resource grouping and the server's boolean values. A
  // permission displayed in two resources still represents the same grant.
  const belongs=key=>group==='Agents'?/agent/.test(key):group==='Players'?/player/.test(key):group==='Payments'?/deposit|withdraw|payment/.test(key):group==='Reports'?/report|transaction|performance|commission/.test(key):group==='Bets'?/bet|casino/.test(key):group==='Bet Shops'?/shop/.test(key):group==='Cashiers'?/cashier/.test(key):group==='Permissions'?/permission/.test(key):group==='Dashboard'?/dashboard/.test(key):false;
  return Object.entries(permissions||{}).filter(([key,value])=>typeof value==='boolean'&&belongs(key));
}

export function AWPermissionIcon({group}) {
  const names={Dashboard:'dashboard',Agents:'agent',Payments:'payments',Reports:'report',Players:'player',Bets:'betslip','Bet Shops':'betshop',Cashiers:'cashier','Bet Shop Managers':'cashier',Permissions:'permission'};
  return AWEl(AWIcon,{name:names[group]||'permission',size:24,className:'aw-permission-icon'});
}

export function AWPermissions({user}) {
  const load=AWUseLoad('account-detail?id='+encodeURIComponent(user.id)),[resource,setResource]=m.useState('All');
  const groups=AWPermissionGroups(),permissions=load.data?.permissions||{};
  return AWEl('section',{className:'aw-permissions','aria-labelledby':'aw-permissions-title','aria-busy':load.loading},
    AWEl('header',{className:'aw-permissions-heading'},AWEl('h1',{id:'aw-permissions-title'},'Permissions')),
    AWEl('div',{className:'aw-permissions-filter'},AWEl('label',null,AWEl('span',{className:'aw-sr-only'},'Resources'),AWEl('select',{'aria-label':'Resources',value:resource,onChange:event=>setResource(event.target.value)},['All',...groups].map(group=>AWEl('option',{key:group,value:group},group))))),
    load.error&&AWEl('p',{role:'alert',className:'aw-error'},load.error),
    load.loading&&!load.data?AWEl(AWLoading,{label:'Loading permissions'}):load.data&&AWEl('div',{className:'aw-permission-list'},groups.filter(group=>resource==='All'||group===resource).map(group=>{
      const entries=AWPermissionEntries(permissions,group);
      return AWEl('details',{className:'aw-permission-group',key:group},
        AWEl('summary',null,AWEl('svg',{className:'aw-permission-chevron',viewBox:'0 0 20 20',width:16,height:16,fill:'none',stroke:'currentColor',strokeWidth:2.5,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},AWEl('path',{d:'m4 8 6 6 6-6'})),AWEl(AWPermissionIcon,{group}),AWEl('span',null,group)),
        AWEl('div',{className:'aw-permission-content'},entries.length?entries.map(([key,value])=>AWEl('div',{key,className:'aw-permission-entry'},
          AWEl('h2',null,key.replaceAll('_',' ').replace(/\b\w/g,char=>char.toUpperCase())),
          AWEl('p',{className:'aw-permission-state'+(value?' is-enabled':'')},AWEl('svg',{viewBox:'0 0 20 20',width:18,height:18,fill:'none',stroke:'currentColor',strokeWidth:2,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},AWEl('path',{d:value?'m4 10 4 4 8-8':'m5 5 10 10M15 5 5 15'})),value?'Enabled':'Not enabled')
        )):AWEl('p',{className:'aw-permission-empty'},'No permissions returned for this resource.'))
      );
    }))
  );
}

export function AWFilterCount(filters={}) {
  const selected=new Set();
  for(const [key,value] of Object.entries(filters)) {
    if(key==='include_related'){if(value===false)selected.add(key);continue;}
    if(value===undefined||value===null||value===''||value===false||(Array.isArray(value)&&!value.length))continue;
    selected.add(key==='from'||key==='to'?'date':key.replace(/_(from|to)$/,''));
  }
  return selected.size;
}

export function AWFilterButton({filters={},onClick,expanded=false}) {
  const count=AWFilterCount(filters);
  return AWEl('button',{type:'button',className:'aw-icon-button','aria-label':'Filters','aria-expanded':expanded,title:count?count+' active filters':'Filters',onClick},AWEl(AWIcon,{name:'filter',size:22}),count>0&&AWEl('span',{className:'aw-filter-badge','aria-label':count+' active filters'},count));
}

export function AWTable({name,columns,mobileColumns,compact=false,toolbarInPanel=true,toolbarExtra,searchPlaceholder='Username or Id',rows=[],query='',setQuery,onSearch,tools,beforeRows,afterToolbar,totals,totalsNote,expand,onOpen,onView,onRefresh,loading=false,error='',emptyMessage,pagination}) {
  const [localSort,setSort]=m.useState(null),[size,setSize]=m.useState(10),[page,setPage]=m.useState(1),[expanded,setExpanded]=m.useState(null),[showTotals,setTotals]=m.useState(false),[copyNotice,setCopyNotice]=m.useState(''),[mobileSearch,setMobileSearch]=m.useState(false),searchInput=m.useRef(null);
  const [hidden,setHidden]=m.useState(()=>{
    try {const value=JSON.parse(localStorage.getItem('superwin:agent:columns:'+name)||'[]');return new Set(Array.isArray(value)?value:[]);} catch {return new Set();}
  });
  const sort=pagination?.sort||localSort,shown=AWRows(rows,columns,pagination?'':query,pagination?null:sort),visible=columns.filter(column=>compact||column.required||!hidden.has(column.id)),rendered=columns.filter(column=>compact||column.required||!hidden.has(column.id)||mobileColumns?.includes(column.id));
  const rowCount=pagination?Number(pagination.total||0):shown.length,perPage=pagination?.size||size,pages=Math.max(1,Math.ceil(rowCount/perPage)),current=Math.min(pagination?.page||page,pages),start=(current-1)*perPage;
  const changePage=value=>pagination?pagination.onChange(value,perPage):setPage(value);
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
  const toolbar=!compact&&AWEl('div',{className:'aw-toolbar'},AWEl('h1',{className:'aw-mobile-title'},name),
      setQuery&&AWEl('label',{className:'aw-search'+(mobileSearch?' aw-search-open':'')},AWEl(AWIcon,{name:'search',size:19}),AWEl('input',{ref:searchInput,type:'search',value:query,placeholder:searchPlaceholder,'aria-label':'Search '+name,onChange:event=>setQuery(event.target.value),onKeyDown:event=>{if(onSearch&&event.key==='Enter'){event.preventDefault();onSearch();}}})),
      toolbarExtra&&AWEl('div',{className:'aw-toolbar-extra'},toolbarExtra),
      AWEl('div',{className:'aw-tools'},tools,setQuery&&AWEl('button',{type:'button',className:'aw-icon-button aw-mobile-search','aria-label':'Toggle search '+name,'aria-expanded':mobileSearch,onClick:()=>{setMobileSearch(value=>!value);if(!mobileSearch)requestAnimationFrame(()=>searchInput.current?.focus({preventScroll:true}));}},AWEl(AWIcon,{name:'search',size:19})),
        AWEl('details',{className:'aw-columns'},AWEl('summary',null,'Columns ',AWEl(AWIcon,{name:'down',size:18})),
          AWEl('div',{className:'aw-column-menu'},AWEl('button',{type:'button',onClick:()=>{const next=columns.some(column=>!column.required&&hidden.has(column.id))?new Set():new Set(columns.filter(column=>!column.required).map(column=>column.id));setHidden(next);try{localStorage.setItem('superwin:agent:columns:'+name,JSON.stringify([...next]));}catch{}},children:columns.some(column=>!column.required&&hidden.has(column.id))?'Select All':'Deselect All'}),
            columns.filter(column=>!column.required).map(column=>AWEl('label',{key:column.id},AWEl('input',{type:'checkbox',checked:!hidden.has(column.id),onChange:()=>toggleColumn(column.id)}),column.label)))),
        AWEl('button',{type:'button',className:'aw-text-button',onClick:exportRows,disabled:!shown.length,'aria-label':'Export '+name},'Export ↓'),
        onRefresh&&AWEl('button',{type:'button',className:'aw-icon-button',onClick:onRefresh,disabled:loading,'aria-label':'Refresh '+name},'↻')));
  return AWEl('section',{className:'aw-data'+(mobileColumns?' aw-mobile-summary':'')+(compact?' aw-compact':'')+(toolbarInPanel?' aw-toolbar-in-panel':' aw-toolbar-outside'),'aria-label':name,'aria-busy':loading},
    beforeRows&&AWEl('div',{className:'aw-before-rows'},beforeRows),
    error&&AWEl('p',{role:'alert',className:'aw-error'},error),
    !toolbarInPanel&&toolbar,
    AWEl('div',{className:'aw-panel'},toolbarInPanel&&toolbar,AWEl('div',{className:'aw-table-body'},afterToolbar,
      totals&&AWEl('section',{className:'aw-totals'},AWEl('button',{type:'button','aria-expanded':showTotals,onClick:()=>setTotals(!showTotals)},AWEl(AWIcon,{name:showTotals?'up':'down',size:22}),' Totals'),showTotals&&AWEl(SRFields,{grid:true,rows:totals(shown)}),showTotals&&totalsNote&&AWEl('p',{className:'aw-record-scope'},totalsNote)),
      loading&&!shown.length?AWEl(AWLoading,{}):shown.length?AWEl('div',{className:'aw-table-scroll',tabIndex:0,'aria-label':name+' table'},
        AWEl('table',{className:'aw-table'},AWEl('thead',null,AWEl('tr',null,
          expand&&AWEl('th',{scope:'col',className:'aw-expand-cell'},AWEl('span',{className:'aw-sr-only'},'Expand')),
          visible.map(column=>AWEl('th',{key:column.id,scope:'col',className:!compact&&hidden.has(column.id)&&!column.required?'aw-mobile-only':'','aria-sort':sort?.id===column.id?(sort.direction==='asc'?'ascending':'descending'):'none'},compact?column.label:AWEl('button',{type:'button',onClick:()=>{const next={id:column.id,direction:sort?.id===column.id&&sort.direction==='asc'?'desc':'asc'};if(pagination)pagination.onSort(next);else{setSort(next);setPage(1);}}},column.label,AWEl('span',{'aria-hidden':true},' ↕')))),
          (onOpen||onView)&&AWEl('th',{scope:'col',className:'aw-open-cell'},AWEl('span',{className:'aw-sr-only'},'Open')))),
        AWEl('tbody',null,(compact||pagination?shown:shown.slice(start,start+size)).map((row,index)=>{
          const key=String(row.id??row.public_id??row.game??row.day??index),open=expanded===key;
          return AWEl(m.Fragment,{key},AWEl('tr',null,
            expand&&AWEl('td',{className:'aw-expand-cell'},AWEl('button',{type:'button','aria-label':'Expand '+AWText(row.username||row.public_id||row.id),'aria-expanded':open,onClick:()=>setExpanded(open?null:key)},open?'⌃':'⌄')),
            rendered.map(column=>AWEl('td',{key:column.id,'data-label':column.label,'data-column':column.id,className:[column.className,mobileColumns&&!mobileColumns.includes(column.id)?'aw-desktop-only':'',!compact&&hidden.has(column.id)&&!column.required?'aw-mobile-only':''].filter(Boolean).join(' '),style:mobileColumns?.includes(column.id)?{'--aw-card-order':mobileColumns.indexOf(column.id)}:undefined},column.render?column.render(row):column.copy?AWEl('span',{className:'aw-id-value',title:AWText(column.value(row)),tabIndex:0},AWText(column.value(row))):AWText(column.value(row)),column.copy&&column.value(row)!=null&&AWEl('button',{type:'button',className:'aw-copy','aria-label':'Copy '+column.label,onClick:()=>void copy(column.value(row))},'⧉'))),
            (onOpen||onView)&&AWEl('td',{className:'aw-open-cell'},onOpen&&AWEl('button',{type:'button','aria-label':'Open '+AWText(row.username||row.game||row.public_id||row.id),onClick:()=>onOpen(row)},AWEl(AWIcon,{name:onView?'edit':'eye',size:22})),onView&&AWEl('button',{type:'button',className:'aw-view-record','aria-label':'View '+AWText(row.username||row.public_id||row.id),onClick:()=>onView(row)},AWEl(AWIcon,{name:'eye',size:22})))),
            open&&AWEl('tr',{className:'aw-expanded'},AWEl('td',{colSpan:visible.length+(expand?1:0)+((onOpen||onView)?1:0)},expand(row))));
        })))):error?null:AWEl(AWEmpty,{message:emptyMessage}),
      !compact&&rowCount>10&&AWEl('div',{className:'aw-pagination'},AWEl('span',null,(start+1)+' - '+Math.min(start+perPage,rowCount)+' of '+rowCount),
        AWEl('button',{type:'button',disabled:current===1,'aria-label':'Previous Page',onClick:()=>changePage(current-1)},'‹'),
        AWEl('label',null,'Page ',AWEl('input',{type:'number',min:1,max:pages,value:current,'aria-label':'Page number',onChange:event=>changePage(Math.max(1,Math.min(pages,Number(event.target.value)||1)))}),' / '+pages),
        AWEl('button',{type:'button',disabled:current===pages,'aria-label':'Next Page',onClick:()=>changePage(current+1)},'›'),
        AWEl('select',{'aria-label':'Page Size',value:perPage,onChange:event=>pagination?pagination.onChange(1,Number(event.target.value)):setSize(Number(event.target.value))},[10,25,50,100].map(value=>AWEl('option',{key:value,value},value+' / page')))))),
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
  const load=AWUseLoad('management-finance?account_id='+encodeURIComponent(account.id)),wallet=load.data?.accounts?.find(row=>row.id===account.id);
  return load.error?AWEl('p',{role:'alert'},load.error):!wallet?AWEl(AWLoading,{label:'Loading wallet'}):AWEl('section',{'aria-label':'Account balance, credit and commission'},AWEl(AWFinanceCards,{wallet}));
}

export function AWPlayerPaymentAllowed(user,operation) {
  if(!['deposit','withdraw'].includes(operation))return false;
  if(!['owner','agent','cashier'].includes(user?.role)||user.status&&user.status!=='active')return false;
  if(user.role==='owner')return true;
  const keys=operation==='deposit'?['deposit_players','deposits']:operation==='withdraw'?['withdraw_players','withdrawals']:[];
  const grants=keys.map(key=>user.permissions?.[key]);
  return !grants.includes(false)&&grants.includes(true);
}

export function AWAccounts({accounts,user,kind,open,onRefresh,loading,error,onDeposit,onWithdraw}) {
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
    ...(!players?[AWColumn('level','Agent Level',row=>row.tier?AWAgentTier(row.tier):row.level??row.agent_level)]:[]),AWColumn('parent','Belongs To',row=>byId.get(String(row.parent_id))?.username||row.parent_username),AWColumn('country','Country',row=>row.country),
    AWColumn('status','Status',row=>row.status,{render:row=>AWEl('span',{className:'aw-state '+(row.status==='active'?'active':'')},row.status==='active'?'Active':AWText(row.status))}),AWColumn('currency','Currencies',()=> 'ETB'),
    ...(!players?[AWColumn('agents','Sub Agents',row=>row.subagents??accounts.filter(child=>String(child.parent_id)===String(row.id)&&['agent','cashier'].includes(child.role)).length),AWColumn('players','Players',row=>row.players??accounts.filter(child=>String(child.parent_id)===String(row.id)&&child.role==='player').length)]:[]),
    AWColumn('registration','Registration Date',row=>AWDisplayDate(row.created_at),{sortValue:row=>row.created_at}),AWColumn('login','Last Login Date',row=>AWDisplayDate(row.last_login||row.last_login_at)),AWColumn('label','Label',row=>row.label)];
  const searched=Boolean(query.trim()||Object.values(filters).some(Boolean));
  return AWEl(m.Fragment,null,AWEl(AWTable,{key:kind,name:players?'Players':'Agents',toolbarInPanel:false,columns,mobileColumns:players?undefined:['username','registration','country','currency','status'],rows:players&&!searched?[]:records,query,setQuery:changeQuery,onSearch:players?find:undefined,loading:loading||finding,error:lookupError||error,onRefresh,onOpen:open,onView:setPreview,expand:row=>AWEl(AWAccountWallet,{account:row}),
    totals:players?undefined:rows=>[['Accounts',rows.length],['Currency','ETB']],emptyMessage:players&&!searched?'Enter player username/ID or use the filter in order to find player':'No Data Found',
    toolbarExtra:players&&(onDeposit&&AWPlayerPaymentAllowed(user,'deposit')||onWithdraw&&AWPlayerPaymentAllowed(user,'withdraw'))&&AWEl('div',{className:'aw-player-actions','aria-label':'Player payments'},
      onDeposit&&AWPlayerPaymentAllowed(user,'deposit')&&AWEl('button',{type:'button',className:'aw-player-deposit',onClick:onDeposit},'Deposit'),
      onWithdraw&&AWPlayerPaymentAllowed(user,'withdraw')&&AWEl('button',{type:'button',className:'aw-player-withdraw',onClick:onWithdraw},'Withdrawal')),
    tools:AWEl(m.Fragment,null,players&&AWEl('button',{type:'button',className:'aw-select-player','aria-label':'Select Player',onClick:()=>setFilter(true)},'Select'),players&&AWEl('button',{type:'button',className:'aw-text-button','aria-label':'Find Player',disabled:finding||!query.trim(),onClick:find},'Find'),AWEl(AWFilterButton,{filters,expanded:showFilter,onClick:()=>setFilter(true)}))}),
    preview&&AWEl(AWAccountPreview,{columns,row:preview,onClose:()=>setPreview(null)}),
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
      if(row.role!=='player'||row.status!=='active')throw Error('Select an active player.');
      if(request===sequence.current){setTarget(row);setKey(crypto.randomUUID());}
    }catch(value){if(request===sequence.current)setError(value.message);}
    finally{if(request===sequence.current)setFinding(false);}
  }
  return AWEl(SWStaffSheet,{title:receipt?'Transfer Successful!':'Transfer To Player',onClose,busy:busy||finding},
    error&&AWEl('p',{role:'alert',className:'sw-staff-error'},error),
    receipt?AWEl(m.Fragment,null,AWEl(SRFields,{rows:[['Player ID',target.public_id],['Player Username',target.username],['Currency','ETB'],['Amount',AWMoney(receipt.amount)],['Transaction ID',receipt.id||receipt.transfer_id],['Transaction State',receipt.status?SRState(receipt.status):'—']]}),AWEl('div',{className:'sw-staff-footer'},AWEl('button',{type:'button',className:'teal',onClick:onClose},'Close'))):
    target?AWEl(Ct,{busy,button:'Transfer',onSubmit:async values=>{const result=await action(()=>ie('transfer',{...values,recipient:String(target.public_id),key}));if(result)setReceipt(result);}},
      AWEl('button',{type:'button',className:'sw-staff-back',onClick:()=>{setTarget(null);setKey(crypto.randomUUID());}},'‹ Back'),
      AWEl('section',{className:'aw-transfer-target'},AWEl('header',null,AWEl('span',{className:'aw-avatar'},AWEl(AWIcon,{name:'agent',size:18})),AWEl('strong',null,target.username)),AWEl(SRFields,{grid:true,rows:[['Username',target.username],['Currency','ETB']]}),AWEl('span',{className:'aw-sr-only'},'Player ID '+target.public_id)),
      AWEl(Ne,{label:'Amount *',name:'amount',type:'number',min:'0.01',step:'0.01',required:true,placeholder:'Enter Amount'}),
      AWEl(Ne,{label:'Notes'},AWEl('textarea',{name:'notes',placeholder:'Enter Notes'})),AWEl('input',{type:'hidden',name:'funding',value:'balance'}),
      AWEl('button',{type:'button',className:'cancel-link',onClick:onClose},'Cancel')):
    AWEl(Ct,{button:'Find',busy:finding,onSubmit:find},
      AWEl(Ne,{label:'Find By'},AWEl('select',{'aria-label':'Find By',value:findBy,onChange:event=>{setFindBy(event.target.value);resetQuery('');}},['Player ID','Username','Email','Phone Number'].map(value=>AWEl('option',{key:value,value},value)))),
      AWEl(Ne,{label:findBy+' *'},AWEl('input',{type:findBy==='Email'?'email':'text',inputMode:findBy==='Player ID'?'numeric':findBy==='Phone Number'?'tel':'text',value:query,onChange:event=>resetQuery(event.target.value),autoComplete:'off',placeholder:'Enter '+findBy,maxLength:100,required:true})),
      AWEl('button',{type:'button',className:'cancel-link',onClick:onClose},'Cancel')));
}

export function AWTransactions({user}) {
  const [filters,setFilters]=m.useState({kinds:[],include_related:true}),[showFilter,setFilter]=m.useState(false),[showDate,setDate]=m.useState(false),[query,setQuery]=m.useState(''),[selected,setSelected]=m.useState(null);
  const params=AWTransactionQuery(filters);
  const paged=AWUseReportPage((user.role==='owner'?'owner/transactions?':'management-finance?report=transactions&')+params+'&q='+encodeURIComponent(query)),load=paged,options=AWUseLoad('report-options'),dateAnchor=m.useRef(null);
  const columns=[AWColumn('group','Transaction Group Id',row=>row.group_id,{required:true,copy:true}),AWColumn('date','Date',row=>AWDisplayDate(row.created_at),{sortValue:row=>row.created_at}),
    AWColumn('amount','Amount (Br)',row=>AWMoney(row.amount),{sortValue:row=>row.amount}),AWColumn('type','Transaction Type',row=>row.kind==='agent_transfer'?'Deposit From Balance':(options.data?.kinds||[]).find(option=>option.id===row.kind)?.label||SRTransactionLabel(row)),
    AWColumn('participants','Participants',row=>row.participant_count,{render:row=>AWEl('button',{type:'button',className:'aw-participants',onClick:()=>setSelected(row.id)},row.participant_count!=null?row.participant_count+' Participants':'Participants')})];
  return AWEl(m.Fragment,null,AWEl(AWTable,{name:'User Transactions',toolbarInPanel:false,searchPlaceholder:'Transaction Group Id',columns,mobileColumns:['group','date','amount','type','participants'],pagination:paged.pagination,rows:load.data?.rows||[],query,setQuery,onRefresh:load.reload,loading:load.loading,error:load.error,onOpen:row=>setSelected(row.id),
    afterToolbar:AWEl('div',{ref:dateAnchor},AWEl(SRRange,{from:filters.from?.replace('T',' '),to:filters.to?.replace('T',' '),onClick:()=>setDate(true)})),
    totals:()=>[['Currency','ETB'],['Total Deposit',AWMoney(load.data?.totals?.deposit_amount)],['Total Withdrawals',AWMoney(load.data?.totals?.withdrawal_amount)]],tools:AWEl(AWFilterButton,{filters,expanded:showFilter,onClick:()=>setFilter(true)})}),
    showFilter&&AWEl(AWTransactionFilters,{value:filters,options:options.data,onApply:setFilters,onClose:()=>setFilter(false)}),
    showDate&&AWEl(AWPaymentRangePicker,{title:'Date range',anchorRef:dateAnchor,from:filters.from,to:filters.to,onApply:values=>setFilters(previous=>({...previous,...values})),onClose:()=>setDate(false)}),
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
  const [scope,setScope]=m.useState('agents'),[query,setQuery]=m.useState(''),[filters,setFilters]=m.useState({}),[showFilter,setFilter]=m.useState(false),[selected,setSelected]=m.useState(null),[commissionView,setCommissionView]=m.useState('calculations');
  const commission=type==='commissions',product=type==='product',title=commission?'Commission Calculations':product?'Product Report':'Performance Report';
  const load=AWUseLoad(commission?'agent-operations':null),network=AWUseLoad(commission&&commissionView==='network'?'control-center?section=commissions':null),report=AWReportRows(accounts,operations,filters),complete=user.role==='owner'&&!commission&&!product,paged=AWUseReportPage(complete?'owner/performance?'+new URLSearchParams({...filters,scope,q:query}):null);
  const rows=(complete?paged.data?.rows:commission?load.data?.daily:product?report.items:report[scope])||[];
  const records=rows.filter(row=>!commission||SRMatches({...row,created_at:row.day},'',filters.from,filters.to));
  const columns=commission?[
    AWColumn('id','Calculation ID',row=>row.calculation_id||row.id,{required:true,copy:true}),AWColumn('name','Commission Name',row=>row.name||row.commission_name),AWColumn('from','From',row=>row.from||row.day),AWColumn('to','To',row=>row.to||row.day),
    AWColumn('source','Source',row=>row.source),AWColumn('sourceAmount','Source Amount',row=>AWMoney(BigInt(row.deposit_minor||0)+BigInt(row.withdrawal_minor||0))),
    AWColumn('calculated','Calculated Amount',row=>AWMoney(row.earned_minor),{sortValue:row=>row.earned_minor}),AWColumn('currency','Currency',()=> 'ETB'),AWColumn('agent','Agent Username',row=>row.username),AWColumn('pending','Pending Amount',row=>AWMoney(row.pending_minor)),AWColumn('paid','Paid Amount',row=>AWMoney(row.paid_minor))
  ]:product?[
    AWColumn('product','Product',row=>row.game,{required:true}),AWColumn('players','Players',row=>row.players),AWColumn('count','Bet Count',row=>row.bet_count),
    AWColumn('bets','Bets',row=>AWMoney(row.bets),{sortValue:row=>row.bets}),AWColumn('returns','Returns',row=>AWMoney(row.returns),{sortValue:row=>row.returns}),AWColumn('ggr','GGR',row=>AWMoney(row.ggr),{sortValue:row=>row.ggr}),AWColumn('currency','Currency',()=> 'ETB')
  ]:[
    AWColumn('id',scope==='agents'?'Agent ID':'Player ID',row=>row.public_id,{required:true,copy:true}),AWColumn('username',scope==='agents'?'Agent Username':'Player Username',row=>row.username,{required:true}),AWColumn('level','Agent Level',row=>row.level??row.agent_level),AWColumn('registration','Registration Date',row=>AWDisplayDate(row.created_at)),
    AWColumn('signups','Player Signups',row=>row.signups),AWColumn('ftd','FTD Count',row=>row.ftd_count),AWColumn('deposits','Deposit Count',row=>row.deposit_count),AWColumn('withdrawals','Withdraw Count',row=>row.withdrawal_count),
    AWColumn('depositAmount','Deposit Amount',row=>AWMoney(row.deposit_amount),{sortValue:row=>row.deposit_amount}),AWColumn('withdrawalAmount','Withdrawal Amount',row=>AWMoney(row.withdrawal_amount),{sortValue:row=>row.withdrawal_amount})
  ];
  if(commission&&commissionView==='network')return AWEl(m.Fragment,null,AWEl(SRTabs,{label:'Commission view',items:[['calculations','Calculations'],['network','My network']],value:commissionView,onChange:setCommissionView}),AWEl(AWTable,{name:'Network commissions',columns:[AWColumn('agent','Agent',r=>r.username,{required:true}),AWColumn('id','Agent ID',r=>r.public_id,{copy:true}),AWColumn('earned','Earned commission',r=>AWMoney(r.earned_minor)),AWColumn('pending','Pending commission',r=>AWMoney(r.pending_minor)),AWColumn('paid','Paid commission',r=>AWMoney(r.paid_minor)),AWColumn('currency','Currency',()=> 'ETB')],rows:network.data?.commissions||[],query,setQuery,loading:network.loading,error:network.error,onRefresh:network.reload}));
  return AWEl(m.Fragment,null,commission&&AWEl(SRTabs,{label:'Commission view',items:[['calculations','Calculations'],['network','My network']],value:commissionView,onChange:setCommissionView}),!commission&&!product&&AWEl(SRTabs,{label:'Account type',items:[['agents','Agent'],['players','Player']],value:scope,onChange:value=>{setScope(value);setQuery('');}}),
    AWEl(AWTable,{key:title+scope,name:title,toolbarInPanel:!commission,searchPlaceholder:commission?'Commission Plan Name or ID':product?'Product':(scope==='agents'?'Agent':'Player')+' Username or ID',columns,mobileColumns:commission?['name','id','source','sourceAmount','calculated','currency']:['id','username','signups','ftd'],rows:records,query,setQuery,pagination:complete?paged.pagination:undefined,loading:complete?paged.loading:commission?load.loading:loading,error:complete?paged.error:load.error,onRefresh:complete?paged.reload:commission?load.reload:onRefresh,onOpen:setSelected,
      totalsNote:complete?'Completed payments for the selected period. Pending and rejected requests are excluded.':!commission?'Totals cover available records. Unavailable values are shown as —.':undefined,
      totals:items=>complete?[['Currency','ETB'],['Player Signups',paged.data?.totals?.signups],['Deposit Count',paged.data?.totals?.deposit_count],['Deposit Amount',AWMoney(paged.data?.totals?.deposit_amount)],['Withdraw Count',paged.data?.totals?.withdrawal_count],['Withdrawal Amount',AWMoney(paged.data?.totals?.withdrawal_amount)]]:commission?[['Calculations',items.length],['Calculated Amount',AWMoney(AWSum(items,'earned_minor'))]]:product?[['Products',items.length],['Bets',AWMoney(AWSum(items,'bets'))],['Returns',AWMoney(AWSum(items,'returns'))],['GGR',AWMoney(AWSum(items,'ggr'))]]:[['Accounts',items.length],['Deposit Amount',AWMoney(AWSum(items,'deposit_amount'))],['Withdrawal Amount',AWMoney(AWSum(items,'withdrawal_amount'))]],
      tools:AWEl(AWFilterButton,{filters,expanded:showFilter,onClick:()=>setFilter(true)})}),
    showFilter&&AWEl(AWFilters,{value:filters,onApply:setFilters,onClose:()=>setFilter(false),fields:[{id:'from',label:'From · Addis Ababa',type:'date'},{id:'to',label:'To · Addis Ababa',type:'date'}]}),
    selected&&AWEl(commission?AWCommissionDetail:AWPerformanceDetail,{row:{currency:user.currency||'ETB',...selected},scope,onClose:()=>setSelected(null)}));
}

export function AWBets({rows=[],history=false,loading=false,error}) {
  const [tab,setTab]=m.useState('casino'),[query,setQuery]=m.useState(''),[filters,setFilters]=m.useState({}),[showFilter,setFilter]=m.useState(false),[selected,setSelected]=m.useState(null);
  const records=rows.filter(row=>(['sport','sports'].includes(row.product)?'sport':'casino')===tab&&SRMatches(row,'',filters.from,filters.to));
  const columns=[AWColumn('id','Bet ID',row=>row.id,{required:true,copy:true}),AWColumn('username','Player Username',row=>row.username,{required:true}),AWColumn('playerId','Player ID',row=>row.public_id),AWColumn('game','Game',row=>row.game),AWColumn('date','Bet Time',row=>AWDisplayDate(row.created_at)),
    AWColumn('bet','Amount',row=>AWMoney(row.bet),{sortValue:row=>row.bet}),AWColumn('payout','Win Amount',row=>AWMoney(row.payout),{sortValue:row=>row.payout}),AWColumn('currency','Currency',()=> 'ETB'),AWColumn('state','State',row=>row.status||row.state),AWColumn('round','Round ID',row=>row.round_id,{copy:true}),AWColumn('provider','Provider',row=>row.provider)];
  return AWEl(m.Fragment,null,AWEl(SRTabs,{label:'Bet type',items:[['casino',history?'Casino Bets (Aggregated)':'Casino Bets'],['sport','Sport Bets']],value:tab,onChange:setTab}),
    AWEl(AWTable,{name:history?'Bet History':'Real Time Bets',searchPlaceholder:'Player Username or ID',columns,rows:history||query.trim()?records:[],query,setQuery,loading:loading&&(history||Boolean(query.trim())),error,onOpen:setSelected,emptyMessage:history?'No Data Found':'Enter player username/ID in order to find bets.',totalsNote:'Latest available records. Official provider rounds marked observed can still receive settlement or rollback.',
      totals:history?items=>[['Currency','ETB'],['Bets',items.length],['Amount',AWMoney(AWSum(items,'bet'))],['Win Amount',AWMoney(AWSum(items,'payout'))],['GGR',AWMoney(AWSum(items,'bet')-AWSum(items,'payout'))]]:undefined,
      tools:AWEl(AWFilterButton,{filters,expanded:showFilter,onClick:()=>setFilter(true)})}),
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
    data&&tab==='Configs'&&AWEl(AWPaymentConfigs,{data}),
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

export function AWProfile({user,onPassword}) {
  const [tab,setTab]=m.useState('General'),[settings,setSettings]=m.useState(()=>{try{return JSON.parse(localStorage.getItem('superwin:agent:format')||'{}');}catch{return {};}}),[saved,setSaved]=m.useState(false);
  const [copyNotice,setCopyNotice]=m.useState('');
  const agent=user.role==='agent';
  const deviceZone=agent?Intl.DateTimeFormat().resolvedOptions().timeZone:null;
  const options=[['timeZone','Time Zone',[['Africa/Addis_Ababa','Addis Ababa (GMT+3)'],['UTC','UTC']]],['numberFormat','Number Format',[['space','1 234.50'],['comma','1,234.50']]],['timeFormat','Time Format',[['24','24-Hour Time'],['12','12-Hour Time AM/PM']]],['dateFormat','Date Format',[['iso','YYYY-MM-DD'],['day','DD/MM/YYYY']]]];
  const personal=[['ID',user.public_id],['Username',user.username],['Email',user.email],['First Name',user.first_name||user.name?.split(' ')[0]],['Last Name',user.last_name],['Tel',user.phone],['Address',user.address]];
  if(agent){
    const today=new Date();
    const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Africa/Addis_Ababa',year:'numeric',month:'2-digit',day:'2-digit'}).format(today);
    options[0]=['timeZone','Time Zone *',[[deviceZone,'Auto Detect'],...options[0][2].filter(([name])=>name!==deviceZone)]];
    options[1][2]=[['space','1 234.5'],['comma','1,234.5']];
    options[3][2]=[['iso',date],['day',date.split('-').reverse().join('/')]];
  }
  const stored=AWPreferences();
  const canSave=!agent||options.some(([key,,values])=>(settings[key]||values[0][0])!==(stored[key]||values[0][0]));
  function change(key,value){setSettings(previous=>({...previous,[key]:value}));setSaved(false);}
  async function copyId(){
    try{await navigator.clipboard.writeText(String(user.public_id));setCopyNotice('Copied');}
    catch{setCopyNotice('Select the identifier to copy it.');}
  }
  return AWEl('section',{className:'aw-profile'+(agent?' aw-agent-profile':'')},agent&&AWEl('h1',null,'Profile'),
    AWEl(SRTabs,{label:'Profile settings',items:[['General','General'],['Format Settings','Format Settings']],value:tab,onChange:setTab}),
    tab==='General'?AWEl(m.Fragment,null,
      agent&&AWEl('div',{className:'aw-profile-portrait'},AWEl('svg',{viewBox:'0 0 160 160',width:160,height:160,'aria-hidden':true},
        AWEl('circle',{cx:80,cy:80,r:80,fill:'currentColor'}),AWEl('circle',{cx:80,cy:46,r:31,fill:'#fff'}),
        AWEl('path',{d:'M26 108c6-14 17-23 30-25 6 4 15 9 24 9s18-5 24-9c13 2 24 11 30 25-12 20-33 31-54 31s-42-11-54-31Z',fill:'#fff'})),
        AWEl('button',{type:'button',onClick:onPassword},'Change Password')),
      AWEl('div',{className:'aw-general'},AWEl('h3',null,'Personal Information'),
        agent&&AWEl('button',{type:'button',className:'aw-profile-id','aria-label':'Copy account ID',disabled:user.public_id==null,onClick:copyId},'ID: '+AWText(user.public_id),AWEl(AWIcon,{name:'copy',size:20})),
        (agent?personal.slice(1):personal).map(([label,value])=>AWEl('label',{key:label},agent&&label==='First Name'?'First Name *':label,
          AWEl('input',{value:AWText(value),disabled:true,readOnly:true}))),copyNotice&&AWEl('p',{role:'status'},copyNotice))):
      AWEl('form',{className:'aw-filter-form',onSubmit:event=>{event.preventDefault();if(!canSave)return;try{localStorage.setItem('superwin:agent:format',JSON.stringify(agent?{timeZone:deviceZone,...settings}:settings));setSaved(true);window.dispatchEvent(new Event('superwin-agent-format'));}catch{setSaved(false);}}},
        options.map(([key,label,values])=>agent&&key==='timeFormat'?AWEl('fieldset',{key,className:'aw-profile-time'},AWEl('legend',null,label),
          values.map(([value,text])=>AWEl('label',{key:value},AWEl('input',{type:'radio',name:key,checked:(settings[key]||values[0][0])===value,onChange:()=>change(key,value)}),text))):
          AWEl('label',{key},label,AWEl('select',{value:settings[key]||values[0][0],onChange:event=>change(key,event.target.value)},values.map(([value,text])=>AWEl('option',{key:value,value},text))))),
        agent?AWEl('footer',null,AWEl('button',{className:'teal',type:'submit',disabled:!canSave},'Save')):AWEl('button',{className:'teal',type:'submit',disabled:!canSave},'Save'),
        saved&&AWEl('p',{role:'status',className:agent?'aw-sr-only':undefined},'Format settings saved on this device.')));
}

export function AWCreatePlayer({busy,action,onClose}){
 const [error,setError]=m.useState(''),[pending,setPending]=m.useState(false),lock=m.useRef(false);
 const [revealed,setRevealed]=m.useState({});
 async function submit(values){
  if(lock.current)return;
  if(values.password!==values.password_repeat){setError('Passwords do not match.');return;}
  if(!values.username.trim()||!values.phone.trim()){setError('Enter a username and telephone number.');return;}
  lock.current=true;
  setPending(true);
  setError('');
  try{
   const username=values.username.trim();
   const created=await action(()=>ie('users',{username,name:username,phone:values.phone.trim(),password:values.password,role:'player'}),'Account created');
   if(created)onClose();
  }catch(value){setError(value.message||'The player account could not be created.');}
  finally{lock.current=false;setPending(false);}
 }
 function passwordField(name,label){
  return AWEl('label',{key:name,className:'field'},AWEl('span',null,label+' *'),AWEl('span',{className:'aw-password-field'},
   AWEl('input',{name,type:revealed[name]?'text':'password',required:true,minLength:8,maxLength:128,
    placeholder:'Enter '+label,autoComplete:'new-password'}),
   AWEl('button',{type:'button','aria-label':(revealed[name]?'Hide ':'Show ')+label.toLowerCase(),'aria-pressed':Boolean(revealed[name]),
    onClick:()=>setRevealed(current=>({...current,[name]:!current[name]}))},AWEl(AWIcon,{name:'eye',size:18}))));
 }
 return AWEl(Ct,{busy:busy||pending,button:'Create',onSubmit:submit},
  AWEl('div',{className:'aw-create-player'},
  AWEl(Ne,{label:'Username *',name:'username',placeholder:'Enter Username',required:true,autoComplete:'off'}),
  AWEl(Ne,{label:'Tel *',name:'phone',type:'tel',placeholder:'Enter Tel',required:true,autoComplete:'off'}),
  passwordField('password','Password'),passwordField('password_repeat','Confirm Password'),
  error&&AWEl('p',{role:'alert'},error)),
  AWEl('button',{type:'button',className:'cancel-link',disabled:busy||pending,onClick:onClose},'Cancel'));
}

export function AWRoute(hash) {
  const params=new URLSearchParams(String(hash||'').replace(/^#/,'')),known=['agent-wallet-deposit','agents','players','permissions','network','requests','history','transactions','commissions','performance','product','real-time-bets','bet-history','profile','credit-lines','commission-plans','owner-overview','owner-activity','payment-reviews','owner-center','owner-audit','owner-gateway','owner-funding','owner-permissions','owner-accounts','owner-payments','owner-shops','owner-sessions','owner-telegram'];
  return {view:known.includes(params.get('page'))?params.get('page'):'agents',account:/^\d{1,20}$/.test(params.get('account')||'')?params.get('account'):''};
}

export function AWApp({user,busy,action,logout,notice}) {
  const [route,setRoute]=m.useState(()=>AWRoute(location.hash)),[wide,setWide]=m.useState(false),[expanded,setExpanded]=m.useState({system:true,payments:false,reports:false,bets:false}),[sheet,setSheet]=m.useState(null),[accounts,setAccounts]=m.useState([]),[operations,setOperations]=m.useState({deposits:[],withdrawals:[],rounds:[]}),[error,setError]=m.useState(''),[loading,setLoading]=m.useState(true),[operationsLoading,setOperationsLoading]=m.useState(true),[resourceErrors,setResourceErrors]=m.useState({}),[detail,setDetail]=m.useState(null),[receipt,setReceipt]=m.useState(null),[formatRevision,setFormatRevision]=m.useState(0),generation=m.useRef(0),refreshPending=m.useRef({});
  m.useEffect(()=>{const change=()=>setFormatRevision(value=>value+1);window.addEventListener('superwin-agent-format',change);return()=>window.removeEventListener('superwin-agent-format',change);},[]);
  const creation=AWUseLoad('agent-creation'),[creating,setCreating]=m.useState(false);
  const tierById=new Map((creation.data?.agent_tiers||[]).map(row=>[row.id,row.tier]));
  const owner=user.role==='owner',all=(accounts.some(row=>row.id===user.id)?accounts:[user,...accounts]).map(row=>tierById.has(row.id)?{...row,tier:tierById.get(row.id)}:row),view=route.view;
  const needsOperations=!route.account&&(owner?['product','real-time-bets','bet-history']:['history','requests','performance','product','real-time-bets','bet-history']).includes(view);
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
    const [original,history]=await Promise.all([ie('operations'),ie(owner?'owner/payment-history':'agent-payment-history')]);
    return {...original,deposits:[...(history.deposits||[]),...(original.deposits||[]).filter(row=>row.method!=='agent')],withdrawals:[...(history.withdrawals||[]),...(original.withdrawals||[]).filter(row=>row.method!=='agent')]};
  },value=>setOperations(value||{deposits:[],withdrawals:[],rounds:[]}),setOperationsLoading);
  const refresh=()=>Promise.all([refreshAccounts(),...(needsOperations?[refreshOperations()]:[])]);
  m.useEffect(()=>{void refreshAccounts();return()=>{generation.current++;};},[user.id]);
  m.useEffect(()=>{if(needsOperations)void refreshOperations();},[user.id,needsOperations]);
  m.useEffect(()=>{const timer=setInterval(()=>{if(!document.hidden&&!busy)void refresh();},60000);return()=>clearInterval(timer);},[user.id,busy,needsOperations]);
  m.useEffect(()=>{const onBack=()=>{setRoute(AWRoute(location.hash));setSheet(null);setDetail(null);};window.addEventListener('popstate',onBack);window.addEventListener('hashchange',onBack);return()=>{window.removeEventListener('popstate',onBack);window.removeEventListener('hashchange',onBack);};},[]);
  const titles={'agent-wallet-deposit':'Deposit Agent Wallet',agents:'Agents',players:'Players',permissions:'Permissions',network:'Network Overview',requests:'Payment Requests',history:'History',transactions:'User Transactions',commissions:'Commission Calculations',performance:'Performance Report',product:'Product Report','real-time-bets':'Real Time Bets','bet-history':'Bet History',profile:'Profile','credit-lines':'Give Credit','commission-plans':'Commission Plans','owner-overview':'Owner Overview','owner-activity':'Management History','payment-reviews':'Payment Reviews','owner-center':'System Management','owner-audit':'Provider Rounds','owner-gateway':'Telebirr / CBE','owner-funding':'Admin Credit','owner-permissions':'Permissions Management','owner-accounts':'Accounts','owner-payments':'Payment Settings','owner-shops':'Bet Shops','owner-sessions':'Sessions','owner-telegram':'Telegram Bot'};
  m.useEffect(()=>{document.title='Superwin Agent System';},[view]);
  const globalAccount=AWUseLoad(owner&&route.account?'owner/directory?q='+encodeURIComponent(route.account):null);
  const currentAccount=detail||(route.account?(globalAccount.data?.accounts||all).find(row=>String(row.public_id)===route.account):null);
  function navigate(next,account=null) {
    const params=new URLSearchParams({page:next});if(account)params.set('account',String(account.public_id));
    history.pushState(null,'','#'+params);setRoute({view:next,account:account?String(account.public_id):''});setDetail(account);setSheet(null);setReceipt(null);if(innerWidth<700)setWide(false);window.scrollTo(0,0);
  }
  const openAccount=account=>navigate(view,account);
  const run=async(fn,message)=>{const result=await action(fn,message);if(result)await refresh();return result;};
  const open=(kind,options={})=>{if(kind==='player-info'){const account=all.find(row=>row.id===options.id);if(account)openAccount(account);else if(owner)void ie('owner/directory?role=player&user_id='+encodeURIComponent(options.id)).then(r=>{const found=r.accounts.find(a=>a.id===options.id);if(found)openAccount(found);else setError('Find this Player in All Players using the Player ID.');}).catch(e=>setError(e.message));else setError('Find this Player using the Player search.');}else setSheet({kind,...options});};
  const groups=[['system','Agent System','agent',[['agents','Agents'],['permissions','Permissions'],['network','Network Overview']]],['payments','Payments','wallet',[['requests','Payment Requests'],['history','History'],['payment-reviews','Payment Reviews']]],['reports','Reports','file',[['transactions','User Transactions'],['commissions','Commission Calculations'],['performance','Performance Report'],['product','Product Report']]],['bets','Bets','file',[['real-time-bets','Real Time Bets'],['bet-history','Bet History']]]];
  let content;
  if(view.startsWith('owner-')&&!owner)content=AWEl('p',{className:'aw-owner-locked',role:'status'},'Owner access required.');
  else if(view==='agent-wallet-deposit'&&user.role==='agent'&&['master_agent','super_agent'].includes(creation.data?.actor?.tier))content=AWEl(AWDepositWallet,{user,action:run});
  else if(view==='owner-overview')content=AWEl(AWOwnerOverview,{user,navigate,openAccount});
  else if(view==='owner-activity')content=AWEl(AWOwnerAuditLog,{user});
  else if(view==='payment-reviews')content=AWEl(AWPaymentReviewDesk,{user,action:run,busy});
  else if(view==='owner-gateway')content=AWEl(AWOwnerGateway,{user,action:run,busy,navigate});
  else if(view==='owner-audit')content=AWEl(AWOwnerAudit,{user,navigate});
  else if(view==='owner-funding')content=SWCanFund(user)?AWEl(SWOwnerFunding,{user,refresh,onTransfer:role=>setSheet({kind:role==='agent'?'agent-transfer':'deposit'})}):AWEl('p',{role:'alert'},'This account cannot allocate administrative credit.');
  else if(view==='owner-center')content=AWEl(AWOwnerControls,{user,accounts:all,open,navigate,action:run});
  else if(view==='owner-permissions'||view==='owner-payments')content=AWEl(AWOwnerPermissions,{key:view,user,accounts:all,action:run,busy,payment:view==='owner-payments'});
  else if(owner&&route.account&&globalAccount.loading&&!currentAccount)content=AWEl(AWLoading,{label:'Loading account'});
  else if(owner&&route.account&&!currentAccount)content=AWEl('p',{role:'alert'},globalAccount.error||'Account not found.');
  else if(owner&&['agents','players','owner-accounts'].includes(view)&&!currentAccount)content=AWEl(AWOwnerDirectory,{key:view,user,kind:view,action:run,busy,openAccount,navigate,open});
  else if(view==='owner-shops')content=AWEl(L1,{user,action:run});
  else if(view==='owner-sessions')content=AWEl(ry,{action:run,busy});
  else if(view==='owner-telegram')content=AWEl(my,{action:run,onSaved:refresh});
  else if(currentAccount)content=AWEl(AWAccount,{key:currentAccount.id,account:currentAccount,user,action:run,busy,onBack:()=>navigate(view)});
  else if(view==='agents'||view==='players')content=AWEl(AWAccounts,{key:view,accounts:all,user,kind:view,open:openAccount,onRefresh:refresh,loading,error:resourceErrors.accounts,onDeposit:()=>setSheet({kind:'deposit'}),onWithdraw:()=>setSheet({kind:'player-withdraw'})});
  else if(view==='network')content=AWEl(AWNetwork,{accounts:all,user,open:(kind,options)=>openAccount(options.account)});
  else if(view==='permissions')content=owner?AWEl(AWOwnerPermissions,{user,accounts:all,action:run,busy,payment:false}):AWEl(AWPermissionsLive,{user,creation:creation.data});
  else if(view==='history'||view==='requests')content=AWEl(AWPayments,{key:view,operations,requests:view==='requests',user,action:run,busy,open,onRefresh:refresh,loading:operationsLoading,error:resourceErrors.operations});
  else if(view==='transactions')content=AWEl(AWTransactions,{user});
  else if(view==='product')content=AWEl(AWProductReport,{user,accounts:all,operations,loading:loading||operationsLoading,onRefresh:refresh});
  else if(['commissions','performance','network-commissions'].includes(view))content=AWEl(AWReports,{key:view,type:view==='network-commissions'?'commissions':view,user,accounts:all,operations,loading:loading||operationsLoading,onRefresh:refresh});
  else if(view==='profile')content=AWEl(m.Fragment,null,user.role!=='agent'&&AWEl('div',{className:'aw-page-actions'},AWEl('button',{type:'button',onClick:()=>setSheet({kind:'password'})},'Change Password')),AWEl(AWProfile,{user,onPassword:()=>setSheet({kind:'password'})}));
  else if(view==='credit-lines'&&owner)content=AWEl(N1,{user,action:run,busy});
  else if(view==='commission-plans'&&owner)content=AWEl(Jh,{user,action:run,busy});
  else content=AWEl(AWBets,{key:view,rows:operations.rounds||[],history:view==='bet-history',loading:operationsLoading,error:resourceErrors.operations});
  const close=()=>{setSheet(null);setReceipt(null);};
  const canCreatePlayer=user.role==='agent'&&user.permissions?.create_players===true;
  const title={'create-menu':'Create','create-agent':'Create Agent','create-player':'Create Player',balance:'Balance',money:'',menu:'',currency:'',notifications:'Notifications',language:'Language','deposit-target':'Deposit','withdraw-target':'Withdraw','agent-transfer':'Transfer To Agent','agent-withdraw':'Withdraw From Agent',password:'Change Password'}[sheet?.kind];
  return AWEl('div',{className:'app agent sw-staff-agent aw-app zp-dashboard'+(wide?' aw-wide':''),'data-agent-role':user.role},
    wide&&AWEl('button',{type:'button',className:'aw-mobile-scrim','aria-label':'Close menu',onClick:()=>setWide(false)}),
    AWEl('aside',{className:'aw-rail','aria-label':'Agent System navigation'},AWEl('button',{type:'button',className:'aw-drawer-close','aria-label':'Close menu',onClick:()=>setWide(false)},AWEl(AWIcon,{name:'close',size:23})),AWEl('button',{type:'button',className:'aw-brand','aria-label':'Superwin Agent System',onClick:()=>navigate('agents')},AWEl(AWLogo,{})),
      AWEl('nav',null,groups.map(([key,label,icon,children],index)=>AWEl(m.Fragment,{key},
        index===3&&AWEl('button',{type:'button',className:'aw-rail-group'+(view==='players'?' selected':''),'aria-label':'Players',title:'Players',onClick:()=>navigate('players')},AWEl(AWPermissionIcon,{group:'Players'}),wide&&AWEl('span',null,'Players')),
        AWEl('button',{type:'button',className:'aw-rail-group'+(children.some(([id])=>id===view)?' selected':''),'aria-label':label,'aria-expanded':wide&&expanded[key],title:label,onClick:()=>{setWide(true);setExpanded(previous=>({...previous,[key]:!wide||!previous[key]}));}},AWEl(AWPermissionIcon,{group:key==='system'?'Agents':label}),wide&&AWEl('span',null,label),wide&&AWEl('small',{className:expanded[key]?'is-open':''},AWEl(AWIcon,{name:'chevron',size:18}))),
        wide&&expanded[key]&&children.map(([id,text])=>AWEl('button',{key:id,type:'button',className:'aw-rail-child'+(view===id?' selected':''),onClick:()=>navigate(id)},text)))),
        wide&&owner&&AWEl('section',{className:'aw-owner-nav','aria-label':'Management controls'},[['owner-overview','Owner Overview'],['owner-center','System Management'],['owner-activity','Management History'],['owner-audit','Provider Rounds'],['owner-gateway','Telebirr / CBE'],...(SWCanFund(user)?[['owner-funding','Admin Credit']]:[]),['owner-permissions','Manage Permissions'],['owner-accounts','Manage Accounts'],['commission-plans','Pay Commission'],['credit-lines','Give Credit'],['owner-payments','Payment Settings'],['owner-shops','Bet Shops'],['owner-sessions','Sessions'],['owner-telegram','Telegram Bot']].map(([id,label])=>AWEl('button',{key:id,type:'button',disabled:!owner,'aria-disabled':!owner,'data-management':id,onClick:()=>owner&&navigate(id)},AWEl(AWIcon,{name:'settings',size:20}),label,!owner&&AWEl('small',null,'Owner only'))))),
      AWEl('footer',null,wide&&AWEl(AMMenuClock,null),AWEl('button',{type:'button','aria-label':wide?'Collapse navigation':'Expand navigation',onClick:()=>setWide(!wide)},AWEl(AWIcon,{name:wide?'collapse':'expand',size:20})))),
    AWEl('header',{className:'aw-header'},AWEl('button',{type:'button',className:'aw-mobile-menu','aria-label':wide?'Close navigation':'Open navigation','aria-expanded':wide,onClick:()=>setWide(value=>!value)},AWEl(AWIcon,{name:'menu',size:22})),AWEl('div',{className:'aw-header-actions'},
      (canCreatePlayer||creation.data?.can_create_agents)&&AWEl('button',{type:'button',className:'aw-create-trigger','aria-label':'Create',onClick:()=>setSheet({kind:creation.data?.can_create_agents?'create-menu':'create-player'})},AWEl('svg',{viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:2,'aria-hidden':true},AWEl('path',{d:'M12 4v16M4 12h16'})),'Create'),
      AWEl('button',{type:'button',className:'aw-balance','aria-label':'Balance',onClick:()=>setSheet({kind:'balance'})},AWEl(AWIcon,{name:'wallet',size:22}),AWEl('b',null,'ETB'),AWEl(AWIcon,{name:'down-small',size:18})),
      AWEl('button',{type:'button','aria-label':'Deposit and withdrawal',onClick:()=>setSheet({kind:'money'})},AWEl(AWIcon,{name:'transfer',size:24})),
      AWEl('button',{type:'button','aria-label':'Notifications',onClick:()=>setSheet({kind:'notifications'})},AWEl(AWIcon,{name:'notification',size:24})),
      AWEl('button',{type:'button',className:'aw-account-menu','aria-label':'Account menu',onClick:()=>setSheet({kind:'menu'})},AWEl('span',{className:'aw-avatar','aria-hidden':true},AWEl('b',null,(user.username||'').slice(0,2).toUpperCase()),AWEl(AWIcon,{name:'profile',size:24})),AWEl('span',null,AWEl('strong',null,user.username),AWEl('small',null,'ID: '+AWText(user.public_id))),AWEl('small',null,'⌄')))),
    AWEl('main',{className:'agent-main aw-main'},AWEl('div',{className:'aw-breadcrumb'},AWEl('button',{type:'button','aria-label':'Agents home',onClick:()=>navigate('agents')},AWEl(AWIcon,{name:'dashboard',size:16})),AWEl('span',null,' / '+titles[view]+(currentAccount?' / '+currentAccount.username:''))),[error,resourceErrors.accounts,needsOperations&&resourceErrors.operations].filter(Boolean).map(message=>AWEl('p',{key:message,role:'alert',className:'aw-error'},message)),content),
    sheet?.kind==='deposit'&&AWEl(AWTransferToPlayer,{user,busy,action:run,onClose:close}),sheet?.kind==='player-withdraw'&&AWEl(SWStaffWithdrawal,{busy,action:run,onClose:close}),
    sheet&&!['deposit','player-withdraw'].includes(sheet.kind)&&AWEl(SWStaffSheet,{key:sheet.kind,title:receipt?'Transfer Successful!':title,busy:busy||creating,onClose:close},
      receipt?AWEl(SRFields,{rows:[['Transaction ID',receipt.id||receipt.transfer_id],['Amount',AWMoney(receipt.amount)],['Recipient',receipt.recipient_name],['Currency','ETB']]}):AWEl(m.Fragment,null,
        sheet.kind==='create-menu'&&creation.data?.can_create_agents&&AWEl('div',{className:'aw-action-menu'},canCreatePlayer&&AWEl('button',{type:'button',onClick:()=>setSheet({kind:'create-player'})},'Player'),AWEl('button',{type:'button',onClick:()=>setSheet({kind:'create-agent'})},'Agent')),
        sheet.kind==='create-player'&&canCreatePlayer&&AWEl(AWCreatePlayer,{busy,action:run,onClose:close}),
        sheet.kind==='create-agent'&&creation.data?.can_create_agents&&AWEl(AWCreateAgent,{capabilities:creation.data,onClose:close,onBusyChange:setCreating,onCreated:async()=>{await Promise.all([refreshAccounts(),creation.reload()]);}}),
        sheet.kind==='balance'&&AWEl(AWBalanceSummary,{user}),
        sheet.kind==='money'&&AWEl('div',{className:'aw-action-menu'},[['Deposit',()=>setSheet({kind:'deposit-target'})],['Withdraw',()=>setSheet({kind:'withdraw-target'})],...(owner?['Pay Commission','Give Credit']:[]).map((label,index)=>[label,()=>owner&&navigate(index?'credit-lines':'commission-plans')])].map(([text,onClick])=>AWEl('button',{key:text,type:'button',onClick,disabled:!owner&&['Pay Commission','Give Credit'].includes(text)},text))),
        sheet.kind==='deposit-target'&&AWEl('div',{className:'aw-action-menu'},user.role==='agent'&&['master_agent','super_agent'].includes(creation.data?.actor?.tier)&&AWEl('button',{type:'button',className:'aw-agent-wallet-deposit','aria-label':'Deposit Agent Wallet',onClick:()=>{setSheet(null);navigate('agent-wallet-deposit');}},'Deposit Agent Wallet'),(owner||user.permissions?.deposit_agents===true)&&AWEl('button',{type:'button',onClick:()=>setSheet({kind:'agent-transfer'})},'To Agent'),AWPlayerPaymentAllowed(user,'deposit')&&AWEl('button',{type:'button',onClick:()=>setSheet({kind:'deposit'})},'To Player')),
        sheet.kind==='withdraw-target'&&AWEl('div',{className:'aw-action-menu'},(owner||user.permissions?.withdraw_agents)&&AWEl('button',{type:'button',onClick:()=>setSheet({kind:'agent-withdraw'})},'From Agent'),AWPlayerPaymentAllowed(user,'withdraw')&&AWEl('button',{type:'button',onClick:()=>setSheet({kind:'player-withdraw'})},'From Player')),
        ['agent-transfer','agent-withdraw'].includes(sheet.kind)&&owner&&AWEl(AWOwnerAgentTransfer,{user,operation:sheet.kind==='agent-withdraw'?'withdraw':'deposit',busy,action:run,onReceipt:setReceipt}),
        ['agent-transfer','agent-withdraw'].includes(sheet.kind)&&!owner&&AWEl(am,{operation:sheet.kind==='agent-withdraw'?'withdraw':'deposit',targetRole:'agent',allowCreditLine:owner,user,busy,onCancel:close,notify:message=>setError(message),onTransfer:async values=>{const result=await run(()=>ie(sheet.kind==='agent-withdraw'?'agent-withdraw':'transfer',values));if(result)setReceipt(result);}}),
        sheet.kind==='menu'&&AWEl(AWProfileMenu,{user,onProfile:()=>navigate('profile'),onOpen:kind=>setSheet({kind:kind==='balance'&&user.role==='agent'?'currency':kind}),onLogout:logout}),
        sheet.kind==='currency'&&user.role==='agent'&&AWEl('div',{className:'aw-action-menu aw-agent-currency'},
          AWEl('button',{type:'button',onClick:()=>setSheet({kind:'menu'})},AWEl(AWIcon,{name:'left',size:16}),'Currency'),
          AWEl('button',{type:'button','aria-pressed':true,onClick:()=>setSheet({kind:'menu'})},user.currency||'ETB',
            AWEl('svg',{viewBox:'0 0 20 20',width:20,height:20,fill:'none',stroke:'currentColor',strokeWidth:2,'aria-hidden':true},AWEl('path',{d:'m4 10 4 4 8-8'})))),
        sheet.kind==='notifications'&&AWEl(x1,{action:run}),sheet.kind==='language'&&AWEl('div',{className:'aw-action-menu'},AWEl('button',{type:'button',onClick:close},'English ✓')),
        sheet.kind==='password'&&AWEl(Ct,{busy,button:'Change Password',onSubmit:async values=>{if(await run(()=>ie('password',values),'Password changed. Log in again.'))logout();}},AWEl(Ne,{label:'Current Password',name:'current',type:'password',required:true}),AWEl(Ne,{label:'New Password (12–128 characters)',name:'password',type:'password',minLength:12,maxLength:128,required:true})))),
    notice&&AWEl('div',{className:'toast',role:'status'},notice));
}

export function patchAgentWorkspace(source) {
  const marker='/*superwin-core-owner-20261210-r1*/';
  if(source.includes(marker))return source;
  if(!source.includes('/*superwin-staff-agent-20261206-r6*/'))throw Error('AGENT_WORKSPACE_BASE_CHANGED');
  const root='Re&&["agent","cashier"].includes(d?.role)?a.jsx(SWStaffApp,';
  if(source.split(root).length!==2)throw Error('AGENT_WORKSPACE_ROOT_CHANGED');
  source=source.replace(root,'Re&&["owner","agent","cashier"].includes(d?.role)&&(d?.role!=="owner"||!new URLSearchParams(location.search).has("owner-tools"))?a.jsx(SWStaffApp,');
  const login='a.jsx(f1,{';
  if(source.split(login).length!==2||!source.includes('function bm({onSubmit:c,busy:f,error:d})'))throw Error('AGENT_WORKSPACE_LOGIN_WRAPPER_CHANGED');
  source=source.replace(login,'a.jsx(AWLogin,{');

  const authStart=source.indexOf('function bm('),authEnd=source.indexOf('function f1(',authStart);
  const auth=source.slice(authStart,authEnd);
  if(authStart<0||authEnd<authStart||auth.split('autoComplete:"username"').length!==2)throw Error('AGENT_AUTOFILL_FORM_CHANGED');
  source=source.slice(0,authStart)+auth.replace('autoComplete:"username"','id:"superwin-agent-username",autoComplete:"section-superwin-agent username"').replace('autoComplete:"current-password"','id:"superwin-agent-password",autoComplete:"section-superwin-agent current-password"')+source.slice(authEnd);
  const withdrawalStart=source.indexOf('function SWStaffWithdrawal('),withdrawalEnd=source.indexOf('\nfunction ',withdrawalStart+20),withdrawal=source.slice(withdrawalStart,withdrawalEnd);
  if(withdrawalStart<0||!withdrawal.includes("title:'Transfer To Player'"))throw Error('AGENT_WORKSPACE_WITHDRAWAL_HEADING_CHANGED');
  // Preserve the reference Transfer To Player heading and original withdrawal contract.
  const start=source.indexOf('function SWStaffApp('),end=source.indexOf('\nfunction ',start+20);
  if(start<0||end<start)throw Error('AGENT_WORKSPACE_APP_CHANGED');
  source=source.slice(0,start)+'function SWStaffApp(props){return AWEl(AWApp,{...props,key:String(props.user?.id)+":"+String(props.user?.role)+":"+String(props.user?.status)});}\n'+source.slice(end);
  const functions=[AWFinanceMoney,AWFinanceCards,AWBalanceSummary,AWDepositWallet,AWControlCenter,AWAgentTier,AWCreateAgent,SWCanFund,SWFundingMessage,SWFundingAmount,SWOwnerFunding,...Object.values(ownerControls).filter(value=>typeof value==='function'),...accountConfigLiveHelpers,...Object.values(livePermissions).filter(value=>typeof value==='function'),...accountPresentationHelpers,...Object.values(productPresentation).filter(value=>typeof value==='function'),...Object.values(paymentPresentation).filter(value=>typeof value==='function'),AWEl,AWLogo,AWIcon,AWLogin,AWProfileMenu,AWNetwork,AWText,AWCompare,AWRows,AWCSV,AWPreferences,AWMoney,AWDisplayDate,AWColumn,AWSum,AWUseLoad,AWLoading,AWEmpty,AWPermissionGroups,AWPermissionEntries,AWPermissionIcon,AWPermissions,AWFilterCount,AWFilterButton,AWTable,AWFilters,AWTransactionQuery,AWTransactionFilters,AWAccountWallet,AWPlayerPaymentAllowed,AWAccounts,AWRecordDetail,AWTransferToPlayer,AWPayments,AWTransactions,AWReportRows,AWReports,AWBets,AWPaymentInfo,AWAccountAccess,AWAccount,AWProfile,AWRoute,AWApp];
  return source+'\nconst AW_NATIVE_ICONS='+JSON.stringify(AW_NATIVE_ICONS)+';\nconst AW_ZPLAY_LOGO='+JSON.stringify(AW_ZPLAY_LOGO)+';\nconst AW_SEARCH_ARTWORK='+JSON.stringify(AW_SEARCH_ARTWORK)+';\nconst AW_NODATA_ARTWORK='+JSON.stringify(AW_NODATA_ARTWORK)+';\n'+[...new Set([...functions,AWCreatePlayer])].map(fn=>fn.toString()).join('\n')+'\n'+marker;
}



export {agentCreationCss};
