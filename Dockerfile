# syntax=docker/dockerfile:1

# Build both apps with the Bun version pinned in .bun-version, then keep only
# production dependencies and compiled output in the runtime image.
FROM oven/bun:1.5.0 AS build
WORKDIR /app

# Install from the lockfile before copying source so this layer is cached.
COPY package.json bun.lock bunfig.toml tsconfig.base.json ./
COPY apps/service/package.json apps/service/package.json
COPY apps/buyer/package.json apps/buyer/package.json
RUN bun install --frozen-lockfile

COPY apps ./apps
RUN bun run build \
  && bun prune --production

FROM oven/bun:1.5.0 AS runtime
WORKDIR /app

# Render provides PORT and routes to it; HOST must stay non-loopback. The
# defaults below let the image also run directly with `docker run`.
ENV NODE_ENV=production \
  HOST=0.0.0.0 \
  PORT=3000

# The built service serves the API and the static buyer page. `bun run start`
# starts apps/service/dist/server.js from the root workspace manifest.
COPY --from=build --chown=bun /app/package.json /app/bun.lock /app/bunfig.toml ./
COPY --from=build --chown=bun /app/node_modules ./node_modules
COPY --from=build --chown=bun /app/apps/service/package.json ./apps/service/package.json
COPY --from=build --chown=bun /app/apps/service/node_modules ./apps/service/node_modules
COPY --from=build --chown=bun /app/apps/service/dist ./apps/service/dist
COPY --from=build --chown=bun /app/apps/service/models ./apps/service/models
COPY --from=build --chown=bun /app/apps/buyer/package.json ./apps/buyer/package.json
COPY --from=build --chown=bun /app/apps/buyer/dist ./apps/buyer/dist

USER bun
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["bun", "-e", "fetch(`http://127.0.0.1:${process.env.PORT ?? 3000}/healthz`).then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

CMD ["bun", "run", "start"]
