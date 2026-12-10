import previous from '../stability-entry.mjs';
export * from '../stability-entry.mjs';
import{installPaymentTerms}from './player-client.mjs';
import{installPaymentScopeBoundary}from './provider-boundary.mjs';
export default installPaymentScopeBoundary(previous,'('+installPaymentTerms.toString()+')();');
