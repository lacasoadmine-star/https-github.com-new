import {readFileSync as read,writeFileSync as write,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {dirname,join} from 'node:path';
import {build} from './build.mjs';
const [path,out,mode]=process.argv.slice(2);
const orig=JSON.parse(read(path));
const hash=s=>createHash('sha256').update(s).digest('hex');
const summarize=d=>Object.fromEntries(Object.entries(d).map(([k,v])=>[k,hash(v)]));
if(hash(orig['worker.mjs'])!=='d2357a519be09339131ca88556f2f6147706fde58bf7e1ad72d21b7135214a22'||hash(orig['catalogue.mjs'])!=='3752dae4d1b79938e9e7df695d74d7cb5a33194afcfd14dbece1812b7407930d')throw Error();
const next=build(orig,read(new URL('./etb-session.mjs',import.meta.url),'utf8'),mode==='strict');
for(const [k,v] of Object.entries(next)){
 if(!/^[a-zA-Z0-9_/-]+\.mjs$/.test(k)||k.startsWith('/'))throw Error(k);
 const file=join(out,k);
 mkdirSync(dirname(file),{recursive:true});write(file,v);
}
write(out+'/manifest.json',JSON.stringify({before:summarize(orig),after:summarize(next)}));
console.log(Object.keys(next).filter(k=>orig[k]!==next[k]));
