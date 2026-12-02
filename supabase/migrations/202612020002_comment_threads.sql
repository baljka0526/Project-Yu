alter table public.food_comments add column parent_key text;
create index food_comments_parent_idx on public.food_comments(parent_key);

-- Root comments have no parent. References include their source so existing
-- review replies and sample entries can participate in the same discussion.
create function public.comment_target_exists(food_key text, target_key text)
returns boolean language sql stable security invoker set search_path = public as $$
  select exists (
    select 1 from food_comments c where 'comment:' || c.id = target_key
      and coalesce(c.food_id::text, c.sample_key) = food_key
    union all
    select 1 from review_replies r join reviews v on v.id = r.review_id
      where 'reply:' || r.id = target_key and v.food_id::text = food_key and v.status = 'published'
  ) or (food_key = 'sample-chicken' and target_key in ('reply:sample-reply-kfc','review:sample-review-kfc'));
$$;

create policy "Replies belong to their food" on public.food_comments as restrictive
for insert to authenticated with check (parent_key is null or
  public.comment_target_exists(coalesce(food_id::text, sample_key), parent_key));

create table public.comment_votes (
  food_key text not null,
  target_key text not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  reaction text not null check (reaction in ('up','down')),
  primary key (food_key, target_key, user_id)
);
alter table public.comment_votes enable row level security;
grant select on public.comment_votes to anon, authenticated;
grant insert, update on public.comment_votes to authenticated;
create policy "Read comment votes" on public.comment_votes for select using (true);
create policy "Cast comment vote" on public.comment_votes for insert to authenticated
with check (user_id = auth.uid() and public.comment_target_exists(food_key, target_key));
create policy "Change own comment vote" on public.comment_votes for update to authenticated
using (user_id = auth.uid()) with check (user_id = auth.uid() and public.comment_target_exists(food_key, target_key));
