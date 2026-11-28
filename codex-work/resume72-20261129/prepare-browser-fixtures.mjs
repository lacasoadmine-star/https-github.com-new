// Build isolated browser inputs from verified packages and the existing local
// fixture engine. Models/receipts are test-only and never go to production.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {registerHooks} from 'node:module';
import {createHash,randomUUID} from 'node:crypto';
import {FixtureSession,core} from '../native72-20261119/qa/fixtures.mjs';
import {releases} from './build-fresh-releases.mjs';

const ids={habesha:'habesha_fortune_5_native',deluxe:'multi_hot_5_deluxe_native'};
const mediaReleases={habesha:'zplay-native-machines-20261119-habesha-r7',deluxe:'zplay-native-machines-20261121-mh5deluxe-r1'};
const digest=value=>createHash('sha256').update(value).digest('hex');
export async function prepareBrowserFixtures({build,output}){
 build=path.resolve(build);output=path.resolve(output);await mkdir(output,{recursive:true});
 const hook=registerHooks({resolve(specifier,context,next){const prefix='/'+releases.shared+'/';return specifier.startsWith(prefix)?next(pathToFileURL(path.join(build,'shared',specifier.slice(prefix.length))).href,context):next(specifier,context);}});
 try{
  const contracts=new Map();for(const [name,id]of Object.entries(ids))contracts.set(id,await import(pathToFileURL(path.join(build,name,'contract.mjs')).href));
  const shared=JSON.parse(await readFile(path.join(build,'shared-manifest.json'),'utf8')),reports=[];
  for(const [name,id]of Object.entries(ids)){
   const manifest=JSON.parse(await readFile(path.join(build,name+'-manifest.json'),'utf8')),resources={};
   for(const [packageName,entry]of [[name,manifest],['shared',shared]])for(const [filename,meta]of Object.entries(entry.assets)){
    const bytes=await readFile(path.join(build,packageName,filename));if(bytes.length!==meta.size||digest(bytes)!==meta.sha256)throw Error('FIXTURE_ASSET_MISMATCH:'+filename);
    resources['/'+entry.release+'/'+filename]={type:meta.type,size:meta.size,sha256:meta.sha256,...(/\.(mjs|js|css|json|txt|svg|html)$/.test(filename)?{body:bytes.toString('utf8')}:{url:'https://superwin-player.apdiy61.workers.dev/'+mediaReleases[name]+'/'+filename})};
   }
   resources['/player-v236/presence.63ed199a80b6c700.mjs']={type:'application/javascript',body:'// Isolated QA: real Player presence is intentionally inactive.\nexport {};\n'};
   const model=core.getGame(id),fixture=new FixtureSession(contracts),rounds={};
   for(const bet of model.betLevels){rounds[bet]={};for(const scenario of ['win','loss']){
    fixture.configure({action:'reset',scenario,delayMs:0});rounds[bet][scenario]=fixture.spin({gameId:id,bet,roundToken:randomUUID(),mathVersion:model.mathVersion},fixture.sessionId);
   }}
   const html=(await readFile(path.join(build,name,'index.html'),'utf8')).replace('</body>','<div style="position:fixed;top:0;left:0;right:0;z-index:999999;pointer-events:none;font:11px system-ui;text-align:center;background:#17202acc;color:#fff">ISOLATED QA · ZERO REAL WALLET</div></body>');
   const data={schema:1,name,gameId:id,origin:'https://'+name+'-resume72-qa.invalid',release:manifest.release,sharedRelease:shared.release,productionTransactions:0,html,resources,model,state:fixture.state(id),rounds,session:{authenticated:true,sessionId:'e'.repeat(64),currency:'ETB',balance:'1000.00'}};
   const file=path.join(output,name+'-browser-input.json');await writeFile(file,JSON.stringify(data));reports.push({name,file,bytes:Buffer.byteLength(JSON.stringify(data)),resources:Object.keys(resources).length,fixtureBets:model.betLevels.length});
  }
  return reports;
 }finally{hook.deregister();}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2),value=name=>args[args.indexOf(name)+1];console.log(JSON.stringify(await prepareBrowserFixtures({build:value('--build'),output:value('--out')}),null,2));
}
