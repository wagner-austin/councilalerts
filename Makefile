SHELL := /bin/sh
.SHELLFLAGS := -eu -c

EXPORT ?=
DB ?= $(or $(POSTGRES_DB),archive)
PG_USER ?= $(or $(POSTGRES_USER),postgres)
PG_SERVICE ?= $(or $(ARCHIVE_PG_SERVICE),archive-pg)
REPLACE ?= 0
DC := docker compose -f docker-compose.yml

.PHONY: load-archive

load-archive:
	test -n "$(EXPORT)"
	test -f "$(EXPORT)/dump/toc.dat" -o -f "$(EXPORT)/toc.dat"
	test ! -f "$(EXPORT)/SHA256SUMS" || (cd "$(EXPORT)" && sha256sum -c SHA256SUMS)
	$(DC) exec -T $(PG_SERVICE) psql -X -v ON_ERROR_STOP=1 -U $(PG_USER) -d postgres -v db=$(DB) -v stage_db=$(DB)_new -v old_db=$(DB)_old -v replace=$(REPLACE) < schema/archive_prepare_stage.sql
	$(DC) exec -T $(PG_SERVICE) rm -rf /tmp/archive-dump
	$(DC) cp "$$(test -d "$(EXPORT)/dump" && printf '%s' "$(EXPORT)/dump" || printf '%s' "$(EXPORT)")" $(PG_SERVICE):/tmp/archive-dump
	$(DC) exec -T $(PG_SERVICE) pg_restore --username=$(PG_USER) --dbname=$(DB)_new --format=directory --jobs=4 --no-owner --no-privileges --exit-on-error /tmp/archive-dump
	$(DC) exec -T $(PG_SERVICE) rm -rf /tmp/archive-dump
	$(DC) exec -T $(PG_SERVICE) psql -X -v ON_ERROR_STOP=1 -U $(PG_USER) -d $(DB)_new < schema/archive_after_restore.sql
	$(DC) exec -T $(PG_SERVICE) psql -X -v ON_ERROR_STOP=1 -U $(PG_USER) -d $(DB)_new < schema/archive_search.sql
	test -z "$${ARCHIVE_READER_PASSWORD:-}" || $(DC) exec -T $(PG_SERVICE) psql -X -v ON_ERROR_STOP=1 -U $(PG_USER) -d $(DB)_new -v password="$$ARCHIVE_READER_PASSWORD" < schema/archive_reader_login.sql
	test ! -f "$(EXPORT)/counts.tsv" || cat schema/archive_counts.sql schema/archive_verify_counts.sql | $(DC) exec -T $(PG_SERVICE) psql -X -v ON_ERROR_STOP=1 -U $(PG_USER) -d $(DB)_new -v schema=public
	$(DC) exec -T $(PG_SERVICE) psql -X -v ON_ERROR_STOP=1 -U $(PG_USER) -d postgres -v db=$(DB) -v stage_db=$(DB)_new -v old_db=$(DB)_old < schema/archive_swap.sql
