begin;

create function public.search_tag_suggestions(p_prefix text)
returns table(name text, emoji text, uses bigint)
language sql stable security invoker set search_path = public as $$
  with term as (select lower(btrim(coalesce(p_prefix, ''))) as value)
  select min(t.name) as name, min(t.emoji) as emoji, count(*) as uses
  from public.food_tags t
  join public.foods f on f.id = t.food_id and f.active
  cross join term
  where term.value <> '' and left(lower(t.name), char_length(term.value)) = term.value
  group by lower(t.name)
  order by count(*) desc, lower(min(t.name))
  limit 8;
$$;

create function public.search_discovery_suggestions(p_prefix text)
returns table(kind text, label text)
language sql stable security invoker set search_path = public as $$
  with term as (select lower(btrim(coalesce(p_prefix, ''))) as value),
  matches as (
    select 'food'::text as kind, min(f.name) as label
    from public.foods f
    cross join term
    where f.active and term.value <> '' and left(lower(f.name), char_length(term.value)) = term.value
    group by lower(f.name)
    union all
    select 'restaurant'::text, min(r.name)
    from public.restaurants r
    cross join term
    where term.value <> '' and left(lower(r.name), char_length(term.value)) = term.value
    group by lower(r.name)
  ), ranked as (
    select matches.*, row_number() over (partition by kind order by lower(label)) as position
    from matches
  )
  select kind, label from ranked
  where position <= 5
  order by position, kind, lower(label)
  limit 8;
$$;

revoke all on function public.search_tag_suggestions(text), public.search_discovery_suggestions(text) from public;
grant execute on function public.search_tag_suggestions(text), public.search_discovery_suggestions(text) to anon, authenticated;

commit;
