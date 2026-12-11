-- Archive exact aged one-off or empty placeholder marks reviewed after batch one.
-- Keep original content in history; do not delete records or touch concrete pending work.

update public.memory_marks
set status = 'archived',
    settled_at = coalesce(settled_at, now()),
    metadata = coalesce(metadata, '{}'::jsonb)
      || jsonb_build_object(
        'archive_reason', 'legacy_stale_oneoff_context_batch_two',
        'archived_at', now()
      )
where id in (
  '5f820160-899d-4601-a67a-de02e8d9ca44',
  'a4e8efa0-5dca-4afa-92ed-7563406cc51a',
  '3ec907e2-5d07-4348-9914-31b7b4856d05',
  '43282e7a-4261-4eb5-9e65-77b154616bb4',
  '525db138-c221-47ca-96f6-680b5f3a1731',
  '9f3a9d95-bfc4-4366-97be-c9ec5cafc0b0',
  'c31f027b-6e97-49dc-8469-a1135419aa48',
  '8ace813f-5b8f-4d6e-944c-afd68456960e',
  'cbe5a7f4-e131-478b-977a-e1e3b3bdc3f2',
  'ea4da488-6f96-49ba-bd72-f08693ba550a'
)
  and status in ('active', 'continued')
  and should_continue is true
  and created_at < now() - interval '72 hours'
  and coalesce(importance, 1) <= 3;

select pg_notify('pgrst', 'reload schema');
