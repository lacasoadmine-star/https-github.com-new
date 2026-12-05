import {createHash} from 'node:crypto';
import {gunzipSync,gzipSync} from 'node:zlib';
import {repairSupportRuntime,installOwnerHttpBoundary} from './support-runtime.mjs';
import http from 'node:http';
installOwnerHttpBoundary(http.Server);

// Verify the effective Railway configuration before the existing launcher runs.
const digest = '259d9152e82589700460b42fcb9522717b54fa3bfaaca341dc88af90dc2ba9f7';
const parts = [1, 2, 3, 4].map(index => process.env['SW_SERVER_' + index]);
if (parts.some(part => !part)) throw new Error('Native release source is incomplete');
const source = gunzipSync(Buffer.from(parts.join(''), 'base64'));
if (createHash('sha256').update(source).digest('hex') !== digest) {
  throw new Error('Wrong native release source');
}
if (process.env.SW_ADMIN_CREDIT || process.env.SW_OPERATOR_TOPUP) {
  throw new Error('Historical funding instructions must be cleared for this release');
}

// Keep the private runtime private. Replace only the reviewed copy anchors in
// memory before its original launcher reads it; no account or ledger operation.
const revised=Buffer.from(repairSupportRuntime(source.toString('utf8')));
const packed=gzipSync(revised).toString('base64');
const width=Math.ceil(packed.length/4);
for(let index=1;index<=4;index++) process.env['SW_SERVER_'+index]=packed.slice((index-1)*width,index*width);
console.log(JSON.stringify({event:'nextwin_support_copy_release',updated:true}));
