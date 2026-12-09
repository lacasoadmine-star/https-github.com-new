import previous from '../agent-workspace/entry.mjs';
export * from '../agent-workspace/entry.mjs';
import{installOwnerAccountApi}from'./agent-boundary.mjs';
export default installOwnerAccountApi(previous);
