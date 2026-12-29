# Council Alerts

Public full-text search portal for Orange County city council agendas, minutes, transcripts, and staff reports ([councilalerts.org](https://councilalerts.org)).

## Start the Site

```bash
docker compose up --build -d
```

The site listens on `http://127.0.0.1:8080` by default. Configure `SITE_ORIGIN`, `SEARCH_PORT`, `REDIRECT_HOSTS`, `POSTGRES_DATA_DIR`, or `--profile tunnel` with `CLOUDFLARED_DIR` in a local `.env` file.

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
