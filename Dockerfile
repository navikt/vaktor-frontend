# syntax=docker/dockerfile:1

ARG NODE_DEV_IMAGE=europe-north1-docker.pkg.dev/cgr-nav/pull-through/nav.no/node:26-dev
ARG NODE_RUNTIME_IMAGE=europe-north1-docker.pkg.dev/cgr-nav/pull-through/nav.no/node:26-slim

# Stage 1: Dependencies
FROM ${NODE_DEV_IMAGE} AS deps
USER root
WORKDIR /app

COPY package*.json ./

RUN --mount=type=secret,id=NODE_AUTH_TOKEN sh -c \
    'npm config set //npm.pkg.github.com/:_authToken=$(cat /run/secrets/NODE_AUTH_TOKEN)' && \
    npm config set @navikt:registry=https://npm.pkg.github.com && \
    npm ci

# Stage 2: Builder
FROM ${NODE_DEV_IMAGE} AS builder
USER root
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY package*.json ./
COPY src/ src/
COPY public/ public/
COPY next.config.js .
COPY tsconfig.json .
COPY postcss.config.js .
COPY tailwind.config.js .
COPY sentry.client.config.ts .
COPY sentry.server.config.ts .
COPY sentry.edge.config.ts .

ENV NEXT_TELEMETRY_DISABLED=1

RUN --mount=type=secret,id=SENTRY_AUTH_TOKEN \
    SENTRY_AUTH_TOKEN=$(cat /run/secrets/SENTRY_AUTH_TOKEN 2>/dev/null || echo "") \
    npm run build && mkdir -p .next/cache

# Stage 3: Runtime (Chainguard distroless, nonroot)
FROM ${NODE_RUNTIME_IMAGE} AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

COPY --from=builder --chown=65532:65532 /app/public ./public
COPY --from=builder --chown=65532:65532 /app/.next/standalone ./
COPY --from=builder --chown=65532:65532 /app/.next/static ./.next/static
COPY --from=builder --chown=65532:65532 /app/.next/cache ./.next/cache

USER 65532:65532
EXPOSE 3000

ENTRYPOINT ["/usr/bin/node"]
CMD ["server.js"]
