\set ON_ERROR_STOP on

DO $$
DECLARE
    mismatches bigint;
BEGIN
    SELECT count(*) INTO mismatches
    FROM (
        (SELECT table_name, city, n FROM public.export_counts EXCEPT SELECT table_name, city, n FROM public.archive_count_now)
        UNION ALL
        (SELECT table_name, city, n FROM public.archive_count_now EXCEPT SELECT table_name, city, n FROM public.export_counts)
    ) diff;
    IF mismatches <> 0 THEN
        RAISE EXCEPTION 'load-archive: count verification failed (% differing rows); live database untouched', mismatches;
    END IF;
END
$$;

DROP VIEW IF EXISTS public.archive_count_now;
