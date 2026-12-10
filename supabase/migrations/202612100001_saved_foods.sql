create table if not exists public.saved_foods (
  user_id uuid not null references auth.users(id) on delete cascade,
  food_id uuid not null references public.foods(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, food_id)
);

create index if not exists saved_foods_user_recent_idx on public.saved_foods(user_id, created_at desc);

alter table public.saved_foods enable row level security;

create policy "Users can read their saved foods" on public.saved_foods
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Users can save foods" on public.saved_foods
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Users can remove their saved foods" on public.saved_foods
  for delete to authenticated using (user_id = (select auth.uid()));

grant select, insert, delete on public.saved_foods to authenticated;
