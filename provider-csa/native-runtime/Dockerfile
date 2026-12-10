FROM node:22-alpine
COPY verify-release.mjs /opt/nextwin/verify-release.mjs
COPY support-runtime.mjs /opt/nextwin/support-runtime.mjs
COPY history-query.mjs /opt/nextwin/history-query.mjs
COPY portal-session-install.mjs /opt/nextwin/portal-session-install.mjs
COPY final-release.mjs /opt/nextwin/final-release.mjs
COPY repeat-schema.mjs /opt/nextwin/repeat-schema.mjs
COPY winners-plan.mjs /opt/nextwin/winners-plan.mjs
COPY official-operation-rounds.mjs /opt/nextwin/official-operation-rounds.mjs
COPY owner-payment-key.mjs /opt/nextwin/owner-payment-key.mjs
COPY auth-rate-subject.mjs /opt/nextwin/auth-rate-subject.mjs
COPY payment-scope-runtime.mjs /opt/nextwin/payment-scope-runtime.mjs
ENV NODE_OPTIONS="--import=/opt/nextwin/verify-release.mjs"
