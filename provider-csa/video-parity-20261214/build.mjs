import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {build} from '../server/node_modules/esbuild/lib/main.js';
import {managementFinanceCss} from '../management-finance-20261214/ui.mjs';
import {agentReferenceCss} from '../agent-workspace/mobile-parity-style.mjs';
const output=resolve(process.argv[2]||'provider-csa/video-parity-20261214/release');mkdirSync(output,{recursive:true});
const files=['provider-csa/management-finance-20261214/ui.mjs','provider-csa/agent-workspace/ui.mjs'];
const deployedAgentSource='cad2306f040076f036f71a5675fa59916b257b58';
const deployedSource=file=>execFileSync('git',['show',deployedAgentSource+':'+file],{encoding:'utf8'});
const before=files.map(deployedSource),after=files.map(file=>readFileSync(file,'utf8'));
const extract=(s,n)=>{const a=s.indexOf('function '+n+'('),b=s.indexOf('\n}',a);if(a<0||b<0)throw Error('FUNCTION_ANCHOR_MISSING');return s.slice(a,b+2);};
const patches=['AWBalanceSummary','AWTransactions'].map((name,i)=>[extract(before[i],name),extract(after[i],name)]);
patches.push(["wide&&AWEl('button',{type:'button',className:'aw-rail-child',onClick:()=>navigate('network-commissions')},'Network & Commission'),",'']);
patches.push(["else if(['commissions','performance'].includes(view))content=AWEl(AWReports,{key:view,type:view,","else if(['commissions','performance','network-commissions'].includes(view))content=AWEl(AWReports,{key:view,type:view==='network-commissions'?'commissions':view,"]);
const depositFile='provider-csa/enhancements-20261214/ui.mjs';
const accountPatches=[
 [extract(deployedSource(depositFile),'AWDepositWallet'),extract(readFileSync(depositFile,'utf8'),'AWDepositWallet')],
 [extract(before[1],'AWProfile'),extract(after[1],'AWProfile')+'\n'+extract(after[1],'AWCreatePlayer')]
];
for(const [filename,name] of [['dashboard-shell.mjs','AWProfileMenu'],['permissions-live-helpers.mjs','AWPermissionsLive']]){
 const file='provider-csa/agent-workspace/'+filename;
 accountPatches.push([extract(deployedSource(file),name),extract(readFileSync(file,'utf8'),name)]);
}
function findLine(source,fragment){
 const matches=source.split('\n').filter(line=>line.includes(fragment));
 if(matches.length!==1)throw Error('AGENT_ACCOUNT_ACTION_ANCHOR_MISSING');
 return matches[0];
}
function replaceLine(beforeMarker,afterMarker){
 accountPatches.push([findLine(before[1],beforeMarker),findLine(after[1],afterMarker)]);
}
accountPatches.push([
 findLine(before[1],'const title={\'create-menu\''),
 findLine(after[1],'const canCreatePlayer=')+'\n'+findLine(after[1],'const title={\'create-menu\'')
]);
replaceLine("className:'aw-create-trigger'","className:'aw-create-trigger'");
replaceLine("else if(view==='profile')content=","else if(view==='profile')content=");
accountPatches.push([
 findLine(before[1],"sheet.kind==='create-menu'&&"),
 findLine(after[1],"sheet.kind==='create-menu'&&")+'\n'+findLine(after[1],"sheet.kind==='create-player'&&")
]);
accountPatches.push([
 findLine(before[1],"sheet.kind==='menu'&&AWEl(AWProfileMenu"),
 findLine(after[1],"sheet.kind==='menu'&&AWEl(AWProfileMenu")+'\n'+after[1].slice(after[1].indexOf("        sheet.kind==='currency'&&"),after[1].indexOf("        sheet.kind==='notifications'&&")).trimEnd()
]);
writeFileSync(output+'/patches.mjs','export const patches='+JSON.stringify(patches)+';\nexport const accountPatches='+JSON.stringify(accountPatches)+';\nexport const style='+JSON.stringify(managementFinanceCss)+';\nexport const agentStyle='+JSON.stringify(agentReferenceCss)+';\n');
const source=readFileSync(new URL('./worker.mjs',import.meta.url),'utf8').replace("'./release/patches.mjs'",JSON.stringify(output+'/patches.mjs'));
await build({stdin:{contents:source,resolveDir:process.cwd(),sourcefile:'presentation.mjs'},outfile:output+'/worker.mjs',bundle:true,format:'esm',platform:'browser',target:'es2022',minify:false});
console.log(JSON.stringify({output,patches:patches.length,accountPatches:accountPatches.length}));
