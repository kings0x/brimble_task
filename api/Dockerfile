FROM node:20-bookworm-slim AS builder

ARG RAILPACK_VERSION=v0.23.0
ARG MISE_VERSION=v2026.3.17
ARG TARGETARCH

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
      bash \
      ca-certificates \
      curl \
      g++ \
      git \
      make \
      python3 \
      wget \
    && rm -rf /var/lib/apt/lists/*

RUN case "${TARGETARCH}" in \
      amd64) railpack_arch="x86_64" ;; \
      arm64) railpack_arch="arm64" ;; \
      *) echo "Unsupported architecture: ${TARGETARCH}" && exit 1 ;; \
    esac \
    && curl -fsSL -o /tmp/railpack.tar.gz "https://github.com/railwayapp/railpack/releases/download/${RAILPACK_VERSION}/railpack-${RAILPACK_VERSION}-${railpack_arch}-unknown-linux-musl.tar.gz" \
    && tar -xzf /tmp/railpack.tar.gz -C /usr/local/bin railpack \
    && chmod +x /usr/local/bin/railpack \
    && rm /tmp/railpack.tar.gz

WORKDIR /app

COPY package.json package-lock.json tsconfig.json ./
RUN npm ci

COPY src ./src
RUN npm run build && npm prune --omit=dev

FROM docker:27-cli AS dockercli

FROM node:20-bookworm-slim AS runner

ARG MISE_VERSION=v2026.3.17

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
      bash \
      ca-certificates \
      curl \
      git \
      wget \
    && rm -rf /var/lib/apt/lists/*

RUN curl -fsSL -o /usr/local/bin/mise "https://github.com/jdx/mise/releases/download/${MISE_VERSION}/mise-${MISE_VERSION}-linux-x64" \
    && chmod +x /usr/local/bin/mise

WORKDIR /app

COPY --from=dockercli /usr/local/bin/docker /usr/local/bin/docker
RUN mkdir -p /usr/local/libexec/docker/cli-plugins
COPY --from=dockercli /usr/local/libexec/docker/cli-plugins/docker-buildx /usr/local/libexec/docker/cli-plugins/docker-buildx
COPY --from=builder /usr/local/bin/railpack /usr/local/bin/railpack
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/package.json ./package.json

EXPOSE 3000

CMD ["node", "dist/index.js"]
