#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat >&2 <<'EOF'
Usage: ./scripts/load-archive.sh [--replace] <export-dir> [database-name]

Loads a pg_dump directory export into a new staging database (<db>_new) beside
the live database, runs post-restore grants, vacuum freeze, search functions,
and counts.tsv verification inside <db>_new, and only then swaps <db> to
<db>_old and <db>_new to <db>.

If the target database already contains documents, the script refuses unless
--replace is passed. <db>_old is kept until dropped manually.

Examples:
  ./scripts/load-archive.sh ./export
  ./scripts/load-archive.sh --replace ./export archive
EOF
  exit 2
}

replace=0
if [[ $# -ge 1 && "$1" == "--replace" ]]; then
  replace=1
  shift
fi

[[ $# -ge 1 && $# -le 2 ]] || usage
export_dir="$1"
db_name="${2:-${POSTGRES_DB:-archive}}"
pg_user="${POSTGRES_USER:-postgres}"
pg_service="${ARCHIVE_PG_SERVICE:-archive-pg}"

[[ "$db_name" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || { echo "load-archive: invalid database name: $db_name" >&2; exit 2; }
stage_db="${db_name}_new"
old_db="${db_name}_old"

dump_dir="$export_dir/dump"
[[ -d "$dump_dir" ]] || dump_dir="$export_dir"
[[ -f "$dump_dir/toc.dat" ]] || { echo "load-archive: missing toc.dat in $dump_dir" >&2; exit 1; }

if [[ -f "$export_dir/SHA256SUMS" ]]; then
  (cd "$export_dir" && sha256sum -c SHA256SUMS)
fi

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
dc=(docker compose -f "$repo_root/docker-compose.yml")

db_exists=$("${dc[@]}" exec -T "$pg_service" psql -X -At -v ON_ERROR_STOP=1 -U "$pg_user" -d postgres \
  -c "SELECT count(*) FROM pg_database WHERE datname = '$db_name';")

if [[ "$db_exists" == "1" ]]; then
  has_docs=$("${dc[@]}" exec -T "$pg_service" psql -X -At -v ON_ERROR_STOP=1 -U "$pg_user" -d "$db_name" \
    -c "SELECT CASE WHEN to_regclass('public.documents') IS NULL THEN 0 ELSE (SELECT count(*) FROM public.documents) END;")
  if [[ "$has_docs" != "0" && "$replace" != "1" ]]; then
    echo "load-archive: target database '$db_name' holds $has_docs documents; pass --replace to load into '$stage_db' and swap (keeping '$old_db')" >&2
    exit 1
  fi
  old_exists=$("${dc[@]}" exec -T "$pg_service" psql -X -At -v ON_ERROR_STOP=1 -U "$pg_user" -d postgres \
    -c "SELECT count(*) FROM pg_database WHERE datname = '$old_db';")
  if [[ "$old_exists" != "0" ]]; then
    echo "load-archive: backup database '$old_db' already exists; drop it manually before swapping again" >&2
    exit 1
  fi
fi

"${dc[@]}" exec -T "$pg_service" psql -X -v ON_ERROR_STOP=1 -U "$pg_user" -d postgres \
  -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '$stage_db' AND pid <> pg_backend_pid();" \
  -c "DROP DATABASE IF EXISTS \"$stage_db\";" \
  -c "CREATE DATABASE \"$stage_db\";"

tar -C "$dump_dir" -cf - . | "${dc[@]}" exec -T "$pg_service" bash -euo pipefail -c "
  tmp=\$(mktemp -d)
  trap 'rm -rf \"\$tmp\"' EXIT
  tar -xf - -C \"\$tmp\"
  pg_restore --username=\"$pg_user\" --dbname=\"$stage_db\" --format=directory --jobs=4 --no-owner --no-privileges --exit-on-error \"\$tmp\"
"

"${dc[@]}" exec -T "$pg_service" psql -X -v ON_ERROR_STOP=1 -U "$pg_user" -d "$stage_db" < "$repo_root/schema/archive_after_restore.sql"
"${dc[@]}" exec -T "$pg_service" psql -X -v ON_ERROR_STOP=1 -U "$pg_user" -d "$stage_db" < "$repo_root/schema/archive_search.sql"

if [[ -n "${ARCHIVE_READER_PASSWORD:-}" ]]; then
  "${dc[@]}" exec -T "$pg_service" psql -X -v ON_ERROR_STOP=1 -U "$pg_user" -d "$stage_db" -v password="$ARCHIVE_READER_PASSWORD" < "$repo_root/schema/archive_reader_login.sql"
fi

if [[ -f "$export_dir/counts.tsv" ]]; then
  echo "load-archive: verifying row counts in $stage_db against export_counts..."
  "${dc[@]}" exec -T "$pg_service" psql -X -v ON_ERROR_STOP=1 -U "$pg_user" -d "$stage_db" -v schema=public < "$repo_root/schema/archive_counts.sql" >/dev/null
  mismatches=$("${dc[@]}" exec -T "$pg_service" psql -X -At -v ON_ERROR_STOP=1 -U "$pg_user" -d "$stage_db" -c "
    SELECT count(*) FROM (
      (SELECT table_name, city, n FROM public.export_counts EXCEPT SELECT table_name, city, n FROM public.archive_count_now)
      UNION ALL
      (SELECT table_name, city, n FROM public.archive_count_now EXCEPT SELECT table_name, city, n FROM public.export_counts)
    ) diff;
  ")
  "${dc[@]}" exec -T "$pg_service" psql -X -v ON_ERROR_STOP=1 -U "$pg_user" -d "$stage_db" -c "DROP VIEW IF EXISTS public.archive_count_now;" >/dev/null
  if [[ "$mismatches" != "0" ]]; then
    echo "load-archive: count verification failed in '$stage_db' ($mismatches differing rows); live '$db_name' untouched" >&2
    exit 1
  fi
  echo "load-archive: verified 0 count mismatches in $stage_db."
fi

if [[ "$db_exists" == "1" ]]; then
  "${dc[@]}" exec -T "$pg_service" psql -X -v ON_ERROR_STOP=1 -U "$pg_user" -d postgres \
    -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname IN ('$db_name', '$stage_db') AND pid <> pg_backend_pid();" \
    -c "ALTER DATABASE \"$db_name\" RENAME TO \"$old_db\";" \
    -c "ALTER DATABASE \"$stage_db\" RENAME TO \"$db_name\";"
  echo "load-archive: swapped '$stage_db' -> '$db_name' (previous database preserved as '$old_db')."
else
  "${dc[@]}" exec -T "$pg_service" psql -X -v ON_ERROR_STOP=1 -U "$pg_user" -d postgres \
    -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '$stage_db' AND pid <> pg_backend_pid();" \
    -c "ALTER DATABASE \"$stage_db\" RENAME TO \"$db_name\";"
  echo "load-archive: promoted '$stage_db' -> '$db_name'."
fi
