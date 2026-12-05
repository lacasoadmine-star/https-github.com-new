// Memory-bounded replacement of owned modules in a large existing Worker.
// Bodies are retained as Uint8Array views, including all binary assets.
export function multipartParts(raw){
 const dec=new TextDecoder(),enc=new TextEncoder();
 const index=(needle,start=0)=>{for(let at=start;(at=raw.indexOf(needle[0],at))!==-1;at++){let matches=true;for(let j=1;j<needle.length;j++)if(raw[at+j]!==needle[j]){matches=false;break;}if(matches)return at;}return -1;};
 const first=index(enc.encode('\r\n'));if(first<3||first>300)throw Error('MULTIPART_BOUNDARY_INVALID');
 const boundary=dec.decode(raw.subarray(2,first)),marker=enc.encode('\r\n--'+boundary),separator=enc.encode('\r\n\r\n');
 const parts=[];let at=first+2;
 while(at<raw.length){const end=index(separator,at);if(end<0||end-at>32768)throw Error('MULTIPART_HEADER_INVALID');const header=dec.decode(raw.subarray(at,end));const name=/\bname="([^"]+)"/.exec(header)?.[1];if(!name)throw Error('MULTIPART_NAME_MISSING');const next=index(marker,end+4);if(next<0)throw Error('MULTIPART_END_MISSING');parts.push({name,header,body:raw.subarray(end+4,next)});at=next+marker.length;if(raw[at]===45&&raw[at+1]===45)break;if(raw[at]!==13||raw[at+1]!==10)throw Error('MULTIPART_SEPARATOR_INVALID');at+=2;}
 if(new Set(parts.map(p=>p.name)).size!==parts.length)throw Error('MULTIPART_DUPLICATE_MODULE');return parts;
}
export function replacementStream(parts,metadata,replacements){
 const encoder=new TextEncoder(),boundary='csa-release-'+crypto.randomUUID(),chunks=[];
 function append(name,body,type,filename=true){chunks.push(encoder.encode('--'+boundary+'\r\nContent-Disposition: form-data; name="'+name+'"'+(filename?'; filename="'+name+'"':'')+'\r\nContent-Type: '+type+'\r\n\r\n'),typeof body==='string'?encoder.encode(body):body,encoder.encode('\r\n'));}
 append('metadata',JSON.stringify(metadata),'application/json',false);
 const seen=new Set();for(const p of parts){if(p.name==='metadata')continue;seen.add(p.name);const source=replacements[p.name],type=/content-type:\s*([^\r\n]+)/i.exec(p.header)?.[1]||(/\.(mjs|js)$/.test(p.name)?'application/javascript+module':p.name.endsWith('.wasm')?'application/wasm':'application/octet-stream');append(p.name,source??p.body,source!==undefined&&/\.(?:mjs|js)$/.test(p.name)?'application/javascript+module':type);}
 for(const[name,source]of Object.entries(replacements))if(!seen.has(name))append(name,source,'application/javascript+module');chunks.push(encoder.encode('--'+boundary+'--\r\n'));let i=0;
 return{body:new ReadableStream({pull(controller){i<chunks.length?controller.enqueue(chunks[i++]):controller.close();}}),contentType:'multipart/form-data; boundary='+boundary,moduleCount:parts.filter(p=>p.name!=='metadata').length+Object.keys(replacements).filter(k=>!seen.has(k)).length};
}
