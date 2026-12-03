import previous from './csar3-agent-entry.mjs';
export * from './csar3-agent-entry.mjs';
import {installOwnerFunding} from './owner-funding/agent-wrapper.mjs';
export default installOwnerFunding(previous);
