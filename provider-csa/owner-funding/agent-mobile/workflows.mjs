// Extends the current Agent bundle without changing the API or financial actions.
export const marker = '/* superwin-agent-mobile-workflows-v1 */';

export function AMMenuClock() {
  const [now,setNow] = m.useState(()=>Date.now());
  m.useEffect(()=>{
    const timer = setInterval(()=>setNow(Date.now()),1000);
    return ()=>clearInterval(timer);
  },[]);
  const timestamp = new Date(now).toISOString();
  return a.jsx('time',{className:'am-drawer-time',dateTime:timestamp,children:SRDate(timestamp)});
}

export function AMNetwork({accounts, user, open}) {
  const [type, setType] = m.useState('agent');
  const [query, setQuery] = m.useState('');
  const term = query.trim().toLowerCase();
  const byId = new Map(accounts.map(account => [String(account.id), account]));
  const visible = accounts.filter(account =>
    (type === 'agent' ? ['agent', 'owner'].includes(account.role) : account.role === 'player') &&
    [account.username, account.public_id].some(value => String(value ?? '').toLowerCase().includes(term)));

  return a.jsxs('section', {className:'sr-page am-network', children:[
    a.jsx('header', {className:'sr-heading', children:a.jsx('h1', {children:'Network Overview'})}),
    a.jsx(SRTabs, {label:'Network accounts', items:[['agent','Agents'],['player','Players']], value:type,
      onChange(value) { setType(value); setQuery(''); }}),
    a.jsx('input', {className:'sr-search', type:'search', value:query,
      'aria-label':type === 'agent' ? 'Search agents' : 'Search players',
      placeholder:type === 'agent' ? 'Agent username or ID' : 'Player username or ID', onChange:e=>setQuery(e.target.value)}),
    a.jsx('ul', {className:'am-network-list', children:visible.map(account => {
      const parent = byId.get(String(account.parent_id ?? account.parent_user_id));
      return a.jsx('li', {children:a.jsxs('button', {type:'button', onClick:()=>open('details',{account}), children:[
        a.jsx('span', {className:'am-network-initial', 'aria-hidden':'true', children:account.username?.slice(0,2).toUpperCase()}),
        a.jsxs('span', {children:[a.jsx('strong', {children:account.username}), a.jsx('small', {
          children:[account.public_id, account.id === user.id ? 'Your account' : parent?.username].filter(Boolean).join(' · ')
        })]}),
        a.jsx('span', {className:'am-network-go', 'aria-hidden':'true', children:'›'})
      ]})}, account.id);
    })}),
    !visible.length && a.jsx('p', {className:'sr-empty', children:'No matching accounts.'})
  ]});
}

export function AMFilterSheet({onClose, ...props}) {
  return a.jsx(SRSheet, {title:'Filters', onClose, children:a.jsx(AMFilterForm, {...props,onClose})});
}

export function AMFilterForm({from,to,setFrom,setTo,status,setStatus,onClose,onRefresh,onAdvanced}) {
  const [draft, setDraft] = m.useState({from,to,status});
  const update = key => event => setDraft(current => ({...current,[key]:event.target.value}));
  const invalid = Boolean(draft.from && draft.to && draft.from > draft.to);
  return a.jsxs('form', {className:'sr-filter am-filter', onSubmit:event=>{
    event.preventDefault();
    if (invalid) return;
    setFrom(draft.from);
    setTo(draft.to);
    setStatus?.(draft.status);
    onClose();
  }, children:[
    a.jsxs('label',{children:['From · Addis Ababa',a.jsx('input',{type:'date',value:draft.from,onChange:update('from')})]}),
    a.jsxs('label',{children:['To · Addis Ababa',a.jsx('input',{type:'date',value:draft.to,min:draft.from,onChange:update('to')})]}),
    setStatus && a.jsxs('label',{children:['Transaction State',a.jsx('select',{value:draft.status,onChange:update('status'),
      children:['All','Approved','Pending','Cancelled','Rejected','Failed'].map(value=>a.jsx('option',{children:value},value))})]}),
    invalid && a.jsx('p',{role:'alert',children:'End date must be on or after the start date.'}),
    a.jsxs('div',{className:'am-filter-actions',children:[
      onAdvanced && a.jsx('button',{type:'button',onClick:onAdvanced,children:'Transaction type & participants'}),
      onRefresh && a.jsx('button',{type:'button',onClick:onRefresh,children:'Refresh records'}),
      a.jsx('button',{type:'button',onClick:()=>setDraft({from:'',to:'',status:'All'}),children:'Reset'}),
      a.jsx('button',{type:'submit',className:'am-primary',disabled:invalid,children:'Apply'})
    ]})
  ]});
}

