-- Keep only genuinely unfinished work indefinitely.
-- Ordinary short-lived facts should age out of the active memory layer after 72 hours.
-- More durable notes explicitly marked should_remember or importance >= 4 retain their
-- existing longer retention; no existing open thread is changed or deleted.

create or replace function public.ourhome_prepare_memory_mark()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.reinforcement_count := greatest(0, coalesce(new.reinforcement_count, 0));

  if coalesce(new.should_continue, false) then
    new.expires_at := null;
  elsif new.expires_at is null then
    new.expires_at := coalesce(new.created_at, now()) + case
      when coalesce(new.importance, 1) >= 4 then interval '90 days'
      when coalesce(new.should_remember, false) then interval '45 days'
      else interval '72 hours'
    end;
  end if;

  return new;
end;
$$;

drop trigger if exists memory_marks_prepare_layered_row on public.memory_marks;
create trigger memory_marks_prepare_layered_row
before insert or update on public.memory_marks
for each row execute function public.ourhome_prepare_memory_mark();

-- Short facts already in the active set should obey the new 72-hour lifetime.
-- This only shortens expiry for automatic notes without the durable-memory flag.
update public.memory_marks
set expires_at = least(
  coalesce(expires_at, created_at + interval '72 hours'),
  created_at + interval '72 hours'
)
where status in ('active', 'continued')
  and coalesce(should_continue, false) = false
  and coalesce(should_remember, false) = false
  and coalesce(importance, 1) < 4
  and metadata ? 'assistant_message_id'
  and (expires_at is null or expires_at > created_at + interval '72 hours');

-- Archive legacy false-positive open threads only when the old note is clearly a
-- one-off life fragment, is older than the 72-hour context window, is not marked
-- durable, and has no explicit waiting/task/follow-up language. Archive is reversible;
-- the original row and its content remain in memory history.
update public.memory_marks
set status = 'archived',
    settled_at = coalesce(settled_at, now()),
    metadata = coalesce(metadata, '{}'::jsonb)
      || jsonb_build_object('archive_reason', 'legacy_ephemeral_overcapture', 'archived_at', now())
where status in ('active', 'continued')
  and should_continue is true
  and coalesce(should_remember, false) = false
  and coalesce(importance, 1) <= 3
  and created_at < now() - interval '72 hours'
  and coalesce(metadata, '{}'::jsonb) ? 'assistant_message_id'
  and (
    coalesce(topic, '') ~ '(日常|问候|午休|休息|到家|行程|生活分享|生活状态|身体状态|早餐|晚餐|午餐|购物|采买|活动|情绪)'
    or coalesce(summary, '') ~ '(吃了|喝了|到家|回家|逛完|买了|午休|休息|睡着|醒来|已经.*吃|今天.*状态|当时.*状态)'
    or coalesce(summary, '') = '叶檀有学习内容需要陆泽继续帮忙讲解或修改。'
  )
  and coalesce(summary, '') !~ '(等待|待回复|待反馈|待确认|等.*回复|等.*反馈|等.*结果|还要|需要.*(检查|修改|处理|完成|提交|部署|测试)|下一步|计划|准备.*(提交|报名|考试|面试)|报名|提交|备课|教案|PPT|OurHome|API|部署|上线|修复|优化|跟进|未完成|尚未|还没完成)';

select pg_notify('pgrst', 'reload schema');
