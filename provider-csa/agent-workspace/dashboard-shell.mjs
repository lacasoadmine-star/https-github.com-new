// ZPLAY presentation reconstructed from the supplied mobile recordings.
// Functions are serialized by patchAgentWorkspace; authenticated API remains unchanged.
export function AWLogo() {
  return AWEl('span',{className:'aw-superwin-logo','aria-label':'Superwin Agent System'},
    AWEl('svg',{className:'aw-superwin-mark',viewBox:'0 0 48 48',role:'img','aria-label':'Superwin'},
      AWEl('path',{fill:'currentColor',d:'M21 2A22 22 0 1 0 46 26h-6A16 16 0 1 1 21 8V2Z'}),
      AWEl('path',{fill:'currentColor',d:'m27 0 1 11-8 6 13-1 9 10 4-13-12-1Z'}),
      AWEl('circle',{cx:24,cy:26,r:10,fill:'currentColor'}),AWEl('circle',{cx:24,cy:26,r:5,fill:'white'})),
    AWEl('b',null,'Superwin'));
}

export function AWIcon({name,size=22,className}) {
  const aliases={chevron:'down',back:'left',tree:'graph',bell:'notification',language:'languages',file:'report'};
  const glyph=AW_NATIVE_ICONS[aliases[name]||name]||AW_NATIVE_ICONS.empty;
  return AWEl('svg',{className,width:size,height:size,viewBox:glyph.viewBox,fill:'currentColor','aria-hidden':true,focusable:false},AWEl('path',{d:glyph.d,transform:glyph.transform}));
}

export function AWProfileMenu({user,onProfile,onOpen,onLogout}) {
  const notifications=AWUseLoad('notifications');
  const unread=Array.isArray(notifications.data)?notifications.data.filter(row=>!row.read_at).length:null;
  return AWEl('section',{className:'aw-profile-menu'},
    AWEl('button',{type:'button',className:'aw-profile-identity','aria-label':'Profile',onClick:onProfile},AWEl('span',{className:'aw-avatar'},(user.username||'').slice(0,2).toUpperCase()),AWEl('span',null,AWEl('strong',null,user.username),AWEl('small',null,'ID: '+AWText(user.public_id)))),
    AWEl('button',{type:'button',className:'aw-profile-row',onClick:()=>onOpen('balance')},AWEl(AWIcon,{name:'currency'}),AWEl('span',null,'Currency'),AWEl('b',null,user.currency||'ETB'),AWEl(AWIcon,{name:'chevron',size:16})),
    AWEl('button',{type:'button',className:'aw-profile-row',onClick:()=>onOpen('notifications')},AWEl(AWIcon,{name:'bell'}),AWEl('span',null,'Notifications'),unread!==null&&AWEl('b',{className:'aw-notification-count'},unread),AWEl(AWIcon,{name:'chevron',size:16})),
    AWEl('button',{type:'button',className:'aw-profile-row',onClick:()=>onOpen('language')},AWEl(AWIcon,{name:'language'}),AWEl('span',null,'Language'),AWEl('b',null,'English'),AWEl(AWIcon,{name:'chevron',size:16})),
    AWEl('hr'),AWEl('button',{type:'button',className:'aw-profile-row aw-logout',onClick:onLogout},AWEl(AWIcon,{name:'logout'}),AWEl('span',null,'Logout')));
}

export function AWNetwork({accounts,user,open}) {
  const [agent,setAgent]=m.useState(''),[player,setPlayer]=m.useState(''),[mode,setMode]=m.useState('list');
  const byId=new Map(accounts.map(row=>[String(row.id),row]));
  const depth=row=>{let count=0,seen=new Set([String(row.id)]),parent=byId.get(String(row.parent_id));while(parent&&!seen.has(String(parent.id))){seen.add(String(parent.id));count++;parent=byId.get(String(parent.parent_id));}return Math.min(count,6);};
  const matches=(row,term)=>[row.username,row.public_id].some(value=>String(value||'').toLowerCase().includes(term.trim().toLowerCase()));
  const rows=accounts.filter(row=>row.role==='player'?Boolean(player.trim())&&matches(row,player):!player.trim()&&matches(row,agent));
  return AWEl('section',{className:'aw-network'},
    AWEl('header',{className:'aw-toolbar'},AWEl('h1',{className:'aw-mobile-title'},'Network Overview'),AWEl('div',{className:'aw-tools'},['list','tree'].map(value=>AWEl('button',{key:value,type:'button',className:'aw-icon-button','aria-label':value+' view','aria-pressed':mode===value,onClick:()=>setMode(value)},AWEl(AWIcon,{name:value}))))),
    AWEl('div',{className:'aw-network-search'},AWEl('label',null,AWEl(AWIcon,{name:'search',size:20}),AWEl('input',{type:'search','aria-label':'Agent Username',placeholder:'Agent Username',value:agent,onChange:event=>{setAgent(event.target.value);setPlayer('');}})),AWEl('label',null,AWEl(AWIcon,{name:'search',size:20}),AWEl('input',{type:'search','aria-label':'Player Username',placeholder:'Player Username',value:player,onChange:event=>setPlayer(event.target.value)}))),
    rows.length?AWEl('ul',{className:'aw-network-rows '+mode},rows.map(row=>AWEl('li',{key:row.id,style:{'--aw-depth':depth(row)}},AWEl('button',{type:'button',onClick:()=>open('details',{account:row})},AWEl(AWIcon,{name:row.role==='player'?'player':'agent',size:18}),AWEl('span',null,row.username))))):AWEl(AWEmpty,{}));
}
