-- Move aged one-off conversational snapshots out of the active working queue.
-- These exact rows were manually reviewed as completed or time-bound snippets;
-- keep every original row and its contents, with a reversible archive reason.
-- No memory rows are deleted.

update public.memory_marks
set status = 'archived',
    settled_at = coalesce(settled_at, now()),
    metadata = coalesce(metadata, '{}'::jsonb)
      || jsonb_build_object(
        'archive_reason', 'legacy_stale_oneoff_context',
        'archived_at', now()
      )
where id in (
  'e0a1071b-d31a-4773-bf1a-f336e01459b4',
  '852aedb7-67ef-4660-950e-cf49048de194',
  '5b754b64-de0b-4c4c-8b8b-7343e7bd1271',
  '16d0964a-bcbd-4735-9d5b-90bc04caeee3',
  '05fa7823-885e-4010-b7d5-ea6beced1cdf',
  '6fad063e-b900-4f35-99c6-0ecb4250a6df',
  'c5b83521-c1c0-49c8-838c-4dec2eda2f4d',
  '5bc90d81-0ad1-418a-8b63-e2a8282ac9fc',
  '57bd7e9e-da72-4eb8-aa8b-596e4f7a4a89',
  '62200354-f6c7-46f2-982b-86b79e38d6dd',
  '23509833-6d79-4789-bee7-866ca8af7acb',
  'cc92a82f-4fdd-4cb8-b42f-e1d806633486'
)
  and status in ('active', 'continued')
  and should_continue is true
  and created_at < now() - interval '72 hours'
  and coalesce(importance, 1) <= 3;

select pg_notify('pgrst', 'reload schema');
