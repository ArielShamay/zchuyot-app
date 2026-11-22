# syntax=docker/dockerfile:1
# zchuyot-app production image. Standard `next start` (next.config.ts does not use output: "standalone"),
# so the runner keeps node_modules (incl. tsx/drizzle-kit needed by the migration entrypoint).
# No secrets are baked in: every setting comes from the environment at runtime (see .env.example).

ARG NODE_VERSION=24
FROM node:${NODE_VERSION}-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci

FROM node:${NODE_VERSION}-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# `npm run build` = scripts/build-sw.mjs (bundles public/sw.js) + next build.
# src/env.ts substitutes a placeholder BETTER_AUTH_SECRET during the build phase, so no secrets are needed here.
RUN npm run build

FROM node:${NODE_VERSION}-slim AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    PGLITE_DIR=/app/data/pglite \
    STORAGE_DRIVER=local
COPY --from=build --chown=node:node /app/package.json /app/package-lock.json /app/next.config.ts /app/tsconfig.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/src ./src
COPY --from=build --chown=node:node /app/drizzle ./drizzle
COPY --from=build --chown=node:node /app/scripts ./scripts
COPY --from=build --chown=node:node /app/catalog ./catalog
COPY --chown=node:node docker/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh \
    && mkdir -p /app/data/uploads /app/data/pglite \
    && chown -R node:node /app/data
USER node
VOLUME ["/app/data"]
EXPOSE 3000
# /api/health: public, runs `select 1` against the database; 200 only when the app AND the DB answer.
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3   CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.status===200?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
CMD ["npm", "run", "start"]
