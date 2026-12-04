import test from 'node:test';import assert from 'node:assert/strict';
import {addressFor,playerForAddress,mailboxAction,cleanMail} from './core.mjs';
const domain='players.superwinn.net',a='zplay_'+'a'.repeat(48),b='zplay_'+'b'.repeat(48);
test('functional per-player recipients are stable, distinct and accept only the configured owned domain',()=>{
 assert.equal(playerForAddress(addressFor(a,domain),domain),a);assert.notEqual(addressFor(a,domain),addressFor(b,domain));assert.ok(addressFor(a,domain).length<90);
 for(const bad of ['game@'+domain,'game+abc@'+domain,addressFor(a,domain)+'.other',addressFor(a,domain).replace('game+','other+')])assert.throws(()=>playerForAddress(bad,domain));
 assert.throws(()=>addressFor(a,'other.example'));assert.throws(()=>addressFor('guessed-user',domain));
});
test('message actions refuse arbitrary IDs, unsupported fields and unbounded restores',()=>{
 const id='provider-mail:'+'c'.repeat(64);assert.deepEqual(mailboxAction({action:'restore',ids:[id,id]}),{action:'restore',ids:[id]});assert.deepEqual(mailboxAction({read_all:true}),{action:'read_all'});
 for(const op of [{action:'send'},{action:'read',id:'native-id'},{action:'restore',ids:Array(101).fill(id)},{action:'archive',id,player_id:b}])assert.throws(()=>mailboxAction(op));
});
test('inbox uses bounded plain text and never substitutes email HTML as executable contents',()=>{
 const clean=cleanMail({subject:'Hi\nInjected',text:'x'.repeat(10000),html:'<img onerror=alert(1)>',from:{address:'service@example.org'}});assert.equal(clean.title,'Hi Injected');assert.ok(clean.message.length<6400);assert.doesNotMatch(clean.message,/<img/);assert.doesNotMatch(cleanMail({html:'<script>alert(1)</script>'}).message,/<script/);
});
