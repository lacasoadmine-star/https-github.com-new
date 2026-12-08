const aggregator='https://api.casinosoftwareaggregator.com';
const studio='https://eu-server.ssgportal.com';
const compact=value=>String(value).toLowerCase().replace(/[^a-z0-9]/g,'');
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
function nativeTarget(value,game){
 try{
  const url=new URL(value.replaceAll('&amp;','&'));
  if(url.origin!==studio||url.username||url.password||url.pathname!=='/GameLauncher/Loader.aspx'||
   !uuid.test(url.searchParams.get('Token')||'')||compact(url.searchParams.get('GameName'))!==compact(game.name))return null;
  return url.href;
 }catch{return null;}
}
async function smallDocument(response){
 const reader=response.body?.getReader();if(!reader)return '';
 const chunks=[];let size=0;
 try{for(;;){const{done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>98304)return '';chunks.push(value);}}
 finally{await reader.cancel().catch(()=>{});}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
 return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
}
// Resolve only a studio hand-off actually supplied by the authenticated
// aggregator. Never manufacture tokens, follow arbitrary hosts or open a
// second /v1/sessions request. Other studios retain their original launcher.
export async function studioLanding(value,game,{fetcher=fetch,now=Date.now}={}){
 const started=now(),original={url:value,route:'aggregator'};
 if(!/smartsoft/i.test(game.studio_name||game.studio||''))return {...original,ms:0};
 if(nativeTarget(value,game))return {url:value,route:'native',ms:0};
 try{
  const url=new URL(value);
  if(url.origin!==aggregator||!/^\/play\/[a-z0-9_-]{1,128}$/i.test(url.pathname)||url.search||url.hash)return {...original,ms:0};
  const response=await fetcher(url.href,{method:'GET',redirect:'manual',credentials:'omit',headers:{accept:'text/html'},signal:AbortSignal.timeout(1800)});
  if([301,302,303,307,308].includes(response.status)){
   const target=nativeTarget(response.headers.get('location')||'',game);await response.body?.cancel();
   if(target)return {url:target,route:'native',ms:now()-started};
  }else if(response.ok&&response.headers.get('content-type')?.includes('text/html')){
   const html=(await smallDocument(response)).replaceAll('\\/','/').replace(/\\u0026/gi,'&');
   const candidates=[...new Set([...html.matchAll(/https:\/\/eu-server\.ssgportal\.com\/GameLauncher\/Loader\.aspx\?[^\s"'<>\\]+/g)].map(match=>nativeTarget(match[0],game)).filter(Boolean))];
   if(candidates.length===1)return {url:candidates[0],route:'native',ms:now()-started};
   const mask=value=>value.split('?')[0].replace(/[a-z0-9_-]{9,}/gi,'[segment]');
   return {...original,ms:now()-started,diagnostic:{status:response.status,bytes:html.length,nativeReference:/ssgportal/i.test(html),fetchPaths:[...html.matchAll(/fetch\s*\(\s*['"`]([^'"`]+)['"`]/g)].slice(0,4).map(match=>mask(match[1])),scriptPaths:[...html.matchAll(/<script[^>]+src=['"]([^'"]+)['"]/g)].slice(0,4).map(match=>mask(match[1])),usesPost:/method\s*:\s*['"]POST/i.test(html)}};
  }else await response.body?.cancel();
 }catch{/* Keep the documented original launch URL on an unknown response. */}
 return {...original,ms:now()-started};
}
