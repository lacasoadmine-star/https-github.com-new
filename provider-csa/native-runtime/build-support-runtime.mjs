import {writeFile} from 'node:fs/promises';
import {serializedSupportBot} from '../server/support-bot.mjs';
import {originalSupport,repairSupportRuntime,installOwnerHttpBoundary} from './support-runtime.mjs';
const code='// Generated support update. Original private runtime is checked before replacement.\n'+
 'export const originalSupport='+JSON.stringify(originalSupport)+';\n'+
 'export const revisedSupport='+JSON.stringify(serializedSupportBot())+';\n'+
 'export '+repairSupportRuntime.toString()+'\nexport '+installOwnerHttpBoundary.toString()+'\n';
await writeFile(new URL('./support-runtime.mjs',import.meta.url),code);
