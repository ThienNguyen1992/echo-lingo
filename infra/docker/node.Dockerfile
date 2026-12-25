# One image recipe for every Node app of the monorepo (research R11, DRY):
#   docker build -f infra/docker/node.Dockerfile --build-arg APP=user-svc .
# APP is the folder name under apps/ (api-gateway, user-svc, conversation-svc, media-svc, web).

ARG NODE_IMAGE=node:24-trixie-slim

# ---------- deps: full install (dev deps included) for building --------------------------------
FROM ${NODE_IMAGE} AS deps
WORKDIR /repo
# No git hooks inside images (the root `prepare` script runs husky).
ENV HUSKY=0
# Only manifests, so this layer is reused until a dependency changes. npm ci needs the manifest
# of every workspace listed in package-lock.json.
COPY package.json package-lock.json ./
COPY packages/contracts/package.json packages/contracts/
COPY packages/nest-common/package.json packages/nest-common/
COPY apps/api-gateway/package.json apps/api-gateway/
COPY apps/user-svc/package.json apps/user-svc/
COPY apps/conversation-svc/package.json apps/conversation-svc/
COPY apps/media-svc/package.json apps/media-svc/
COPY apps/web/package.json apps/web/
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

# ---------- build: shared packages first, then the app -----------------------------------------
FROM deps AS build
ARG APP
# Browser-side API base URL is inlined into the web bundle at build time (ignored by Nest apps).
ARG NEXT_PUBLIC_API_URL=http://localhost:4000
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL} \
    NEXT_TELEMETRY_DISABLED=1
COPY tsconfig.base.json ./
COPY packages/ packages/
COPY apps/${APP}/ apps/${APP}/
RUN test -n "${APP}" || (echo "Build argument APP is required" && exit 1)
RUN npm run build --workspace=packages/contracts --workspace=packages/nest-common \
 && npm run build --workspace=apps/${APP}
# Collect the app's runtime files in /out (this stage stays intact for compose.override.yml dev).
RUN mkdir -p /out \
 && cp -a apps/${APP}/. /out/ \
 && rm -rf /out/node_modules /out/src /out/test /out/.next/cache

# ---------- runtime: production dependencies + build output only ------------------------------
FROM ${NODE_IMAGE} AS runtime
ARG APP
# The web client re-checks the gateway URL it was built with when it starts (FR-010).
ARG NEXT_PUBLIC_API_URL=http://localhost:4000
# npm only launches the app: keep its banner, lifecycle errors and update notices out of the
# logs, so a container prints nothing but the app's own JSON lines.
ENV NODE_ENV=production \
    NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL} \
    NEXT_TELEMETRY_DISABLED=1 \
    NPM_CONFIG_LOGLEVEL=silent \
    NPM_CONFIG_UPDATE_NOTIFIER=false \
    APP=${APP}
WORKDIR /repo
COPY --from=deps /repo/package.json /repo/package-lock.json ./
COPY --from=deps /repo/packages/contracts/package.json packages/contracts/
COPY --from=deps /repo/packages/nest-common/package.json packages/nest-common/
COPY --from=deps /repo/apps/${APP}/package.json apps/${APP}/
# Pruned install: only the dependencies of this app (and the workspace packages it links to).
# --ignore-scripts: the root `prepare` script calls husky, a dev dependency that is not installed
# here; production dependencies need no install scripts.
RUN --mount=type=cache,target=/root/.npm \
    npm ci --omit=dev --no-audit --no-fund --ignore-scripts --workspace=apps/${APP} \
      --include-workspace-root
COPY --from=build /repo/packages/contracts/dist packages/contracts/dist
COPY --from=build /repo/packages/nest-common/dist packages/nest-common/dist
COPY --from=build /out apps/${APP}

# Non-root user (the official image ships `node`, uid 1000).
USER node
WORKDIR /repo/apps/${APP}
# `npm start` runs `node dist/main.js` (Nest) or `next start` (web); compose adds `init: true`
# so signals reach the process and shutdown hooks run.
CMD ["npm", "start"]
