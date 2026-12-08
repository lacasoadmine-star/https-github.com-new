import previous from '../csar1/entry.mjs';
export * from '../csar1/entry.mjs';
import {installPortalBoundary} from './session-guard.mjs';
export default installPortalBoundary(previous,{portal:'player'});
