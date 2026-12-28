\set ON_ERROR_STOP on

-- One-time deploy step granting archive_reader a freshly minted login password
-- stored only in the host's 0600 DSN secret file:
--   psql -X -v ON_ERROR_STOP=1 -v password='<secret>' -f sql/archive_reader_login.sql
ALTER ROLE archive_reader LOGIN PASSWORD :'password';
