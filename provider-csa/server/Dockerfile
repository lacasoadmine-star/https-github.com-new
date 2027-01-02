FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=dev --ignore-scripts --no-audit --no-fund
COPY release/csa-wallet-standalone-r1.tsx ./wallet.mjs
COPY release/express-server.mjs ./express-server.mjs
RUN node --input-type=module -e 'import fs from "node:fs";const p="wallet.mjs",s=fs.readFileSync(p,"utf8"),a="from\"pg@8.23.1\"";if(s.split(a).length!==2)throw Error("CSA_PG_PIN_MISMATCH");fs.writeFileSync(p,s.replace(a,"from\"pg\""));'
COPY wallet-window.mjs node-http.mjs node-host.mjs schema-diagnostic.mjs operator-inspect.mjs operator-owner-credit.mjs operator-lacaso-credit.mjs winners.mjs owner-funding.mjs ./
COPY play-schema-audit.mjs ./
COPY withdrawal-ledger-audit.mjs ./
COPY active-play-lease.mjs ./
COPY balance-snapshot.mjs balance-diagnostics.mjs fair-balance-queue.mjs warm-balance-pool.mjs contract.mjs ./
COPY callback-queue.mjs ./
COPY --chmod=0644 wallet-callback-timing.mjs ./
COPY round-review.mjs cash-audit.mjs credit-context.mjs credit-inbox.mjs settlement-wakeup.mjs official-contract.mjs ./
COPY credit-recovery.mjs posted-debit.mjs callback-scope.mjs winner-index.mjs ./
COPY --chmod=0644 play-session-scope.mjs ./
COPY wallet-lock-admission.mjs ./
COPY owner-accounts.mjs owner-management.mjs owner-reports.mjs ./
COPY agent-creation.mjs agent-registration.mjs agent-access.mjs agent-finance-access.mjs ./
COPY management-finance.mjs ./
COPY live-score.mjs draw-plan.mjs live-draw.mjs daily-tournaments.mjs provider-postings.mjs daily-provider.mjs win-time.mjs win-rounds.mjs ./
COPY owner-operations.mjs self-deposit.mjs control-center.mjs owner-plan.mjs wallet-activity.mjs promotion-control.mjs native-mobile-money-plan.mjs ./
COPY wallet-repeat-schema.mjs wallet-repeat-install.mjs wallet-stable-player.mjs ./
COPY per-game-play-index.mjs ./
COPY database-fault-isolation.mjs ./
USER node
CMD ["node","node-host.mjs"]

