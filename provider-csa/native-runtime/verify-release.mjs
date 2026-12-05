import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';

// Verify the effective Railway configuration before the existing launcher runs.
const digest = '036d24a0f3c861386a7b89ea2321871e93bb065d880725883c13b9c4d0c26ec2';
const parts = [1, 2, 3, 4].map(index => process.env['SW_SERVER_' + index]);
if (parts.some(part => !part)) throw new Error('Native release source is incomplete');
const source = gunzipSync(Buffer.from(parts.join(''), 'base64'));
if (createHash('sha256').update(source).digest('hex') !== digest) {
  throw new Error('Wrong native release source');
}
if (process.env.SW_ADMIN_CREDIT || process.env.SW_OPERATOR_TOPUP) {
  throw new Error('Historical funding instructions must be cleared for this release');
}
