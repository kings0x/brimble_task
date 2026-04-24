FROM node:20-alpine AS builder

RUN apk add --no-cache \
    bash \
    ca-certificates \
    curl \
    git \
    g++ \
    make \
    python3 \
    wget

RUN curl -sSL https://railpack.com/install.sh | sh -s -- --bin-dir /usr/local/bin

WORKDIR /app

COPY package.json package-lock.json tsconfig.json ./
RUN npm ci

COPY src ./src
RUN npm run build && npm prune --omit=dev

FROM node:20-alpine AS runner

RUN apk add --no-cache \
    bash \
    ca-certificates \
    curl \
    git \
    wget

WORKDIR /app

COPY --from=builder /usr/local/bin/railpack /usr/local/bin/railpack
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/package.json ./package.json

EXPOSE 3000

CMD ["node", "dist/index.js"]
# API container build will be implemented in a later phase.
