import previous from './entry.mjs';
export * from './entry.mjs';
import {handleRequestGate} from './security/gate.mjs';
import {installNextwin} from './nextwin-deposits-edge.mjs';
import {assets} from './nextwin-deposits-assets.mjs';
export default installNextwin(previous,{guard:handleRequestGate,assets});
