-- Pin the memory ranking functions to PostgreSQL's built-in catalog.
-- Both functions use built-ins and schema-qualified OurHome function calls only.
-- This is a security hardening change; ranking behavior remains unchanged.

create or replace function public.ourhome_memory_rank_score(
  p_weight double precision,
  p_memory_tier text,
  p_memory_kind text,
  p_confidence numeric,
  p_reinforcement_count integer,
  p_is_protected boolean,
  p_last_referenced_at timestamp with time zone,
  p_timestamp timestamp with time zone
)
returns double precision
language sql
stable
set search_path = ''
as $function$
  select
    least(6.0, greatest(0.0, coalesce(p_weight, 1.0)))
    + case lower(coalesce(p_memory_tier, ''))
        when 'core' then 1.20
        when 'episodic' then 0.25
        else 0.0
      end
    + case lower(coalesce(p_memory_kind, ''))
        when 'identity' then 0.35
        when 'relationship' then 0.30
        when 'boundary' then 0.35
        when 'preference' then 0.20
        when 'project' then 0.12
        when 'event' then 0.10
        else 0.0
      end
    + case when coalesce(p_is_protected, false) then 0.85 else 0.0 end
    + least(0.70, greatest(0.0, coalesce(p_confidence, 0.0)::double precision) * 0.70)
    + least(0.85, ln(1.0 + greatest(0, coalesce(p_reinforcement_count, 0))) * 0.22)
    + case
        when p_last_referenced_at is not null
          then greatest(0.0, 0.45 - extract(epoch from (now() - p_last_referenced_at)) / 86400.0 * 0.015)
        when p_timestamp is not null
          then greatest(0.0, 0.20 - extract(epoch from (now() - p_timestamp)) / 86400.0 * 0.004)
        else 0.0
      end;
$function$;

create or replace function public.ourhome_memory_rank_weight_trigger()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  base_weight double precision;
  meta jsonb;
begin
  meta := coalesce(new.metadata, '{}'::jsonb);
  if not (meta ? '_ourhome_base_weight') then
    base_weight := least(6.0, greatest(0.0, coalesce(new.weight, 1.0)));
    new.metadata := jsonb_set(meta, '{_ourhome_base_weight}', to_jsonb(base_weight), true);
  else
    base_weight := least(6.0, greatest(0.0, coalesce((meta ->> '_ourhome_base_weight')::double precision, new.weight, 1.0)));
  end if;

  new.weight := public.ourhome_memory_rank_score(
    base_weight,
    new.memory_tier,
    new.memory_kind,
    new.confidence,
    new.confirmation_count,
    new.is_protected,
    new.last_referenced_at,
    new.timestamp
  );
  return new;
end;
$function$;

select pg_notify('pgrst', 'reload schema');
