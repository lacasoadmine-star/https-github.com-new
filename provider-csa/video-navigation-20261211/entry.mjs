import retained from '../stability-entry.mjs';
export * from '../stability-entry.mjs';
import {installVideoNavigation} from './client.mjs';
import {withVideoNavigation} from './wrapper.mjs';
const client='export '+installVideoNavigation.toString()+'\ninstallVideoNavigation();\n';
export default withVideoNavigation(retained,client);
