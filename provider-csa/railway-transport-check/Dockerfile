FROM node:22-alpine
WORKDIR /app
COPY provider-csa/railway-transport-check/check.mjs ./check.mjs
USER node
CMD ["node", "check.mjs"]
