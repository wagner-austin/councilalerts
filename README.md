# Council Alerts

Public-record meeting collector and full-text + semantic search archive for Orange County's 34 city councils.

The hosted archive runs at [councilalerts.org](https://councilalerts.org).

## Packages

| Package | Role |
| --- | --- |
| `packages/shared` | Shared types, jurisdiction/category registries, HTTP client, PDF reader, and validation helpers |
| `packages/db` | PostgreSQL 16 + `pgvector` data access layer for meetings, documents, and watcher runs |
| `packages/civic-sources` | Source registry for the 34 Orange County city councils and platform config decoders |
| `packages/public-portal` | Publication policy defining which jurisdictions, bodies, and categories are served |
| `packages/search-query-parser` | Search query parser supporting phrases, exclusions, and boolean groups |
| `packages/public-search-core` | Read-only archive search and catalog queries over PostgreSQL |
| `packages/embed` | Local ONNX embedding helper and document chunk backfill CLI |
| `packages/archive-web` | Read-only HTTP API serving `/api/search`, `/api/catalog`, and `/healthz` |
| `packages/search` | Static search web UI and Nginx reverse proxy |
| `packages/watcher` | Deterministic meeting collectors and parsers for 14 municipal meeting platforms |

## Quick Start (Docker Compose)

1. Set the required environment variables (replace the example values with your own):

```bash
export POSTGRES_PASSWORD="change-me"
export SITE_ORIGIN="https://search.example.com"
```

2. Start PostgreSQL (initialized automatically from `schema/init.sql`), the read-only search API, the web UI, and the collector:

```bash
docker compose up --build
```

The search portal listens on `http://localhost:8080` by default (override with `SEARCH_PORT`).

### Environment Variables

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `POSTGRES_PASSWORD` | Yes | — | PostgreSQL password used by the database, API, and collector |
| `SITE_ORIGIN` | Yes | — | Public origin (`https://search.example.com`) embedded in `robots.txt`, `sitemap.xml`, canonical links, and the watcher's Legistar User-Agent |
| `POSTGRES_DB` | No | `councilalerts` | PostgreSQL database name |
| `POSTGRES_USER` | No | `councilalerts` | PostgreSQL role name |
| `SEARCH_PORT` | No | `8080` | Host port bound to the web UI |
| `POLL_INTERVAL_MS` | No | `300000` | Collector poll loop interval in milliseconds |
| `EXTRACT_API_URL` | No | unset | Optional external PDF/OCR extraction service URL. When unset, text-bearing PDFs are extracted locally via `pdfjs-dist` and scanned PDFs are skipped with a once-per-run log notice. |
| `TRANSCRIBE_API_URL` | No | unset | Optional external audio/video transcription service URL. When unset, transcription jobs are skipped with a once-per-run log notice. |
| `EXTRACT_OCR_URL` | No | unset | Optional external page-word OCR service URL for scanned agenda headings. When unset, text-layer agendas parse locally and OCR fallback is skipped. |

## Build and Test From Source

Requires Node.js 24+ and npm.

```bash
npm ci
npm run build
npm test
```

Or run build and tests together:

```bash
npm run check
```

### Standalone Database Verification

To load the schema into a local PostgreSQL 16 database with the `pgvector` extension installed and run the end-to-end collector + search test:

```bash
createdb councilalerts_test
psql -d councilalerts_test -v ON_ERROR_STOP=1 -f schema/init.sql
DATABASE_URL="postgres://localhost:5432/councilalerts_test" npx vitest run packages/watcher/tests/standalone-collector.test.ts
```

### Optional Embedding Backfill

If you supply an ONNX embedding model directory via `EMBED_MODEL_DIR`:

```bash
ARCHIVE_DATABASE_URL="postgres://councilalerts:change-me@127.0.0.1:5432/councilalerts" \
EMBED_MODEL_DIR="/path/to/model" \
node packages/embed/dist/fill-model.js
```

## License

MIT — see [LICENSE](LICENSE).
