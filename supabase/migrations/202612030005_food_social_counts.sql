begin;
create table public.food_share_events (
  event_id uuid primary key,
  food_id uuid not null references public.foods(id) on delete cascade,
  channel text not null check (channel in ('copy','facebook','whatsapp','x','telegram','native')),
  created_at timestamptz not null default now()
);
create index food_share_events_food_idx on public.food_share_events(food_id);
alter table public.food_share_events enable row level security;
revoke all on public.food_share_events from public, anon, authenticated;

create function public.get_food_social_stats(p_food_ids uuid[])
returns table(food_id uuid, voter_count bigint, share_count bigint)
language sql stable security definer set search_path = public as $$
  select f.id,
    (select count(distinct v.user_id) from public.tag_votes v join public.food_tags t on t.id = v.tag_id where t.food_id = f.id),
    (select count(*) from public.food_share_events s where s.food_id = f.id)
  from public.foods f where f.active and f.id = any(p_food_ids)
  limit 500;
$$;
create function public.record_food_share(p_food_id uuid, p_event_id uuid, p_channel text)
returns bigint language plpgsql security definer set search_path = public as $$
begin
  if not exists(select 1 from public.foods where id = p_food_id and active) then
    raise exception 'Хоол олдсонгүй.';
  end if;
  insert into public.food_share_events(event_id, food_id, channel)
    values(p_event_id, p_food_id, p_channel) on conflict(event_id) do nothing;
  return (select count(*) from public.food_share_events where food_id = p_food_id);
end; $$;
revoke all on function public.get_food_social_stats(uuid[]) from public;
revoke all on function public.record_food_share(uuid,uuid,text) from public;
grant execute on function public.get_food_social_stats(uuid[]) to anon, authenticated;
grant execute on function public.record_food_share(uuid,uuid,text) to anon, authenticated;
commit;
