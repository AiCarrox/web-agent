# syntax=docker/dockerfile:1.7

ARG NODE_IMAGE=node:22-bookworm-slim

# ===== base =====
FROM ${NODE_IMAGE} AS base
WORKDIR /app
RUN corepack enable

# ===== build =====
FROM base AS build
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml tsconfig.base.json .npmrc ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY web/package.json web/
RUN pnpm install --frozen-lockfile
COPY shared/ shared/
COPY server/ server/
COPY web/ web/
RUN pnpm -r build
RUN cp -r server/src/db/sql server/dist/db/sql

# ===== prod deps only =====
FROM base AS deps-prod
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml .npmrc ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY web/package.json web/
RUN pnpm install --prod --frozen-lockfile

# ===== runtime =====
FROM ${NODE_IMAGE} AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl bash coreutils git python3 jq sqlite3 \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps-prod /app/node_modules ./node_modules
COPY --from=deps-prod /app/shared/node_modules shared/node_modules
COPY --from=deps-prod /app/server/node_modules server/node_modules
COPY pnpm-workspace.yaml package.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY --from=build /app/shared/dist shared/dist
COPY --from=build /app/server/dist server/dist
COPY --from=build /app/web/dist web/dist
COPY scripts/ /app/scripts/
RUN chmod +x /app/scripts/*.sh
EXPOSE 3000
ENTRYPOINT ["/app/scripts/entrypoint.sh"]
