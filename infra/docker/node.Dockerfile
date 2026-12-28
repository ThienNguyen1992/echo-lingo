# One image recipe for every Node app of the monorepo (research R11, DRY):
#   docker build -f infra/docker/node.Dockerfile --build-arg APP=user-svc .
# APP is the folder name under apps/ (api-gateway, user-svc, conversation-svc, media-svc, web).

ARG NODE_IMAGE=node:24-trixie-slim
# Also picks the runtime stage at the end of this file.
ARG APP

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
# NEXT_OUTPUT: see apps/web/next.config.ts.
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL} \
    NEXT_TELEMETRY_DISABLED=1 \
    NEXT_OUTPUT=standalone
COPY tsconfig.base.json ./
COPY packages/ packages/
COPY apps/${APP}/ apps/${APP}/
RUN test -n "${APP}" || (echo "Build argument APP is required" && exit 1)
RUN npm run build --workspace=packages/contracts --workspace=packages/nest-common \
 && npm run build --workspace=apps/${APP}
# Collect the app's runtime files in /out (this stage stays intact for compose.override.yml dev).
RUN mkdir -p /out \
 && cp -a apps/${APP}/. /out/ \
 && rm -rf /out/node_modules /out/src /out/test /out/.next/cache \
 && mkdir -p /out/public

# ---------- web runtime: Next's standalone output, no second install --------------------------
FROM ${NODE_IMAGE} AS runtime-web
# The web client re-checks the gateway URL it was built with when it starts (FR-010).
ARG NEXT_PUBLIC_API_URL=http://localhost:4000
# HOSTNAME: Docker sets it to the container id, and Next's server would listen there only.
ENV NODE_ENV=production \
    NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL} \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0
WORKDIR /repo
# The server and only the dependencies it was traced to use.
COPY --from=build /repo/apps/web/.next/standalone ./
COPY --from=build /repo/apps/web/.next/static apps/web/.next/static
COPY --from=build /out/public apps/web/public
# The start script, and what it needs to check the settings (zod has no dependencies).
COPY --from=build /out/scripts apps/web/scripts
COPY --from=build /out/env.config.ts apps/web/
COPY --from=build /repo/node_modules/zod node_modules/zod
USER node
WORKDIR /repo/apps/web
# Wraps the server's output in JSON log lines; compose adds `init: true` so signals reach it.
# The flag: env.config.ts is read as a module without saying so, and only JSON lines may print.
CMD ["node", "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "scripts/start.mjs"]

# ---------- Nest runtime: production dependencies + build output only ---------------------------
FROM ${NODE_IMAGE} AS runtime-nest
ARG APP
ENV NODE_ENV=production \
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
# Node directly, without npm in between; compose adds `init: true` so signals reach the process
# and shutdown hooks run.
CMD ["node", "dist/main.js"]

FROM runtime-nest AS runtime-api-gateway
FROM runtime-nest AS runtime-user-svc
FROM runtime-nest AS runtime-conversation-svc
FROM runtime-nest AS runtime-media-svc

# The default target: the runtime of the app being built.
FROM runtime-${APP:-nest}
