import {writeFile} from 'node:fs/promises';
import {serializedSupportBot} from '../server/support-bot.mjs';
import {originalSupport,originalGuard,strictGuard,repairSupportRuntime} from './support-runtime.mjs';
const code='// Generated support update. Original private runtime is checked before replacement.\n'+
 'export const originalSupport='+JSON.stringify(originalSupport)+';\n'+
 'export const revisedSupport='+JSON.stringify(serializedSupportBot())+';\n'+
 'export const originalGuard='+JSON.stringify(originalGuard)+';\n'+
 'export const strictGuard='+JSON.stringify(strictGuard)+';\n'+
 'export '+repairSupportRuntime.toString()+'\n';
await writeFile(new URL('./support-runtime.mjs',import.meta.url),code);
