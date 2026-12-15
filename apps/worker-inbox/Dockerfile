FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json* tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/db/package.json packages/db/
COPY apps/worker-inbox/package.json apps/worker-inbox/

RUN npm install --workspace=@omnihub/shared --workspace=@omnihub/db --workspace=@omnihub/worker-inbox

COPY packages/shared packages/shared
COPY packages/db packages/db
COPY apps/worker-inbox apps/worker-inbox

RUN npm run build --workspace=@omnihub/shared && npm run build --workspace=@omnihub/db && npm run build --workspace=@omnihub/worker-inbox

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/packages/shared/package.json ./packages/shared/
COPY --from=builder /app/packages/db/dist ./packages/db/dist
COPY --from=builder /app/packages/db/package.json ./packages/db/
COPY --from=builder /app/apps/worker-inbox/dist ./apps/worker-inbox/dist
COPY --from=builder /app/apps/worker-inbox/package.json ./apps/worker-inbox/

CMD ["node", "apps/worker-inbox/dist/index.js"]
