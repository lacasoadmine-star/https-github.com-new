import previous from '../staff-agent-entry.mjs';
export * from '../staff-agent-entry.mjs';
import {installAgentWorkspace} from './wrapper.mjs';
import {installPortalBoundary} from '../portal-boundary/session-guard.mjs';
export default installPortalBoundary(installAgentWorkspace(previous),{portal:'agent'});
