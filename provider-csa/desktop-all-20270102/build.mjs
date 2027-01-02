import {readFileSync as read,writeFileSync as write,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join,resolve,dirname} from 'node:path';
const [root,target]=process.argv.slice(2);
if(!root||!target||resolve(root)===resolve(target))throw Error('Provide v260 source and a separate build directory');
const hashes=JSON.parse(read(new URL('./base.json',import.meta.url)));
const sha=s=>createHash('sha256').update(s).digest('hex');
const modules={};
for(const [k,h] of Object.entries(hashes)){
 const s=read(join(root,k),'utf8');
 if(sha(s)!==h)throw Error('Expected verified v260 module '+k);
 modules[k]=s;
}
const worker='worker.mjs',session='etb-session.mjs',shell='play-shell.mjs';
function edit(k,a,b,n=1){
 if(modules[k].split(a).length!==n+1)throw Error('Review anchor '+a);
 modules[k]=modules[k].replaceAll(a,b);
}
// Every session entry point goes through the same server-side choice.
// Do not rewrite device capability fields in the provider catalogue.
const from=modules[session].indexOf('// A title'),to=modules[session].indexOf('// No tokens');
if(from<0||to<=from)throw Error('Review device policy');
edit(session,modules[session].slice(from,to),`// Use the desktop client for every new game, including on a touch device.
export function launchDevice(){return 'desktop';}

`);
edit(worker,"device:launchDevice(g,request,b.device)","device:launchDevice()");
const detection=modules[worker].split('\n').filter(line=>line.includes('const mobile=request.headers.get('));
if(detection.length!==1)throw Error('Review browser detection');
edit(worker,detection[0]+'\n','');
edit(worker,"device:mobile?'mobile':'desktop'","device:launchDevice()",2);
edit(worker,"return coalesceLaunch(env,request,b,direct,","return coalesceLaunch(env,request,{...b,device:launchDevice()},direct,");
const css=read(new URL('./desktop.css',import.meta.url),'utf8');
const version='desktop-layout-20270102-r1';
const before="if(name==='play-session.css'&&url.searchParams.get('v')==='etb-fit-20270102-r1')";
edit(worker,before,`if(name==='play-session.css'&&url.searchParams.get('v')==='${version}')return new Response(request.method==='HEAD'?null:${JSON.stringify(css)},{headers:{'content-type':'text/css; charset=utf-8','cache-control':'public, max-age=31536000, immutable','x-content-type-options':'nosniff'}});
   ${before}`);
// Keep the original shell stylesheet and every prefetch URL available.
const style='<link rel="stylesheet" href="/csa-assets-r3/play-session.css?v=etb-fit-20270102-r1">';
edit(shell,style,style+'<link rel="stylesheet" href="/csa-assets-r3/play-session.css?v='+version+'">');
edit(shell,'width=device-width,initial-scale=1,viewport-fit=cover','width=1024,viewport-fit=cover');
const after={};
for(const [k,s] of Object.entries(modules)){
 const path=join(target,k);
 mkdirSync(dirname(path),{recursive:true});write(path,s);after[k]=sha(s);
}
write(join(target,'manifest.json'),JSON.stringify({before:hashes,after},null,2));
console.log('Compared to v260:',Object.keys(after).filter(k=>after[k]!==hashes[k]));
