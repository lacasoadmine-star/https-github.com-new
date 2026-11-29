// Offline only. Exact candidate files are either inline or mapped to identical
// verified R1 bytes. No candidate source is rewritten and no endpoint is called.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {createFixtureTransportV3} from './browser-fixture-qa-v3.mjs';
import {browserFixtureScriptV3} from './prepare-browser-fixtures-v3.mjs';

const RELEASE='zplay-native-machines-20261129-habesha-r2';
const SOURCE_RELEASE='zplay-native-machines-20261129-habesha-r1';
const SHARED_RELEASE='zplay-native-shared-20261129-r1';
const GAME_ID='habesha_fortune_5_native';
const PRESENCE='/player-v236/presence.63ed199a80b6c700.mjs';
const MAX_SCRIPT_BYTES=512*1024;
const LIVE_PINS=Object.freeze({
 habesha:{release:SOURCE_RELEASE,size:76210,sha256:'4e64eaff9e7eddb33e08af95d63e5a06c85fc222e62966faeb8ec326d60c84c6'},
 shared:{release:SHARED_RELEASE,size:2523,sha256:'6d2b45a1a8afc6da87441b2e510af7b18a64d5adbc2e3a8f814f3ba1f0bd60ca'},
});
const digest=value=>createHash('sha256').update(value).digest('hex');
const assert=(ok,message)=>{if(!ok)throw Error(message);};
const filenameValid=name=>typeof name==='string'&&name.length>0&&!/[?#%\\]/.test(name)
 &&!path.posix.isAbsolute(name)&&name.split('/').every(part=>part&&part!=='.'&&part!=='..');
const compact=pin=>({size:pin.size,sha256:pin.sha256,type:pin.type});
const bytesMatch=(bytes,pin)=>pin&&Number.isSafeInteger(pin.size)&&pin.size>0
 &&/^[a-f0-9]{64}$/.test(pin.sha256)&&typeof pin.type==='string'&&bytes.length===pin.size&&digest(bytes)===pin.sha256;
const htmlFrom=manifest=>manifest.htmlTemplate.replace('{{GAME}}',GAME_ID).replace('{{PRESENTATION_GAME}}',GAME_ID)
 .replace('</body>','<script type="module" src="'+PRESENCE+'"></script></body>');

export function mapHabeshaCandidateResource({filename,pin,bytes,livePin,scope='habesha'}){
 assert(filenameValid(filename)&&['habesha','shared'].includes(scope),'CANDIDATE_ASSET_NAME');
 assert(Buffer.isBuffer(bytes)&&bytesMatch(bytes,pin),'CANDIDATE_ASSET_BYTES:'+filename);
 const resourcePath='/'+(scope==='habesha'?RELEASE:SHARED_RELEASE)+'/'+filename;
 if(livePin&&livePin.size===pin.size&&livePin.sha256===pin.sha256&&livePin.type===pin.type){
  return{path:resourcePath,pin:{...compact(pin),sourcePath:'/'+(scope==='habesha'?SOURCE_RELEASE:SHARED_RELEASE)+'/'+filename},inline:null};
 }
 assert(scope==='habesha','CANDIDATE_SHARED_CHANGED');
 const encoding=pin.type==='image/png'?'base64':/^(?:text\/|application\/(?:javascript|json))/.test(pin.type)?'utf8':null;
 assert(encoding&&pin.size<=262144,'CANDIDATE_INLINE_TYPE_OR_BUDGET:'+filename);
 if(encoding==='base64')assert(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),'CANDIDATE_PNG_SIGNATURE:'+filename);
 const body=bytes.toString(encoding);assert(Buffer.from(body,encoding).equals(bytes),'CANDIDATE_TEXT_ENCODING:'+filename);
 return{path:resourcePath,pin:compact(pin),inline:{encoding,body}};
}

