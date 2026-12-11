import previous from '../core-owner/agent-entry.mjs';
export * from '../core-owner/agent-entry.mjs';
import {installManagementBoundary} from './boundary.mjs';
export default installManagementBoundary(previous);
