// Normalize only the existing HTML head. No extra requests or client observers.
const ownedMeta=new Set(['description','og:site_name','og:type','og:title','og:description','og:url','twitter:card']);
function attributes(tag){
 const values={};
 for(const match of tag.matchAll(/([^\s=<>\/]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g))values[match[1].toLowerCase()]=match[2]??match[3]??match[4];
 return values;
}
function withoutWebsite(value){
 if(Array.isArray(value))return value.map(withoutWebsite).filter(item=>item!==null);
 if(!value||typeof value!=='object')return value;
 const types=[value['@type']].flat().filter(Boolean);
 if(types.some(type=>/(?:^|[/#])WebSite$/.test(type)))return null;
 if(Array.isArray(value['@graph'])){
  const graph=withoutWebsite(value['@graph']);
  if(!graph.length)return null;
  return {...value,'@graph':graph};
 }
 return value;
}
export function normalizeIdentityHead(html,{title,extra,privatePortal=false}){
 const extraTags=[...extra.matchAll(/<(?:meta|link)\b[^>]*>/gi)].map(match=>attributes(match[0]));
 const managedMeta=new Set([...ownedMeta,...extraTags.map(attrs=>(attrs.name||attrs.property||'').toLowerCase())]);
 const hasManifest=extraTags.some(attrs=>attrs.rel==='manifest');
 return html.replace(/(<head\b[^>]*>)([\s\S]*?)(<\/head\s*>)/i,(_,open,head,close)=>{
  const cleaned=head.replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script\s*>|<style\b[^>]*>[\s\S]*?<\/style\s*>|<title\b[^>]*>[\s\S]*?<\/title\s*>|<(?:meta|link)\b[^>]*>/gi,tag=>{
   if(/^<title\b/i.test(tag))return '';
   if(/^<(?:meta|link)\b/i.test(tag)){
    const attrs=attributes(tag),key=(attrs.name||attrs.property||'').toLowerCase(),rels=(attrs.rel||'').toLowerCase().split(/\s+/);
    if(/^<meta\b/i.test(tag)&&(managedMeta.has(key)||(privatePortal&&key==='robots')))return '';
    if(/^<link\b/i.test(tag)&&(rels.includes('canonical')||rels.includes('icon')||(hasManifest&&rels.includes('manifest'))))return '';
    return tag;
   }
   if(/^<script\b/i.test(tag)){
    const attrs=attributes(tag.slice(0,tag.indexOf('>')+1));
    if(attrs.src&&/^\/(?:seo-title|_superwin-brand)\.js(?:\?|$)/.test(attrs.src))return '';
    if(attrs.type?.toLowerCase()!=='application/ld+json')return tag;
    try{
     const body=tag.slice(tag.indexOf('>')+1,tag.toLowerCase().lastIndexOf('</script'));
     const original=JSON.parse(body),next=withoutWebsite(original);
     if(next===null||Array.isArray(next)&&!next.length)return '';
     if(JSON.stringify(next)===JSON.stringify(original))return tag;
     return '<script type="application/ld+json">'+JSON.stringify(next).replaceAll('<','\\u003c')+'</script>';
    }catch{return tag;}
   }
   return tag;
  });
  const safeTitle=title.replaceAll('&','&amp;').replaceAll('<','&lt;');
  return open+cleaned+'<title>'+safeTitle+'</title>'+extra+close;
 });
}
export async function identityResponse(response,options){
 const headers=new Headers(response.headers);
 headers.delete('content-length');headers.delete('etag');headers.delete('content-encoding');
 headers.set('x-superwin-identity','20261208-r3');
 if(options.privatePortal){headers.set('x-robots-tag','noindex, nofollow');headers.set('cache-control','private, no-store');}
 return new Response(normalizeIdentityHead(await response.text(),options),{status:response.status,statusText:response.statusText,headers});
}
