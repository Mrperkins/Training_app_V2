## syntax=docker/dockerfile:1.7
##
## VOLT — Cloud Run image (task #439).
##
## Multi-stage:
##   1. deps   — install full dev+prod npm dependencies for the build.
##   2. build  — run `npm run build` (Vite client + esbuild server bundle).
##   3. runtime — slim node:20 image with only the bundled server, the built
##                 client assets, and the pruned node_modules. Runs as a
##                 non-root user, listens on $PORT, responds to SIGTERM
##                 (handled inside server/index.ts).

ARG NODE_VERSION=20.19.0

# ---- Stage 1: install all deps -----------------------------------------------
FROM node:${NODE_VERSION}-slim AS deps
WORKDIR /app
ENV CI=1 NODE_ENV=development
COPY package.json package-lock.json ./
RUN npm install --no-audit --no-fund

# ---- Stage 2: build the app --------------------------------------------------
FROM node:${NODE_VERSION}-slim AS build
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# Prune dev deps so the runtime image only ships what it needs.
RUN npm prune --omit=dev

# ---- Stage 3: runtime --------------------------------------------------------
FROM node:${NODE_VERSION}-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    PORT=8080 \
    NPM_CONFIG_UPDATE_NOTIFIER=false

# Install tini so PID 1 forwards SIGTERM to node correctly.
RUN apt-get update \
 && apt-get install -y --no-install-recommends tini ca-certificates \
 && rm -rf /var/lib/apt/lists/*

# Create an unprivileged user. The base node image already ships a `node`
# uid 1000; we reuse it instead of creating a fresh one.
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/package.json ./package.json

USER node
EXPOSE 8080

ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "dist/index.cjs"]
