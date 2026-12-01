import assert from 'node:assert/strict';
import test from 'node:test';
import {runChecks} from './checks.mjs';
test('PR25 additive identity, account and same-key recovery checks',async()=>{console.log(JSON.stringify(await runChecks(assert)));});
