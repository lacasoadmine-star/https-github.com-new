import base from '../agent-creation-20261213/agent-entry.mjs';
import {installFinanceBoundary} from '../management-finance-20261214/boundary.mjs';
const previous=installFinanceBoundary(base);
export * from '../agent-creation-20261213/agent-entry.mjs';
import {enhancedBoundary} from './boundary.mjs';
export default enhancedBoundary(previous,{agent:true});
