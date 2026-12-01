# Build from the repo root:  docker build -f apps/api/Dockerfile -t stalla-api .
FROM node:22-slim AS build
WORKDIR /repo
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/core/package.json packages/core/
COPY packages/widget/package.json packages/widget/
COPY apps/api/package.json apps/api/
COPY packages/node/package.json packages/node/
COPY packages/react/package.json packages/react/
COPY apps/web/package.json apps/web/
COPY apps/dashboard/package.json apps/dashboard/
RUN pnpm install --frozen-lockfile --filter "@stalla/api..."
COPY tsconfig.base.json ./
COPY packages/core packages/core
COPY apps/api apps/api
RUN pnpm --filter @stalla/api build

# Runtime: one bundled file plus the SQL migrations, no node_modules needed.
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8080
COPY --from=build /repo/apps/api/dist ./dist
COPY --from=build /repo/apps/api/migrations ./migrations
USER node
EXPOSE 8080
CMD ["node", "dist/server.js"]
