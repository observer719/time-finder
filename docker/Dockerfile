# syntax=docker/dockerfile:1
# Multi-arch (amd64 + arm64): docker buildx build --platform linux/amd64,linux/arm64 -f docker/Dockerfile .
ARG NODE_IMAGE=node:24-slim
ARG RUNTIME_IMAGE=gcr.io/distroless/cc-debian12:nonroot

FROM ${NODE_IMAGE} AS build
WORKDIR /src
COPY . .
# An optional build secret "ca" adds an extra CA (only needed behind a TLS-inspecting proxy):
#   docker build --secret id=ca,src=/path/ca.crt ...
RUN --mount=type=secret,id=ca,required=false \
    if [ -f /run/secrets/ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca npm_config_cafile=/run/secrets/ca; fi \
 && corepack enable && corepack prepare pnpm@10.28.0 --activate \
 && pnpm install --frozen-lockfile \
 && pnpm build \
 # Runtime needs only better-sqlite3 (native); everything else is bundled into dist/index.js.
 && mkdir /out && cd /out && echo '{"type":"module","private":true}' > package.json \
 && npm install --omit=dev --no-audit --no-fund better-sqlite3@12.11.1 \
 && cp -r /src/apps/server/dist /out/dist && rm -f /out/dist/*.map \
 && cd /out/node_modules/better-sqlite3 && rm -rf deps src docs build/Release/obj* build/Release/.deps build/deps \
 && mkdir -p /data-empty

# Runtime: distroless (glibc + libstdc++ only, no shell or package manager) plus the node binary.
# Runs as the image's built-in non-root user (uid 65532).
FROM ${RUNTIME_IMAGE}
COPY --from=build /usr/local/bin/node /usr/local/bin/node
COPY --from=build --chown=65532:65532 /data-empty /data
WORKDIR /app
COPY --from=build /out /app
ENV NODE_ENV=production PORT=8787 DB_PATH=/data/timefinder.db HOST=0.0.0.0
USER 65532:65532
EXPOSE 8787
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD ["/usr/local/bin/node", "dist/healthcheck.mjs"]
ENTRYPOINT ["/usr/local/bin/node"]
CMD ["dist/index.js"]
