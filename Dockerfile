# ================================================================
# DesainView — Multi-stage Production Dockerfile (Single Container)
# Serves: Frontend SPA (apps/web/dist) + Hono API + /published/:slug
# ================================================================

FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json* tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/

RUN npm ci || npm install

COPY packages/shared packages/shared
COPY apps/api apps/api
COPY apps/web apps/web

RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3001
ENV WEB_DIST_DIR=/app/apps/web/dist

COPY package.json package-lock.json* tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/

RUN npm install --workspace=@desainview/api --workspace=@desainview/shared --omit=dev && npm install --no-save tsx

COPY packages/shared packages/shared
COPY apps/api apps/api
COPY --from=builder /app/apps/web/dist /app/apps/web/dist

EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3001/api/health || exit 1

CMD ["npx", "tsx", "apps/api/src/index.ts"]
