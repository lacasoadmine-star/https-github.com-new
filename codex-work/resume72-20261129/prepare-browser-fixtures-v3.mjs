// Offline only: emit compact input and executable Browser Rendering script.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {registerHooks} from 'node:module';
import {createHash,randomUUID} from 'node:crypto';
import {FixtureSession,core} from '../native72-20261119/qa/fixtures.mjs';
import {createFixtureTransportV3,runBrowserFixtureV3} from './browser-fixture-qa-v3.mjs';
import {releasePins} from './release/dedicated-release-pins.mjs';

const digest=value=>createHash('sha256').update(value).digest('hex');
const ids={habesha:'habesha_fortune_5_native',deluxe:'multi_hot_5_deluxe_native'};
const assert=(ok,message)=>{if(!ok)throw Error(message);};
export function browserFixtureScriptV3(data){
 return 'async ({page,context})=>{\nconst createFixtureTransportV3='+createFixtureTransportV3.toString()+';\nconst runBrowserFixtureV3='
  +runBrowserFixtureV3.toString()+';\nreturn runBrowserFixtureV3({page,context},'+JSON.stringify(data)+');\n}\n';
}
export async function prepareBrowserFixturesV3({build,output}){
 build=path.resolve(build);output=path.resolve(output);await mkdir(output,{recursive:true});
 const shared=JSON.parse(releasePins.shared.inlineManifest),sharedBytes=await readFile(path.join(build,'shared-manifest.json'));
 assert(sharedBytes.length===releasePins.shared.manifestSize&&digest(sharedBytes)===releasePins.shared.manifestSha256,'SHARED_MANIFEST_PIN');
 const hook=registerHooks({resolve(specifier,context,next){const prefix='/'+shared.release+'/';return specifier.startsWith(prefix)?next(pathToFileURL(path.join(build,'shared',specifier.slice(prefix.length))).href,context):next(specifier,context);}});
 try{
  const contracts=new Map();for(const [name,id]of Object.entries(ids))contracts.set(id,await import(pathToFileURL(path.join(build,name,'contract.mjs')).href));
  const report=[];
  for(const [name,gameId]of Object.entries(ids)){
   const pin=releasePins.games.find(p=>p.gameId===gameId),raw=await readFile(path.join(build,name+'-manifest.json'));
   assert(pin&&raw.length===pin.manifestSize&&digest(raw)===pin.manifestSha256,'GAME_MANIFEST_PIN:'+name);
   const manifest=JSON.parse(raw),resources={};
   for(const [directory,entry]of [[name,manifest],['shared',shared]])for(const [filename,meta]of Object.entries(entry.assets)){
    assert(!filename.includes('\\')&&!path.posix.isAbsolute(filename)&&!filename.split('/').some(part=>!part||part==='.'||part==='..'),'ASSET_NAME');
    const bytes=await readFile(path.join(build,directory,filename));assert(bytes.length===meta.size&&digest(bytes)===meta.sha256,'ASSET_BYTES:'+filename);
    resources['/'+entry.release+'/'+filename]={size:meta.size,sha256:meta.sha256,type:meta.type};
   }
   const html=await readFile(path.join(build,name,'index.html'));
   const expected=manifest.htmlTemplate.replace('{{GAME}}',gameId).replace('{{PRESENTATION_GAME}}',gameId)
    .replace('</body>','<script type="module" src="'+releasePins.presencePath+'"></script></body>');
   assert(html.equals(Buffer.from(expected)),'CANONICAL_HTML_PIN:'+name);
   const model=core.getGame(gameId),probeBet=model.betLevels[0],fixture=new FixtureSession(contracts),rounds={};
   for(const scenario of ['win','loss']){fixture.configure({action:'reset',scenario,delayMs:0});rounds[scenario]=fixture.spin({gameId,bet:probeBet,roundToken:randomUUID(),mathVersion:model.mathVersion},fixture.sessionId);}
   const data={schema:3,name,gameId,origin:'https://'+name+'-resume72-qa.invalid',productionOrigin:'https://superwin-player.apdiy61.workers.dev',
    canonicalPath:'/games/'+gameId,release:manifest.release,sharedRelease:shared.release,presencePath:releasePins.presencePath,productionTransactions:0,
    document:{size:html.length,sha256:digest(html),type:'text/html; charset=utf-8'},resources,probeBet,model,state:fixture.state(gameId),rounds,
    session:{authenticated:true,sessionId:'e'.repeat(64),currency:'ETB',balance:'1000.00'},
    manifestPins:[pin,releasePins.shared].map(({release,manifestSize:size,manifestSha256:sha256})=>({release,size,sha256}))};
   // Validate before emitting. This constructs no page and makes no request.
   createFixtureTransportV3(data,{});
   const input=JSON.stringify(data),script=browserFixtureScriptV3(data);
   assert(Buffer.byteLength(script)<200000,'PAYLOAD_BUDGET');
   const inputFile=path.join(output,name+'-browser-input-v3.json'),scriptFile=path.join(output,name+'-browser-qa-v3.js');
   await writeFile(inputFile,input);await writeFile(scriptFile,script);
   report.push({name,inputFile,scriptFile,inputBytes:Buffer.byteLength(input),scriptBytes:Buffer.byteLength(script),scriptSha256:digest(script),
    pinnedAssets:Object.keys(resources).length,document:data.document,probeBet,receiptFixtures:2,productionTransactions:0,networkCalls:0});
  }
  return report;
 }finally{hook.deregister();}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2),value=name=>{const at=args.indexOf(name);if(at<0||!args[at+1])throw Error('MISSING_OPTION:'+name);return args[at+1];};
 console.log(JSON.stringify(await prepareBrowserFixturesV3({build:value('--build'),output:value('--out')}),null,2));
}
