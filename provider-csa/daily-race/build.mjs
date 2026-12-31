// Apply to matching Worker exports only. No API keys or published bindings here.
import {mountRace} from './panel.mjs';
function once(s,find,replace){
 if(typeof s!=='string'||s.split(find).length!==2)throw Error('ACTIVE_SOURCE_CHANGED: '+find.slice(0,32));
 return s.replace(find,()=>replace);
}
export function patchPanel(source){
 if(source.includes('mountRace('))throw Error('ALREADY_INSTALLED');
 const start="  select('day');\n  return {element,refresh,dispose(){";
 return once(source,start,"  select('day');\n  const competition=mountRace(root.querySelector('.panel'));\n  return {element,refresh,dispose(){\n    competition.dispose();")+'\n'+mountRace.toString()+'\n';
}
export function patchBoundary(source){
 const marker="const walletHistory=!agent&&path==='/api/csa/activity'&&u.searchParams.get('scope')==='wallet';";
 return once(source,marker,"const walletHistory=!agent&&(path==='/api/csa/daily-race'||(path==='/api/csa/activity'&&u.searchParams.get('scope')==='wallet'));");
}
const revision='reserve-race-20261231-v1';
export function patchProvider(modules){
 const boundary='enhancements-20261214/boundary.mjs';
 const packed=modules['assets.mjs'],prefix='export const assets=';
 if(!packed?.startsWith(prefix)||!packed.endsWith(';\n'))throw Error('ASSET_SOURCE_CHANGED');
 const assets=JSON.parse(packed.slice(prefix.length,-2));
 const tab=assets['dashboard-live.mjs'];
 tab.body=patchPanel(tab.body);
 const version=s=>s.replaceAll('dashboard-live.mjs?v=winners-20261220-r1','dashboard-live.mjs?v='+revision);
 for(const asset of Object.values(assets))if(typeof asset.body==='string')asset.body=version(asset.body);
 const patched={...modules,[boundary]:patchBoundary(modules[boundary]),'assets.mjs':prefix+JSON.stringify(assets)+';\n'};
 for(const name of ['worker.mjs','dashboard-patch.mjs'])if(patched[name])patched[name]=version(patched[name]);
 return patched;
}
export function patchAgent(modules){
 const ui='enhancements-20261214/ui.mjs',workspace='agent-workspace/ui.mjs';
 const start=' const planRead=',section=' planSection,\n';
 if(modules[ui]?.includes('raceRead='))throw Error('ALREADY_INSTALLED');
 const controls=` const raceRead=AWUseLoad(user.role==='owner'?'control-center?section=daily-race':null);
 const [raceBusy,setRaceBusy]=m.useState(false),[raceError,setRaceError]=m.useState('');
 const policy=raceRead.data;
 async function raceSubmit(event){
  event.preventDefault();
  if(!policy||raceBusy||raceRead.loading)return;
  const action=policy.enabled?'pause':'start';
  const floorETB=Number(new FormData(event.currentTarget).get('floor'));
  if(action==='start'&&!window.confirm('Enable automatic daily tournament payments from Games Reserve? Maximum 300,000 ETB each day. Keep at least '+floorETB.toLocaleString('en-US')+' ETB in reserve.'))return;
  setRaceBusy(true);setRaceError('');
  try{
   const response=await ie('control-center?section=daily-race',{action,source:'games_reserve',floorETB,confirm:true,revision:policy.revision,dailyETB:300000,maxPlayers:1000});
   if(!response?.ok)throw Error('Check the current policy before retrying.');
  }catch(e){setRaceError(e.message||'Check the current policy.');}
  finally{raceRead.reload();setRaceBusy(false);}
 }
 const raceSection=owner&&user.role==='owner'&&AWEl('section',{'aria-label':'Daily tournament'},
  AWEl('h2',null,'Daily tournament'),
  AWEl('p',null,'Games Reserve · up to 300,000 ETB per day for 1,000 different players. One tournament award per player. Every official win is paid independently.'),
  (raceError||raceRead.error)&&AWEl('p',{role:'alert'},raceError||raceRead.error),
  policy&&AWEl('form',{onSubmit:raceSubmit,className:'sw-finance-form'},
   AWEl('p',null,(policy.enabled?'Enabled from '+AWDisplayDate(new Date(policy.starts).toISOString()):'Off')+' · '+policy.recipients+' paid today · '+AWMoney(policy.spent_minor)+' ETB'),
   policy.enabled?AWEl('p',null,'Reserve floor '+policy.floorETB.toLocaleString('en-US')+' ETB'):AWEl('label',null,'Minimum Games Reserve balance (ETB)',AWEl('input',{name:'floor',type:'number',step:1,min:1,required:true,defaultValue:policy.floorETB||''})),
   AWEl('button',{type:'submit',disabled:raceBusy||raceRead.loading},policy.enabled?'Pause payments':'Start at next midnight (UTC+3)')));
`;
 const revised=once(once(modules[ui],start,controls+start),section,section+' raceSection,\n');
 const rev=modules[workspace].match(/export const WORKSPACE_REVISION = '[^']+';/g);
 if(rev?.length!==1)throw Error('WORKSPACE_REVISION_CHANGED');
 return {...modules,[ui]:revised,[workspace]:once(modules[workspace],rev[0],"export const WORKSPACE_REVISION = '"+revision+"';")};
}
