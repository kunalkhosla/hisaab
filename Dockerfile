# syntax=docker/dockerfile:1.7
# ── Hisaab production image ────────────────────────────────────
# Multi-stage build modelled on the 784Dakota-Home-Reimagine pattern.
# Output: a ~150 MB standalone Next.js image that runs as the `node`
# user on port 3000.

ARG NODE_VERSION=20

# ── Stage 1: install deps ────────────────────────────────────
FROM node:${NODE_VERSION}-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
# Generate Prisma client requires the schema during install (postinstall hook)
COPY prisma ./prisma
COPY prisma.config.ts ./
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
RUN --mount=type=cache,target=/root/.npm npm ci

# ── Stage 2: build the app ─────────────────────────────────
FROM node:${NODE_VERSION}-bookworm-slim AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Prisma 7's config.ts evaluates env('DATABASE_URL') at load time; provide a
# dummy value for generate. Real DATABASE_URL is set by docker-compose at runtime.
ENV DATABASE_URL="postgresql://build:build@localhost:5432/build"
RUN npx prisma generate
# Build the Next.js standalone bundle
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# ── Stage 3: minimal runtime ────────────────────────────────
FROM node:${NODE_VERSION}-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

RUN apt-get update -y && apt-get install -y --no-install-recommends \
        openssl ca-certificates wget tini \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --system --gid 1001 nodejs \
    && useradd --system --uid 1001 --gid nodejs --shell /sbin/nologin nextjs

# Standalone output bundles everything the server needs:
#   .next/standalone     — the server.js + node_modules subset
#   .next/static         — static assets (must sit next to standalone/.next/)
#   public               — your public folder
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
# Prisma needs the generated client + schema at runtime + the CLI for `db push`
COPY --from=builder --chown=nextjs:nodejs /app/prisma ./prisma
# Sidecar `node_modules` for the prisma CLI. We can't enumerate the
# transitive deps of @prisma/config (effect → fast-check → pure-rand,
# c12, deepmerge-ts, empathic, @standard-schema, …) without breaking
# again on every prisma minor — so we ship the full deps install,
# isolated from the Next.js standalone tree at /app/node_modules.
# start.sh runs the CLI from /app/prisma-runtime so it resolves here.
COPY --from=deps --chown=nextjs:nodejs /app/node_modules /app/prisma-runtime/node_modules

# Entrypoint runs `prisma db push` (with the runtime DATABASE_URL) and then
# starts the Next.js server. Idempotent — safe to run on every container start.
# Uses a temp dir with only schema.prisma so prisma.config.ts isn't auto-loaded
# (the config eagerly resolves env('DATABASE_URL') and depends on dotenv).
COPY --chown=nextjs:nodejs <<'EOF' /app/start.sh
#!/bin/sh
set -e
echo "[hisaab] syncing schema (prisma db push)…"
mkdir -p /tmp/prisma-push
cp /app/prisma/schema.prisma /tmp/prisma-push/schema.prisma
# Run from /app/prisma-runtime so node resolves the full deps tree
# (effect, fast-check, pure-rand, etc.) instead of the tree-shaken
# /app/node_modules that the Next standalone bundle ships.
( cd /tmp/prisma-push && node /app/prisma-runtime/node_modules/prisma/build/index.js db push \
    --schema=./schema.prisma \
    --url="$DATABASE_URL" \
    --accept-data-loss ) \
  || { echo "[hisaab] db push failed; starting anyway"; }
echo "[hisaab] starting Next.js…"
exec node server.js
EOF
RUN chmod +x /app/start.sh

USER nextjs
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
    CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1

ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["/app/start.sh"]