export async function prepareHabeshaCandidateV3({build,liveBuild,baselineInput,output}){
 build=path.resolve(build);liveBuild=path.resolve(liveBuild);output=path.resolve(output);
 const [candidateRaw,sharedRaw,liveRaw,liveSharedRaw,inputRaw]=await Promise.all([
  readFile(path.join(build,'habesha-manifest.json')),readFile(path.join(build,'shared-manifest.json')),
  readFile(path.join(liveBuild,'habesha-manifest.json')),readFile(path.join(liveBuild,'shared-manifest.json')),readFile(path.resolve(baselineInput)),
 ]);
 const candidate=JSON.parse(candidateRaw),shared=JSON.parse(sharedRaw),live=JSON.parse(liveRaw),data=JSON.parse(inputRaw);
 for(const [raw,pin]of [[liveRaw,LIVE_PINS.habesha],[liveSharedRaw,LIVE_PINS.shared]])
  assert(raw.length===pin.size&&digest(raw)===pin.sha256,'VERIFIED_R1_MANIFEST_PIN:'+pin.release);
 assert(sharedRaw.equals(liveSharedRaw),'CANDIDATE_SHARED_MANIFEST_CHANGED');
 assert(candidate.release===RELEASE&&candidate.gameId===GAME_ID&&live.release===SOURCE_RELEASE&&shared.release===SHARED_RELEASE,'CANDIDATE_IDENTITY');
 assert(data.release===SOURCE_RELEASE&&data.name==='habesha'&&data.gameId===GAME_ID&&data.presencePath===PRESENCE&&!data.candidate,'BASELINE_FIXTURE_IDENTITY');
 createFixtureTransportV3(data,{});
 const expectedBaseline={};
 for(const manifest of [live,shared])for(const [filename,pin]of Object.entries(manifest.assets)){
  assert(filenameValid(filename),'BASELINE_ASSET_NAME');expectedBaseline['/'+manifest.release+'/'+filename]=compact(pin);
 }
 assert(Object.keys(data.resources).length===Object.keys(expectedBaseline).length,'BASELINE_RESOURCE_COUNT');
 for(const [name,pin]of Object.entries(expectedBaseline))assert(data.resources[name]
  &&data.resources[name].size===pin.size&&data.resources[name].sha256===pin.sha256&&data.resources[name].type===pin.type,'BASELINE_RESOURCE_PIN:'+name);
 for(const pin of Object.values(LIVE_PINS))assert(data.manifestPins.some(value=>value.release===pin.release&&value.size===pin.size&&value.sha256===pin.sha256),'BASELINE_MANIFEST_PIN');
 const baselineHtml=await readFile(path.join(liveBuild,'habesha','index.html'));
 assert(baselineHtml.equals(Buffer.from(htmlFrom(live)))&&bytesMatch(baselineHtml,data.document),'BASELINE_HTML_PIN');
 const html=await readFile(path.join(build,'habesha','index.html'));
 assert(html.equals(Buffer.from(htmlFrom(candidate))),'CANDIDATE_HTML_PIN');
 const resources={},inlineBodies={},mapping=[];
 for(const [scope,manifest,old]of [['habesha',candidate,live],['shared',shared,shared]])for(const [filename,pin]of Object.entries(manifest.assets)){
  assert(filenameValid(filename),'CANDIDATE_ASSET_NAME');
  const bytes=await readFile(path.join(build,scope,filename));
  const item=mapHabeshaCandidateResource({filename,pin,bytes,livePin:old.assets[filename],scope});
  resources[item.path]=item.pin;if(item.inline)inlineBodies[item.path]=item.inline;
  mapping.push({path:item.path,...item.pin,transport:item.inline?'inline':'public-r1',...(item.inline?{encoding:item.inline.encoding}:{})});
 }
 data.release=RELEASE;data.resources=resources;data.document={size:html.length,sha256:digest(html),type:'text/html; charset=utf-8'};
 inlineBodies[data.canonicalPath]={encoding:'utf8',body:html.toString('utf8')};
 const manifestPin={release:RELEASE,size:candidateRaw.length,sha256:digest(candidateRaw)};
 data.manifestPins=[manifestPin,LIVE_PINS.shared];
 data.candidate={schema:'zplay/habesha-candidate/v1',sourceRelease:SOURCE_RELEASE,manifestPin,inlineBodies};
 const transport=createFixtureTransportV3(data,{});
 // Verify every inline body now, including artwork not requested in a capture.
 for(const resourcePath of Object.keys(inlineBodies))await transport.readResource(resourcePath);
 transport.close();
 const input=JSON.stringify(data),script=browserFixtureScriptV3(data),scriptBytes=Buffer.byteLength(script);
 assert(scriptBytes<=MAX_SCRIPT_BYTES,'CANDIDATE_SCRIPT_BUDGET:'+scriptBytes);
 const inlineTextBytes=Object.entries(inlineBodies).filter(([,item])=>item.encoding==='utf8')
  .reduce((sum,[resourcePath])=>sum+(resourcePath===data.canonicalPath?data.document:resources[resourcePath]).size,0);
 const inlinePngBytes=Object.entries(inlineBodies).filter(([,item])=>item.encoding==='base64').reduce((sum,[resourcePath])=>sum+resources[resourcePath].size,0);
 const inputFile=path.join(output,'habesha-candidate-input-v3.json'),scriptFile=path.join(output,'habesha-candidate-qa-v3.js');
 const report={schema:'zplay/habesha-candidate-preparation/v1',release:RELEASE,sourceRelease:SOURCE_RELEASE,
  inputFile,scriptFile,inputBytes:Buffer.byteLength(input),scriptBytes,scriptSha256:digest(script),inputSha256:digest(input),
  maximumScriptBytes:MAX_SCRIPT_BYTES,targetScriptBytes:200000,inlineFiles:Object.keys(inlineBodies).length,inlineTextBytes,inlinePngBytes,
  encodedInlineBodyBytes:Object.values(inlineBodies).reduce((sum,item)=>sum+Buffer.byteLength(item.body),0),
  mappedPublicFiles:mapping.filter(item=>item.transport==='public-r1').length,manifestPin,liveManifestPins:LIVE_PINS,
  budgetExplanation:scriptBytes>200000?'Exact changed candidate UTF-8 source and newly pinned PNG sprites exceed the 200 KB target; all other files use R1 GETs, and the complete script remains within the explicit 512 KiB ceiling.':'Within the 200 KB target.',
  viewports:[{width:390,height:844},{width:360,height:800},{width:1280,height:800}],financialScenarioRuns:1,
  expectedFixtureSpinPosts:2,expectedAcceptedFixtureRounds:1,productionTransactions:0,networkCalls:0,
  document:data.document,mapping,status:'PREPARED_NOT_BROWSER_ACCEPTED'};
 await mkdir(output,{recursive:true});
 await writeFile(inputFile,input);await writeFile(scriptFile,script);
 const reportFile=path.join(output,'habesha-candidate-preparation-v3.json');await writeFile(reportFile,JSON.stringify(report,null,2)+'\n');
 return{...report,reportFile,mapping:undefined};
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2),value=name=>{const at=args.indexOf(name);if(at<0||!args[at+1])throw Error('MISSING_OPTION:'+name);return args[at+1];};
 console.log(JSON.stringify(await prepareHabeshaCandidateV3({build:value('--build'),liveBuild:value('--live-build'),baselineInput:value('--baseline-input'),output:value('--out')}),null,2));
}
