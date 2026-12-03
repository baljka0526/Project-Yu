create table public.review_shares (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.reviews(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index review_shares_review_id_idx on public.review_shares(review_id);
alter table public.review_shares enable row level security;
create policy "Review shares are readable" on public.review_shares for select using (true);
create policy "Users record their own shares" on public.review_shares for insert to authenticated with check (user_id = auth.uid());
