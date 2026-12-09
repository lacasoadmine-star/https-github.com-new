import previous from '../entry.mjs';
export * from '../entry.mjs';
import {installPlayerServices as clientInstall,money,SERVICES_REVISION} from './client.mjs';
import {installPlayerServices} from './wrapper.mjs';
const client='export const SERVICES_REVISION='+JSON.stringify(SERVICES_REVISION)+';\nexport '+money.toString()+'\nexport '+clientInstall.toString();
export default installPlayerServices(previous,client);
