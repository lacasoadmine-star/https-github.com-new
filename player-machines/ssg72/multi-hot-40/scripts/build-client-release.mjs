// Offline packaging only. Existing accounts, remote services and assets are never mutated.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,dirname,relative} from 'node:path';
import {createHash} from 'node:crypto';
import {createM40PresentationHandler} from '../worker.mjs';
const dir=fileURLToPath(new URL('../',import.meta.url)),repo=resolve(dir,'../../..'),prefix='/native-ui/m40/r1/';
const sha=value=>createHash('sha256').update(value).digest('hex'),files={},pins=new Map(),seen=new Set();
function embedded(path,source,mime){const bytes=Buffer.from(source);if(pins.has(path))throw Error('Duplicate release path');files[path]=source;pins.set(path,{path,bytes:bytes.length,sha256:sha(bytes),mime});}
async function moduleFile(file){const rel=relative(repo,file);if(rel.startsWith('..'))throw Error('Module escapes project');if(seen.has(rel))return;seen.add(rel);const source=(await readFile(file,'utf8')).replaceAll('/native-ui/m40/',prefix);embedded(prefix+rel,source,'text/javascript; charset=utf-8');for(const item of source.matchAll(/(?:from\s*|import\s*)['"](\.[^'"]+)['"]/g))await moduleFile(resolve(dirname(file),item[1]));}
const html=(await readFile(dir+'/native-page.html','utf8')).replaceAll('/native-ui/m40/',prefix);
if(/GenericSlotApi|googletagmanager|ssgportal|__VIEWSTATE/.test(html))throw Error('Excluded provider integration entered release');
embedded(prefix+'Slots/MultiHot40/Game.aspx',html,'text/html; charset=utf-8');
embedded(prefix+'native-locale.js',await readFile(dir+'/native-locale.js','utf8'),'text/javascript; charset=utf-8');
await moduleFile(dir+'/native-entry.mjs');
for(const name of ['native-globals.js','native-audio-compat.js','native-shell.css','native-menu.css','native-prompt.css'])embedded(prefix+'player-machines/ssg72/multi-hot-40/'+name,(await readFile(dir+'/'+name,'utf8')).replaceAll('/native-ui/m40/',prefix),name.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8');
embedded(prefix+'Content/Scripts/New/MultiHot40.js',await readFile(dir+'/native-display-source.js','utf8'),'text/javascript; charset=utf-8');
const references=[...JSON.parse(await readFile(dir+'/reference-resources.json','utf8')),...JSON.parse(await readFile(dir+'/official-shell-resources.json','utf8'))];
for(const item of references){const url=new URL(item.url),slotPath=url.pathname.split('/SlotsDemo/Content/')[1],launcherPath=url.pathname.split('/GameLauncher/Content/')[1],rel=slotPath??launcherPath;if(url.origin!=='https://static.ssg-public.com'||!rel||url.search||url.hash)throw Error('Invalid public reference pin');const path=prefix+(slotPath?'Content/':'LauncherContent/')+rel;if(pins.has(path))continue;pins.set(path,{path,url:item.url,sha256:item.sha256,bytes:item.bytes,mime:item.mime});}
const manifest=[...pins.values()].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0),config={schema:'superwin/m40-native-client-configuration/v1',manifest,files};
createM40PresentationHandler(config);
for(const pin of manifest)if(Object.hasOwn(files,pin.path)){const bytes=Buffer.from(files[pin.path]);if(bytes.length!==pin.bytes||sha(bytes)!==pin.sha256)throw Error('Embedded pin mismatch');}
const source=JSON.stringify(config);await mkdir(dir+'/release',{recursive:true});
await writeFile(dir+'/release/client-config.json',source);await writeFile(dir+'/release/client-config.mjs','export const manifest='+JSON.stringify(manifest)+';\nexport const files='+JSON.stringify(files)+';\n');await writeFile(dir+'/release/resource-manifest.json',JSON.stringify(manifest,null,2)+'\n');
const report={schema:'superwin/m40-native-client-package/v1',prefix,resources:manifest.length,embedded:Object.keys(files).length,upstream:manifest.length-Object.keys(files).length,configurationArtifactBytes:Buffer.byteLength(source),configurationArtifactSha256:sha(source),upstreamFinancialClientsIncluded:false,providerPrivateRngVerified:false,protectedModulesChanged:0,published:false};
await writeFile(dir+'/release/client-package.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
