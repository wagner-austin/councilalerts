# Council Alerts

Public full-text search portal for Orange County city council agendas, minutes, transcripts, and staff reports ([councilalerts.org](https://councilalerts.org)).

## Choose

Start with the supplied task. Issues are disabled. Pick the package responsible for the behaviour and describe the expected result before editing.

- `packages/shared` — jurisdiction metadata, category labels, title splitting, FTS query builder, and calendar date helpers.
- `packages/public-portal` — published Orange County council allowlist and date floor (`2020-01-01`).
- `packages/search-query-parser` — natural-language city, body, document type, and date facet extraction.
- `packages/public-search-core` — search/catalog/document handlers, Zod row decoders, and SSR HTML rendering.
- `packages/archive-web` — HTTP API, `/ai` SSR endpoint, and `/mcp` read-only MCP server backed by PostgreSQL.
- `packages/search` — static browser frontend and nginx container.

## Work

Use Node.js 24 or newer and npm. Run `npm ci --ignore-scripts` once from the root. Keep changes and their tests in the relevant package. SQL checks live in [schema/tests](schema/tests/).

To start a local copy, run the following from the root.

```bash
docker compose up --build -d
```

The site listens on `http://127.0.0.1:8080` by default. Optional settings live in a local `.env` file.

- Site settings include `SITE_ORIGIN`, `SEARCH_BIND`, `SEARCH_PORT`, `REDIRECT_HOSTS`
- Postgres settings include `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DATA_DIR`, `POSTGRES_SHARED_BUFFERS`, `POSTGRES_EFFECTIVE_CACHE_SIZE`
- Read-only database settings include `ARCHIVE_DATABASE_URL`, `ARCHIVE_DATABASE_URL_FILE`, `ARCHIVE_READER_DSN_FILE`
- For the optional tunnel (`docker compose --profile tunnel up --build -d`), set `CLOUDFLARED_DIR`

### Load the database from an export

```bash
make load-archive EXPORT=/path/to/export
```

This loads a `pg_dump` directory export into a staging database (`<db>_new`), applies `schema/archive_after_restore.sql` and `schema/archive_search.sql`, verifies `counts.tsv` when present via `schema/archive_verify_counts.sql`, and swaps it into place in one transaction via `schema/archive_swap.sql` while keeping the previous database as `<db>_old` (pass `REPLACE=1` if the target already holds documents, and `DB=<name>` to override the database name). If a load fails before completion, `/tmp/archive-dump` remains in the Postgres container until the next `make load-archive` run (or manual removal).

To roll back after a swap, stop the API and run:

```sql
BEGIN; ALTER DATABASE archive RENAME TO archive_bad; ALTER DATABASE archive_old RENAME TO archive; COMMIT;
```

## Count a result

Run `npm run check` from the root. The build and tests must pass. For a search change, include a query and its expected results. Open a pull request with the check result and the behaviour you verified. CI also tests archive paging against PostgreSQL 16.

Remove temporary exports and test resources. The maintainer deploys the approved revision separately. The [CI workflow](.github/workflows/ci.yml) only checks the change.

## Never

Commit local credentials or database exports, point tests at production, or replace a populated database without approval.

[MIT license](LICENSE)
