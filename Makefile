SHELL := /bin/sh
.SHELLFLAGS := -eu -c

EXPORT ?=
DB ?= $(or $(POSTGRES_DB),archive)
PG_USER ?= $(or $(POSTGRES_USER),postgres)
PG_SERVICE ?= $(or $(ARCHIVE_PG_SERVICE),archive-pg)
REPLACE ?= 0
MEETING_ID ?=
SOURCE_URL ?=
TRANSCRIPT_JSON ?=
SILENCE_TSV ?=
CORRECTIONS_TSV ?=
TITLE ?=
PAGE_CHARS ?= 3200
DRY_RUN ?= 0
DC := docker compose -f docker-compose.yml
PSQL ?= $(DC) exec -T $(PG_SERVICE) psql

.PHONY: load-archive load-transcript undo-transcript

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

load-transcript:
	test -n "$(MEETING_ID)"
	test -n "$(SOURCE_URL)"
	test -f "$(TRANSCRIPT_JSON)"
	jq -e '.segments | type == "array"' "$(TRANSCRIPT_JSON)" >/dev/null
	test -z "$(SILENCE_TSV)" || test -f "$(SILENCE_TSV)"
	test -z "$(CORRECTIONS_TSV)" || test -f "$(CORRECTIONS_TSV)"
	tmp="$$(mktemp)"; trap 'rm -f "$$tmp"' EXIT; \
	cat schema/load_transcript_stage.sql > "$$tmp"; \
	printf '%s\n' "COPY _lt_raw_json (payload) FROM STDIN WITH (FORMAT csv, QUOTE E'\x01', DELIMITER E'\x02');" >> "$$tmp"; \
	jq -c . "$(TRANSCRIPT_JSON)" >> "$$tmp"; \
	printf '%s\n' '\.' >> "$$tmp"; \
	if [ -n "$(SILENCE_TSV)" ]; then \
		printf '%s\n' "COPY _lt_silences (start_sec, end_sec) FROM STDIN WITH (FORMAT text);" >> "$$tmp"; \
		awk '{print}' "$(SILENCE_TSV)" >> "$$tmp"; \
		printf '%s\n' '\.' >> "$$tmp"; \
	fi; \
	if [ -n "$(CORRECTIONS_TSV)" ]; then \
		printf '%s\n' "COPY _lt_corrections (time_sec, heard_text, right_text, minutes_ref) FROM STDIN WITH (FORMAT csv, HEADER true, DELIMITER E'\t', QUOTE E'\x01');" >> "$$tmp"; \
		awk '{print}' "$(CORRECTIONS_TSV)" >> "$$tmp"; \
		printf '%s\n' '\.' >> "$$tmp"; \
	fi; \
	cat schema/load_transcript.sql >> "$$tmp"; \
	$(PSQL) -X -v ON_ERROR_STOP=1 -U $(PG_USER) -d $(DB) \
		-v meeting_id="$(MEETING_ID)" \
		-v source_url="$(SOURCE_URL)" \
		-v title="$(TITLE)" \
		-v page_chars="$(PAGE_CHARS)" \
		-v dry_run="$(DRY_RUN)" < "$$tmp"

undo-transcript:
	test -n "$(MEETING_ID)"
	$(PSQL) -X -v ON_ERROR_STOP=1 -U $(PG_USER) -d $(DB) \
		-v meeting_id="$(MEETING_ID)" < schema/undo_transcript.sql
