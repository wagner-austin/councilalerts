# Contributing

Council Alerts is a public full-text search portal over Orange County city council documents (2020 to 2026).

## Packages

- `packages/shared` — jurisdiction metadata, category labels, title splitting, FTS query builder, and calendar date helpers.
- `packages/public-portal` — published Orange County council allowlist and date floor (`2020-01-01`).
- `packages/search-query-parser` — natural-language city, body, document type, and date facet extraction.
- `packages/public-search-core` — search/catalog/document handlers, Zod row decoders, and SSR HTML rendering.
- `packages/archive-web` — HTTP API, `/ai` SSR endpoint, and `/mcp` read-only MCP server backed by PostgreSQL.
- `packages/search` — static browser frontend and nginx container.

## Verification

Run the build and test suite before opening a pull request:

```bash
npm run check
```
