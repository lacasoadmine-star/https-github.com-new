// Agent-only presentation of the authenticated account-detail permissions.
// Every displayed grant has one original boolean key. Missing cells are unknown,
// not false. Neither a reference account's grants nor its level badges are used.

export function AWLivePermissionModel(permissions={}) {
  const groups=['Dashboard','Agents','Payments','Reports','Players','Bets','Bet Shops','Cashiers','Bet Shop Managers','Permissions'];
  const standard=['View','Create','Modify','Delete','Export'];
  const explicit={
    block_accounts:['Permissions','Accounts','Block'],
    deposits:['Payments','Deposits','Permission'],
    withdrawals:['Payments','Withdrawals','Permission'],
    non_direct_agents:['Agents','Non-direct agents','Permission'],
    non_direct_players:['Players','Non-direct players','Permission'],
    deposit_agents:['Agents','Agents','Deposit'],
    withdraw_agents:['Agents','Agents','Withdraw'],
    block_agents:['Agents','Agents','Block'],
    non_direct_transactions_agents:['Reports','Non-direct agent transactions','Permission'],
    non_direct_block_agents:['Agents','Non-direct agents','Block'],
    deposit_players:['Players','Players','Deposit'],
    withdraw_players:['Players','Players','Withdraw'],
    block_players:['Players','Players','Block'],
    non_direct_transactions_players:['Reports','Non-direct player transactions','Permission'],
    non_direct_block_players:['Players','Non-direct players','Block']
  };
  const resources={
    dashboard:['Dashboard','Dashboard'],agents:['Agents','Agents'],players:['Players','Players'],accounts:['Permissions','Accounts'],
    payments:['Payments','Payments'],deposits:['Payments','Deposits'],withdrawals:['Payments','Withdrawals'],payment_requests:['Payments','Payment requests'],payment_history:['Payments','History'],
    reports:['Reports','Reports'],user_transactions:['Reports','User transactions'],agent_transactions:['Reports','Agent transactions'],agents_transactions:['Reports','Agents transactions'],
    agent_transaction_totals:['Reports','Agent Transactions Totals'],agent_transactions_totals:['Reports','Agent Transactions Totals'],
    commission_calculations:['Reports','Commission calculations'],agent_performance:['Reports','Agents performance'],agents_performance:['Reports','Agents performance'],player_performance:['Reports','Players performance'],players_performance:['Reports','Players performance'],
    bets:['Bets','Bets'],real_time_bets:['Bets','Real Time Bets'],bet_history:['Bets','Bet History'],casino_bets:['Bets','Casino Bets'],sport_bets:['Bets','Sport Bets'],
    bet_shops:['Bet Shops','Bet Shops'],cashiers:['Cashiers','Cashiers'],bet_shop_managers:['Bet Shop Managers','Bet Shop Managers'],permissions:['Permissions','Permissions']
  };
  const title=key=>key.replaceAll('_',' ').replace(/\b\w/g,char=>char.toUpperCase());
  const actions={view:'View',create:'Create',modify:'Modify',edit:'Modify',delete:'Delete',export:'Export'};
  const model=groups.map(name=>({name,entries:[],rows:[],columns:[...standard]}));
  for(const [key,value] of Object.entries(permissions||{})) {
    if(typeof value!=='boolean')continue;
    let mapping=Object.hasOwn(explicit,key)?explicit[key]:null;
    if(!mapping) {
      const match=/^(view|create|modify|edit|delete|export)_(.+)$/.exec(key);
      const resource=match&&Object.hasOwn(resources,match[2])?resources[match[2]]:null;
      // An unrecognized scope remains its literal named permission. In
      // particular, "manage", "non_direct" or "transactions" is not View.
      mapping=resource?[...resource,actions[match[1]]]:['Permissions',title(key),'Permission'];
    }
    const [name,resource,action]=mapping,group=model.find(group=>group.name===name);
    const entry={key,value,label:title(key),resource,action};
    group.entries.push(entry);
    let row=group.rows.find(row=>row.resource===resource);
    if(!row){row={resource,cells:{}};group.rows.push(row);}
    // Multiple actual keys in a cell retain separate true/false values. Never
    // OR aliases into an invented effective grant or let one overwrite another.
    if(!row.cells[action])row.cells[action]=[];
    row.cells[action].push(entry);
  }
  for(const group of model) {
    const extra=['Deposit','Withdraw','Block','Permission'].filter(action=>group.entries.some(entry=>entry.action===action));
    group.columns.push(...extra);
  }
  return model;
}

export function AWLivePermissionState({entry,showLabel=false,showStatus=false}) {
  const status=entry.value?'Enabled':'Not enabled';
  return AWEl('span',{className:'aw-permission-state'+(entry.value?' is-enabled':'')+' aw-permission-grant',title:entry.key+': '+status,role:'img','aria-label':entry.label+': '+status},
    AWEl('svg',{viewBox:'0 0 20 20',width:18,height:18,fill:'none',stroke:'currentColor',strokeWidth:2,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},AWEl('path',{d:entry.value?'m4 10 4 4 8-8':'m5 5 10 10M15 5 5 15'})),
    AWEl('span',{className:showLabel||showStatus?'':'aw-sr-only'},showLabel?entry.label+' · '+status:status));
}