export function AMBetHistory({rows=[]}) {
  const [query,setQuery] = m.useState('');
  const [showTotals,setTotals] = m.useState(false);
  const [showSearch,setSearch] = m.useState(false);
  const visible = rows.filter(row=>[row.username,row.public_id,row.game,row.id]
    .some(value=>String(value ?? '').toLowerCase().includes(query.trim().toLowerCase())));
  const total = field => visible.reduce((sum,row)=>sum + (/^-?\d+$/.test(String(row[field])) ? BigInt(row[field]) : 0n),0n);
  return a.jsxs('section',{className:'sr-page am-bets',children:[
    a.jsxs('header',{className:'sr-heading',children:[
      a.jsx('h1',{children:'Bet History'}),
      a.jsx('button',{type:'button','aria-expanded':showSearch,onClick:()=>setSearch(!showSearch),children:'Search'})
    ]}),
    showSearch && a.jsx('input',{className:'sr-search',type:'search','aria-label':'Search bet history',
      placeholder:'Player, game or bet ID',value:query,onChange:event=>setQuery(event.target.value)}),
    a.jsxs('section',{className:'sr-totals',children:[
      a.jsx('button',{type:'button','aria-expanded':showTotals,onClick:()=>setTotals(!showTotals),children:'Totals'}),
      showTotals && a.jsx(SRFields,{grid:true,rows:[
        ['Currency','ETB'],['Bets',visible.length],['Stake',SRMoney(total('bet'))],['Return',SRMoney(total('payout'))]
      ]})
    ]}),
    visible.length ? a.jsx(nm,{rows:visible}) : a.jsx('p',{className:'sr-empty',children:'No matching bets.'})
  ]});
}

function one(source, before, after) {
  if (source.split(before).length !== 2) throw Error('Agent mobile source changed: '+before.slice(0,80));
  return source.replace(before,after);
}

export function patchAgentMobile(source) {
  if (source.includes(marker)) return source;
  source = one(source, '["agents",xm,"Agents"],["payments"', '["agents",xm,"Agents"],["network-overview",_l,"Network Overview"],["payments"');
  source = one(source, "['agents','shops','cashiers','permissions','credit-lines','commissions']",
    "['agents','permissions','network-overview','shops','cashiers','credit-lines','commissions']");
  source = one(source, 'const [expanded,setExpanded]=m.useState({system:false,payments:false,reports:true});',
    "const [expanded,setExpanded]=m.useState(()=>({system:['agents','permissions','network-overview','shops','cashiers','credit-lines','commissions'].includes(view),payments:['cash-withdrawals','payments'].includes(view),reports:['reports','commission-calculations','performance-report','product-report'].includes(view)}));");
  source = one(source, 'Re?a.jsx("b",{children:"Agent System"}):a.jsx(em,{})',
    'Re?a.jsx("span",{className:"am-drawer-brand",role:"img","aria-label":"ZPLAY"}):a.jsx(em,{})');
  source = one(source, 'd&&a.jsxs("button",{onClick:Dt,children:[a.jsx(wr,{}),"Logout"]})]})}),a.jsx("main",',
    'd&&a.jsxs("button",{className:Re?"am-drawer-logout":void 0,onClick:Dt,children:[a.jsx(wr,{}),"Logout"]}),Re&&a.jsx(AMMenuClock,{})]})}),a.jsx("main",');
  source = one(source, "'commission-calculations','bets','profile'", "'commission-calculations','bets','profile','network-overview'");
  source = one(source, "'commission-calculations','bets'].includes(item[0])", "'commission-calculations','bets','network-overview'].includes(item[0])");
  source = one(source, 'children:[["agents","players","cashiers"].includes(h)',
    'children:[h==="network-overview"&&a.jsx(AMNetwork,{accounts:W,user:d,open:Ee}),["agents","players","cashiers"].includes(h)');
  source = one(source, 'h==="bets"&&a.jsxs(a.Fragment,{children:[a.jsx("div",{className:"page-heading",children:a.jsx("h1",{children:"Bets"})}),a.jsx(nm,{rows:Y.rounds})]})',
    'h==="bets"&&a.jsx(AMBetHistory,{rows:Y.rounds})');
  if (source.split('filter&&a.jsx(SRFilter,').length !== 4) throw Error('Agent record filters changed');
  source = source.replaceAll('filter&&a.jsx(SRFilter,','filter&&a.jsx(AMFilterSheet,');
  source = one(source, "if(tools&&user?.role==='owner')return", "if(tools)return");
  source = one(source, "onAdvanced:user?.role==='owner'?()=>{setFilter(false);setTools(true);}:undefined",
    "onAdvanced:()=>{setFilter(false);setTools(true);}");
  source = one(source, 'function C1({action:c})', 'function C1({action:c,openFilters=false})');
  source = one(source, 'Pl(()=>le(b,!0),!P&&!x);', 'Pl(()=>le(b,!0),!P&&!x);m.useEffect(()=>{if(openFilters&&r)N(true)},[openFilters,r]);');
  source = one(source, 'a.jsx(C1,{action})', 'a.jsx(C1,{action,openFilters:true})');
  source = one(source, 'onClick:()=>U({id:G.id,tab:"Participants"}),children:"2 Participants"',
    'onClick:()=>U({id:G.id,tab:"Participants"}),children:Number(G.participant_count)>0?G.participant_count+" Participants":"View participants"');
  return source+'\n'+[AMMenuClock,AMNetwork,AMFilterSheet,AMFilterForm,AMBetHistory].map(fn=>fn.toString()).join('\n')+'\n'+marker;
}
