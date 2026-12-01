// Source preparation only. No publication, network request or file mutation.
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createM40PinnedPresentationHandler} from '../pinned-worker.mjs';

export const M40_PRESENTATION_NAMESPACE='m40-20261201/';
const type='application/javascript+module';
const hash=source=>createHash('sha256').update(source).digest('hex');

export function buildM40PinnedPresentationEntry(){
 return [
  'import previous from "../old70-entry.mjs";',
  'export * from "../old70-entry.mjs";',
  'import {M40_UI_PREFIX} from "./worker.mjs";',
  'import {createM40PinnedPresentationHandler} from "./pinned-worker.mjs";',
  'import {pin} from "./config-pin.mjs";',
  'const handle=createM40PinnedPresentationHandler(pin);',
  'const descriptors=Object.getOwnPropertyDescriptors(previous),originalFetch=descriptors.fetch||{};',
  'descriptors.fetch={configurable:originalFetch.configurable??true,enumerable:originalFetch.enumerable??true,writable:originalFetch.writable??true,value:async function(request,env,ctx){',
  'if(new URL(request.url).pathname.startsWith(M40_UI_PREFIX)){const response=await handle(request,env,ctx);if(response!==null&&response!==undefined)return response;}',
  'return previous.fetch.call(previous,request,env,ctx);}};',
  'export default Object.create(Object.getPrototypeOf(previous),descriptors);',
  ''
 ].join('\n');
}

/** The immutable public configuration pin is supplied after the reviewed client
 * artifact has a commit. Only those three pin fields enter the Worker source.
 * The complete client configuration stays in its independently pinned artifact.
 */
export async function buildM40PinnedPresentationModules({pin}={}){
 if(!pin||typeof pin!=='object')throw Error('M40_PUBLIC_CONFIGURATION_PIN');
 const publicPin={url:pin.url,bytes:pin.bytes,sha256:pin.sha256};
 // Construction validates the same repository, immutable SHA, size and digest
 // contract as the deployed loader. It does not fetch until its handler runs.
 createM40PinnedPresentationHandler(publicPin);
 const [worker,pinnedWorker]=await Promise.all([
  readFile(new URL('../worker.mjs',import.meta.url),'utf8'),
  readFile(new URL('../pinned-worker.mjs',import.meta.url),'utf8')
 ]);
 const files=Object.freeze({
  [M40_PRESENTATION_NAMESPACE+'entry.mjs']:buildM40PinnedPresentationEntry(),
  [M40_PRESENTATION_NAMESPACE+'worker.mjs']:worker,
  [M40_PRESENTATION_NAMESPACE+'pinned-worker.mjs']:pinnedWorker,
  [M40_PRESENTATION_NAMESPACE+'config-pin.mjs']:'export const pin=Object.freeze('+JSON.stringify(publicPin)+');\n'
 });
 const modules=Object.freeze(Object.entries(files).map(([name,source])=>Object.freeze({name,type,bytes:Buffer.byteLength(source),sha256:hash(source)})));
 if(modules[0].bytes>=3000||modules[3].bytes>=1024)throw Error('M40_PRESENTATION_WRAPPER_SIZE');
 return Object.freeze({mainModule:M40_PRESENTATION_NAMESPACE+'entry.mjs',files,modules});
}
