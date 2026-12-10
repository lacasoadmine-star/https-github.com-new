// The complete Provider136 release stays byte-identical in the deployment.
import retained from './stability-entry.mjs';
export * from './stability-entry.mjs';
import {installLaunchRecovery} from './launch-recovery.mjs';
export default installLaunchRecovery(retained);
