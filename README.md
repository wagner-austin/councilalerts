# Council Alerts

Public full-text search portal for Orange County city council agendas, minutes, transcripts, and staff reports ([councilalerts.org](https://councilalerts.org)).

## Start the Site

```bash
docker compose up --build -d
```

The site listens on `http://127.0.0.1:8080` by default. Optional settings live in a local `.env` file:

- Site: `SITE_ORIGIN`, `SEARCH_BIND`, `SEARCH_PORT`, `REDIRECT_HOSTS`
- Postgres: `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DATA_DIR`, `POSTGRES_SHARED_BUFFERS`, `POSTGRES_EFFECTIVE_CACHE_SIZE`
- Read-only database connection: `ARCHIVE_DATABASE_URL`, `ARCHIVE_DATABASE_URL_FILE`, `ARCHIVE_READER_DSN_FILE`
- Optional tunnel (`docker compose --profile tunnel up --build -d`): `CLOUDFLARED_DIR`

## Load the Database From an Export

```bash
./scripts/load-archive.sh /path/to/export
```

This loads a `pg_dump` directory export into a staging database (`<db>_new`), applies `schema/archive_after_restore.sql` and `schema/archive_search.sql`, verifies `counts.tsv` when present, and swaps it into place while keeping the previous database as `<db>_old` (pass `--replace` if the target already holds documents).

## Build and Test From Source

Requires Node.js 24+ and npm:

```bash
npm ci --ignore-scripts
npm run check
```

## License

[MIT](LICENSE)
