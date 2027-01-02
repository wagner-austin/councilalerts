\set ON_ERROR_STOP on

SELECT count(*) = 1 AS db_exists FROM pg_database WHERE datname = :'db' \gset

\if :db_exists
SELECT pg_terminate_backend(pid)
FROM pg_stat_activity
WHERE datname IN (:'db', :'stage_db') AND pid <> pg_backend_pid();
BEGIN;
ALTER DATABASE :"db" RENAME TO :"old_db";
ALTER DATABASE :"stage_db" RENAME TO :"db";
COMMIT;
\else
SELECT pg_terminate_backend(pid)
FROM pg_stat_activity
WHERE datname = :'stage_db' AND pid <> pg_backend_pid();
ALTER DATABASE :"stage_db" RENAME TO :"db";
\endif
