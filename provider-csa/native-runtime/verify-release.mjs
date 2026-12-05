import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';

// Verify the effective Railway configuration before the existing launcher runs.
const digest = '4e08ff13ce059f7bba002d2f13581473ff088126348ce7a2aaa6cf8d0290fb0b';
const parts = [1, 2, 3, 4].map(index => process.env['SW_SERVER_' + index]);
if (parts.some(part => !part)) throw new Error('Native release source is incomplete');
const source = gunzipSync(Buffer.from(parts.join(''), 'base64'));
if (createHash('sha256').update(source).digest('hex') !== digest) {
  throw new Error('Wrong native release source');
}
if (process.env.SW_ADMIN_CREDIT || process.env.SW_OPERATOR_TOPUP) {
  throw new Error('Historical funding instructions must be cleared for this release');
}
