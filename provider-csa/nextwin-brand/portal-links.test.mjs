import test from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
import{stripPublicPortalLinks,patchPublicPortalLinks}from'./portal-links.mjs';
test('restoring the original Worker strips only the appended public-domain navigation and preserves original account code',()=>{
 const original='const originalSession = "unchanged";\nconst originalGame="/games/csa_58059";',suffix='\nfunction retainedWithdrawal(){return "original-financial-handler";}';
 const patched=patchPublicPortalLinks(original)+suffix,restored=stripPublicPortalLinks(patched);
 assert.equal(restored,original+'\n'+suffix);assert.equal(stripPublicPortalLinks(restored),restored);assert(!restored.includes('location.replace'));assert(restored.includes('retainedWithdrawal'));
 assert.throws(()=>stripPublicPortalLinks(patched.replace('function publicPortalTarget(value)','function publicPortalTarget(changed)')),/PUBLIC_LINKS_HELPER_CHANGED/);
});
test('the exact existing public Player bundle retains all original account/withdrawal logic after domain navigation removal',async t=>{
 let source;try{source=await readFile('/workspace/recovery/superwinn-original-player-app.private.mjs','utf8');}catch(e){if(e.code==='ENOENT'){t.skip('Private exact public bundle is available only in release workspace');return;}throw e;}
 const restored=stripPublicPortalLinks(source);assert(!restored.includes('/*superwinn-public-links-v2*/'));for(const marker of['agent-withdrawal-request','withdrawal-options','agent-withdrawal-settle','telebirr-deposit','sw-lacaso-credit'])if(source.includes(marker))assert.equal(restored.split(marker).length,source.split(marker).length);assert.equal(stripPublicPortalLinks(restored),restored);
});
