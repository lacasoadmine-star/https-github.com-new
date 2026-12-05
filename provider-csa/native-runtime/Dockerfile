FROM node:22-alpine
COPY verify-release.mjs /opt/nextwin/verify-release.mjs
COPY support-runtime.mjs /opt/nextwin/support-runtime.mjs
ENV NODE_OPTIONS="--import=/opt/nextwin/verify-release.mjs"
