\set ON_ERROR_STOP on

SELECT :'db' !~ '^[A-Za-z_][A-Za-z0-9_]*$' AS invalid_db \gset
\if :invalid_db
DO $$
BEGIN
    RAISE EXCEPTION 'load-archive: invalid database name';
END
$$;
\endif

SELECT count(*) = 1 AS db_exists FROM pg_database WHERE datname = :'db' \gset
SELECT count(*) > 0 AS old_exists FROM pg_database WHERE datname = :'old_db' \gset

\if :old_exists
DO $$
BEGIN
    RAISE EXCEPTION 'load-archive: backup database already exists; drop it manually before swapping again';
END
$$;
\endif

\if :db_exists
\connect :"db"
SELECT CASE
    WHEN to_regclass('public.documents') IS NULL THEN false
    ELSE (SELECT count(*) > 0 FROM public.documents)
END AS has_docs \gset
\if :has_docs
\if :replace
\else
DO $$
BEGIN
    RAISE EXCEPTION 'load-archive: target database holds documents; pass REPLACE=1 to load into stage and swap';
END
$$;
\endif
\endif
\connect postgres
\endif

SELECT pg_terminate_backend(pid)
FROM pg_stat_activity
WHERE datname = :'stage_db' AND pid <> pg_backend_pid();

DROP DATABASE IF EXISTS :"stage_db";
CREATE DATABASE :"stage_db";
