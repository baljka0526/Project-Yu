create table public.food_comments (
  id uuid primary key default gen_random_uuid(),
  food_id uuid references public.foods(id) on delete cascade,
  sample_key text check (sample_key like 'sample-%'),
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 500),
  image_url text,
  created_at timestamptz not null default now(),
  check (num_nonnulls(food_id, sample_key) = 1)
);
create index on public.food_comments (food_id, created_at desc);
create index on public.food_comments (sample_key, created_at desc) where sample_key is not null;
alter table public.food_comments enable row level security;
grant select on public.food_comments to anon, authenticated;
grant insert on public.food_comments to authenticated;
create policy "Read food comments" on public.food_comments for select using (true);
create policy "Post own food comments" on public.food_comments for insert to authenticated
  with check (user_id = auth.uid());