export function AWLivePermissionTable({group}) {
  return AWEl('div',{className:'aw-permission-table-wrap',tabIndex:0,'aria-label':group.name+' permission actions'},
    AWEl('table',{className:'aw-permission-table'},
      AWEl('thead',null,AWEl('tr',null,AWEl('th',{scope:'col',className:'aw-permission-resource-head'},AWEl('span',{className:'aw-sr-only'},'Resource')),
        group.columns.map(action=>AWEl('th',{key:action,scope:'col'},action)))),
      AWEl('tbody',null,group.rows.map(row=>AWEl('tr',{key:row.resource},
        AWEl('th',{scope:'row'},row.resource),group.columns.map(action=>{
          const entries=row.cells[action]||[];
          return AWEl('td',{key:action,'data-action':action},entries.length?entries.map(entry=>AWEl(AWLivePermissionState,{key:entry.key,entry,showLabel:entries.length>1})):AWEl('span',{className:'aw-permission-unavailable','aria-label':'Permission not returned'},'—'));
        }))))));
}

export function AWLivePermissionMobile({group}) {
  return AWEl('div',{className:'aw-permission-mobile'},group.rows.map(row=>
    AWEl('section',{key:row.resource,className:'aw-permission-entry aw-permission-resource'},
      AWEl('h2',null,row.resource),
      group.columns.flatMap(action=>(row.cells[action]||[]).map(entry=>
        AWEl('div',{key:entry.key,className:'aw-permission-action'},
          AWEl('p',{className:'aw-permission-state'+(entry.value?' is-enabled':'')},
            AWEl('span',{className:'aw-permission-action-label'},action),
            AWEl(AWLivePermissionState,{entry})),
          AWEl('small',{className:'aw-permission-description'},
            row.cells[action].length>1?row.resource+' · '+entry.label:row.resource)
        ))))));
}

export function AWPermissionsLive({user,creation}) {
  const load=AWUseLoad('account-detail?id='+encodeURIComponent(user.id)),[resource,setResource]=m.useState('All');
  const [choosingResource,setChoosingResource]=m.useState(false);
  const grants={...(load.data?.permissions||{})};
  if(typeof creation?.can_create_agents==='boolean')grants.create_agents=creation.can_create_agents;
  const groups=AWLivePermissionModel(grants);
  const agent=user.role==='agent';
  const resources=['All','Bet Shops','Cashiers','Bet Shop Managers','Bets','Permissions','Agents','Players','Reports','Payments','Dashboard'];
  return AWEl('section',{className:'aw-permissions aw-permissions-live','aria-labelledby':'aw-permissions-title','aria-busy':load.loading},
    AWEl('header',{className:'aw-permissions-heading'},AWEl('h1',{id:'aw-permissions-title'},'Permissions')),
    AWEl('div',{className:'aw-permissions-filter'},agent?AWEl('button',{type:'button',className:'aw-resource-trigger','aria-haspopup':'dialog','aria-expanded':choosingResource,'aria-label':'Resources: '+resource,onClick:()=>setChoosingResource(true)},resource,AWEl(AWIcon,{name:'down-small',size:16})):
      AWEl('label',null,AWEl('span',{className:'aw-sr-only'},'Resources'),AWEl('select',{'aria-label':'Resources',value:resource,onChange:event=>setResource(event.target.value)},['All',...groups.map(group=>group.name)].map(name=>AWEl('option',{key:name,value:name},name))))),
    agent&&choosingResource&&AWEl(SWStaffSheet,{title:'Resources',onClose:()=>setChoosingResource(false)},
      AWEl('div',{className:'aw-resources'},resources.map(name=>AWEl('button',{
        key:name,type:'button','aria-pressed':name===resource,onClick:()=>{setResource(name);setChoosingResource(false);}
      },name,name===resource&&AWEl('svg',{viewBox:'0 0 20 20',width:20,height:20,fill:'none',stroke:'currentColor',strokeWidth:2,'aria-hidden':true},AWEl('path',{d:'m4 10 4 4 8-8'})))))),
    load.error&&AWEl('p',{role:'alert',className:'aw-error'},load.error),
    load.loading&&!load.data?AWEl(AWLoading,{label:'Loading permissions'}):load.data&&AWEl('div',{className:'aw-permission-list'},groups.filter(group=>resource==='All'||group.name===resource).map(group=>{
      return AWEl('details',{className:'aw-permission-group',key:agent?resource+':'+group.name:group.name,open:agent&&resource!=='All'?true:undefined},
        AWEl('summary',null,AWEl('svg',{className:'aw-permission-chevron',viewBox:'0 0 20 20',width:16,height:16,fill:'none',stroke:'currentColor',strokeWidth:2.5,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},AWEl('path',{d:'m4 8 6 6 6-6'})),AWEl(AWPermissionIcon,{group:group.name}),AWEl('span',null,group.name)),
        AWEl('div',{className:'aw-permission-content'},group.entries.length?AWEl(m.Fragment,null,AWEl(AWLivePermissionTable,{group}),AWEl(AWLivePermissionMobile,{group})):AWEl('p',{className:'aw-permission-empty'},'No permissions returned for this resource.'))
      );
    })),
    load.data&&AWEl('p',{className:'aw-permission-legend'},'✓ Enabled · × Not enabled · — Not returned'));
}
