FROM node:24-slim AS builder
WORKDIR /app

COPY package.json tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/embed/package.json ./packages/embed/
COPY packages/civic-sources/package.json ./packages/civic-sources/
COPY packages/public-portal/package.json ./packages/public-portal/
COPY packages/search-query-parser/package.json ./packages/search-query-parser/
COPY packages/db/package.json ./packages/db/
COPY packages/public-search-core/package.json ./packages/public-search-core/
COPY packages/archive-web/package.json ./packages/archive-web/
COPY packages/search/package.json ./packages/search/
COPY packages/watcher/package.json ./packages/watcher/

RUN npm install --no-audit --no-fund --ignore-scripts

COPY packages/shared/src ./packages/shared/src
COPY packages/shared/tsconfig.json ./packages/shared/
COPY packages/embed/src ./packages/embed/src
COPY packages/embed/tsconfig.json ./packages/embed/
COPY packages/civic-sources/src ./packages/civic-sources/src
COPY packages/civic-sources/tsconfig.json ./packages/civic-sources/
COPY packages/public-portal/src ./packages/public-portal/src
COPY packages/public-portal/tsconfig.json ./packages/public-portal/
COPY packages/search-query-parser/src ./packages/search-query-parser/src
COPY packages/search-query-parser/tsconfig.json ./packages/search-query-parser/
COPY packages/db/src ./packages/db/src
COPY packages/db/tsconfig.json ./packages/db/
COPY packages/public-search-core/src ./packages/public-search-core/src
COPY packages/public-search-core/tsconfig.json ./packages/public-search-core/
COPY packages/archive-web/src ./packages/archive-web/src
COPY packages/archive-web/tsconfig.json ./packages/archive-web/

RUN npx tsc -p packages/shared/tsconfig.json \
    && npx tsc -p packages/embed/tsconfig.json \
    && npx tsc -p packages/civic-sources/tsconfig.json \
    && npx tsc -p packages/public-portal/tsconfig.json \
    && npx tsc -p packages/search-query-parser/tsconfig.json \
    && npx tsc -p packages/db/tsconfig.json \
    && npx tsc -p packages/public-search-core/tsconfig.json \
    && npx tsc -p packages/archive-web/tsconfig.json \
    && node packages/embed/dist/fill-model.js /models

FROM node:24-slim AS runtime
RUN groupadd --system app && useradd --system --gid app app
WORKDIR /app

COPY --from=builder --chown=app:app /models /models
COPY --from=builder --chown=app:app /app/package.json ./
COPY --from=builder --chown=app:app /app/node_modules ./node_modules
COPY --from=builder --chown=app:app /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder --chown=app:app /app/packages/shared/package.json ./packages/shared/
COPY --from=builder --chown=app:app /app/packages/embed/dist ./packages/embed/dist
COPY --from=builder --chown=app:app /app/packages/embed/package.json ./packages/embed/
COPY --from=builder --chown=app:app /app/packages/civic-sources/dist ./packages/civic-sources/dist
COPY --from=builder --chown=app:app /app/packages/civic-sources/package.json ./packages/civic-sources/
COPY --from=builder --chown=app:app /app/packages/public-portal/dist ./packages/public-portal/dist
COPY --from=builder --chown=app:app /app/packages/public-portal/package.json ./packages/public-portal/
COPY --from=builder --chown=app:app /app/packages/search-query-parser/dist ./packages/search-query-parser/dist
COPY --from=builder --chown=app:app /app/packages/search-query-parser/package.json ./packages/search-query-parser/
COPY --from=builder --chown=app:app /app/packages/db/dist ./packages/db/dist
COPY --from=builder --chown=app:app /app/packages/db/package.json ./packages/db/
COPY --from=builder --chown=app:app /app/packages/public-search-core/dist ./packages/public-search-core/dist
COPY --from=builder --chown=app:app /app/packages/public-search-core/package.json ./packages/public-search-core/
COPY --from=builder --chown=app:app /app/packages/archive-web/dist ./packages/archive-web/dist
COPY --from=builder --chown=app:app /app/packages/archive-web/package.json ./packages/archive-web/

ENV EMBED_MODEL_DIR=/models
ENV PORT=8000

USER app
EXPOSE 8000
CMD ["node", "packages/archive-web/dist/main.js"]
