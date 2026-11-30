// Lossless evidence restore. Existing files are verified, never overwritten.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';

const here=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(here,'../../..');
const bundle=JSON.parse(await readFile(path.join(here,'habesha491-and-r3.json'),'utf8'));
assert.equal(bundle.schema,'zplay/verified-media-bundle/v1');
assert.equal(bundle.media.length,bundle.count);
const allowed='codex-work/resume72-20261129/';
for(const item of bundle.media){
 assert(item.path.startsWith(allowed)&&!item.path.includes('..')&&item.path.endsWith('.jpg'));
 const bytes=Buffer.from(item.base64,'base64');
 assert.equal(bytes.length,item.size);
 assert.equal(createHash('sha256').update(bytes).digest('hex'),item.sha256);
 const target=path.resolve(root,item.path);
 assert(target.startsWith(path.resolve(root,allowed)+path.sep));
 try{assert.deepEqual(await readFile(target),bytes,'Existing evidence differs: '+item.path);}
 catch(error){if(error.code!=='ENOENT')throw error;await mkdir(path.dirname(target),{recursive:true});await writeFile(target,bytes,{flag:'wx'});}
}
console.log('Verified/restored '+bundle.count+' original evidence images.');
