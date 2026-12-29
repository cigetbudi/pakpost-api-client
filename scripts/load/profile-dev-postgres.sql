-- Run on the isolated development database only; no IDs or body/header values returned.
\set ON_ERROR_STOP on
BEGIN READ ONLY;
SET LOCAL statement_timeout = '5s';
SET LOCAL lock_timeout = '1s';
-- The client connects to fixed loopback port 5433; Docker may report a bridge address.
SELECT current_database() = 'pakpost_dev' AS correct_name \gset
\if :correct_name
\else
  \echo Refusing unexpected database name
  SELECT 1/0;
\endif
\echo Saved request index: manual ordering, sample collection (metadata projection)
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)
SELECT "Id", "Name", "Method", "FolderId", "CollectionId", revision, "Url", "HeadersJson"
FROM collection.saved_requests
WHERE "CollectionId" = (SELECT "CollectionId" FROM collection.saved_requests LIMIT 1)
ORDER BY sort_order, "Id" LIMIT 51;
\echo Saved request index: name ordering, sample collection (metadata projection)
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)
SELECT "Id", "Name", "Method", "FolderId", "CollectionId", revision, "Url", "HeadersJson"
FROM collection.saved_requests
WHERE "CollectionId" = (SELECT "CollectionId" FROM collection.saved_requests LIMIT 1)
ORDER BY "Name", "Id" LIMIT 51;
\echo Saved request count: sample collection
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)
SELECT count(*) FROM collection.saved_requests
WHERE "CollectionId" = (SELECT "CollectionId" FROM collection.saved_requests LIMIT 1);
ROLLBACK;
