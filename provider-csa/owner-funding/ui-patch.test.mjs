import test from 'node:test';
import assert from 'node:assert/strict';
import {SWCanFund,SWFundingAmount,patchOwnerFundingUi} from './ui-patch.mjs';

test('only the active Lacaso owner sees credit creation',()=>{
 const lacaso={role:'owner',status:'active',username:'lacaso',public_id:100002};
 assert.equal(SWCanFund(lacaso),true);
 assert.equal(SWCanFund({...lacaso,public_id:'100002'}),true);
 assert.equal(SWCanFund({...lacaso,status:undefined}),true);
 for(const change of [{public_id:100003},{username:'other'},{role:'agent'},{role:'player'},{status:'blocked'}])assert.equal(SWCanFund({...lacaso,...change}),false);
 assert.equal(SWCanFund(null),false);
});

test('the displayed million is normalized without accepting malformed or out-of-range amounts',()=>{
 assert.equal(SWFundingAmount('1,000,000'),'1000000');
 assert.equal(SWFundingAmount(' 1,000,000.25 '),'1000000.25');
 assert.equal(SWFundingAmount('0.01'),'0.01');
 assert.equal(SWFundingAmount('1000000000'),'1000000000');
 assert.equal(SWFundingAmount('10,000,000,000'),'10000000000');
 for(const value of ['','0','-1','1e6','1,00,000','1,000.001','10000000000.01','Infinity','1 000 000'])assert.throws(()=>SWFundingAmount(value));
});

test('bundle drift fails before publishing an unguarded credit page',()=>{
 assert.throws(()=>patchOwnerFundingUi('unexpected bundle'),/OWNER_FUNDING_UI_ANCHOR_DRIFT/);
});
