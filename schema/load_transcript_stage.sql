\set ON_ERROR_STOP on

BEGIN;

CREATE TEMP TABLE _lt_raw_json (
  payload jsonb NOT NULL
) ON COMMIT DROP;

CREATE TEMP TABLE _lt_silences (
  start_sec double precision NOT NULL,
  end_sec double precision NOT NULL
) ON COMMIT DROP;

CREATE TEMP TABLE _lt_corrections (
  time_sec integer NOT NULL,
  heard_text text NOT NULL,
  right_text text NOT NULL,
  minutes_ref text NOT NULL
) ON COMMIT DROP;
