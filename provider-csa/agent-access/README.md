# Agent registration and finance

Open Agents on the existing staff portal. The Owner can use **Create Super Admin** or the existing Create → Agent menu. Use **Agent access & finance** to search for an active agent by login or ID. Allow or disable agent creation there. The two existing exceptions require both the approved account number and login. Explicit Owner decisions take precedence. Delegates retain their original lower-tier limits. No account tree is rewritten.

**Manage all agents** lets an Owner-created Super Admin search the four existing Agent tiers, including agents outside their branch. New accounts start at zero and retain the creator as parent. Super Admin cannot give this role or the registration permission to someone else. The Owner can block or demote the new account using the existing account editor.

- Deposit sends the caller's funds. The staff deposit and credit ceiling is 1,000,000 ETB. Existing balance and deposit limits apply.
- Credit line sets a funded limit. Increasing it uses the caller's balance. Reducing it sends unused funds to the facility's original funder. The limit cannot fall below outstanding usage.
- Commission rates apply to future transactions. Pay commission pays the displayed pending amount from the caller's wallet. If pending earnings changed, reload before confirming.
- An unconfirmed request should be retried with the same key. Check history before submitting a different request.

## Release

The wallet uses the working source from b4d06a5 with a separate registration adapter. Preserve the original agent-creation.mjs byte for byte so the installed team module still loads. The reviewed backend commit is 8638e1424502125b56c31403080b062060dc5f54. Keep the installed loaders and settings.

For the presentation Worker, install.mjs transforms the original entry.mjs from the active version 635db06f-0473-420e-a43d-df22986f5895. Include presentation.mjs as agent-access.mjs and scope.mjs as agent-scope.mjs. Keep round-control/entry.mjs as the main module and preserve the original runtime, six bindings and remaining modules. The scope check uses the existing Agent identity service before forwarding legacy staff mutations. A failed access check refuses the mutation.

For isolated checks, install the server dependencies and point the existing local finance fixture at its disposable loopback PostgreSQL database. From the repository root run

```sh
CSA_LOCAL_FINANCE_FIXTURES=1 node --test provider-csa/agent-creation-20261213/{boundary,creation,finance-access}.test.mjs provider-csa/agent-access/scope.test.mjs provider-csa/server/agent-report-isolation.test.mjs
```
