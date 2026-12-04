FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=dev --ignore-scripts --no-audit --no-fund
COPY release/csa-wallet-standalone-r1.tsx ./wallet.mjs
RUN node --input-type=module -e 'import fs from "node:fs";const p="wallet.mjs",s=fs.readFileSync(p,"utf8"),a="from\"pg@8.23.1\"";if(s.split(a).length!==2)throw Error("CSA_PG_PIN_MISMATCH");fs.writeFileSync(p,s.replace(a,"from\"pg\""));'
COPY node-http.mjs node-host.mjs schema-diagnostic.mjs operator-inspect.mjs operator-owner-credit.mjs operator-lacaso-credit.mjs winners.mjs owner-funding.mjs payment-integration.mjs deposits-readiness.mjs telegram-proof.mjs deposits-core.mjs deposits-store.mjs deposits-handler.mjs deposits-schema.sql nextwin-uniform-model.mjs ./
USER node
CMD ["node","node-host.mjs"]
