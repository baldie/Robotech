# The multiplayer relay's container (#1586, multiplayer spec section 9), for
# Google Cloud Run. Build stage: install, then bundle src/server/main.ts and
# what it imports into one file (tools/multiplayer/bundle.ts). Run stage: that
# one file in a slim Node image, no node_modules, so a cold start pulls little.
# Cloud Run names the port in PORT; src/server/main.ts listens on it.
# The deploy command: `npm run relay:deploy` (prints it; it runs nothing).

FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY tsconfig.json ./
COPY src/core ./src/core
COPY src/server ./src/server
COPY tools/multiplayer/bundle.ts ./tools/multiplayer/bundle.ts
RUN npx tsx tools/multiplayer/bundle.ts /app/out

FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app/out/relay.mjs ./relay.mjs
USER node
EXPOSE 8080
CMD ["node", "relay.mjs"]
