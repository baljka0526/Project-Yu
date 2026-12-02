create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Хэрэглэгч',
  avatar_url text,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.restaurants (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  address text not null default '',
  city text not null default '',
  latitude double precision,
  longitude double precision,
  phone text,
  hours jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.foods (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 120),
  category text not null default 'Бусад',
  price_min integer not null default 0 check (price_min >= 0),
  price_max integer not null default 0 check (price_max >= price_min),
  image_url text not null default '',
  quote text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.food_tags (
  id uuid primary key default gen_random_uuid(),
  food_id uuid not null references public.foods (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 32),
  emoji text not null default '✨' check (char_length(emoji) <= 8),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create unique index if not exists food_tags_food_name_unique on public.food_tags (food_id, lower(name));

create or replace function public.add_default_food_tags()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.food_tags (food_id, name, emoji, created_by)
  values
    (new.id, 'Хортой', '🍗', auth.uid()),
    (new.id, 'Амттай', '😍', auth.uid()),
    (new.id, 'Эвгүй ээ', '😬', auth.uid())
  on conflict do nothing;
  return new;
end;
$$;

drop trigger if exists food_tags_seed on public.foods;
create trigger food_tags_seed after insert on public.foods
for each row execute procedure public.add_default_food_tags();

create table if not exists public.tag_votes (
  id uuid primary key default gen_random_uuid(),
  tag_id uuid not null references public.food_tags (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (tag_id, user_id)
);

create table if not exists public.food_reactions (
  id uuid primary key default gen_random_uuid(),
  food_id uuid not null references public.foods (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  reaction text not null check (reaction in ('up', 'down')),
  created_at timestamptz not null default now(),
  unique (food_id, user_id)
);

create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  food_id uuid not null references public.foods (id) on delete cascade,
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  label text not null default '',
  body text not null default '' check (char_length(body) <= 500),
  image_url text,
  status text not null default 'published' check (status in ('published', 'hidden')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (food_id, user_id)
);

create table if not exists public.review_reactions (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.reviews (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  reaction text not null check (reaction in ('up', 'down')),
  created_at timestamptz not null default now(),
  unique (review_id, user_id)
);

create table if not exists public.review_replies (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.reviews (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false);
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(coalesce(new.email, 'user'), '@', 1)),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.restaurants enable row level security;
alter table public.foods enable row level security;
alter table public.food_tags enable row level security;
alter table public.tag_votes enable row level security;
alter table public.food_reactions enable row level security;
alter table public.reviews enable row level security;
alter table public.review_reactions enable row level security;
alter table public.review_replies enable row level security;

create policy "Profiles are visible to readers" on public.profiles for select to anon, authenticated using (true);
create policy "Admins manage profiles" on public.profiles for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "Active restaurants are visible" on public.restaurants for select to anon, authenticated using (true);
create policy "Signed in users add restaurants from reviews" on public.restaurants for insert to authenticated with check (auth.uid() is not null);
create policy "Admins update restaurants" on public.restaurants for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Admins delete restaurants" on public.restaurants for delete to authenticated using (public.is_admin());

create policy "Active foods are visible" on public.foods for select to anon, authenticated using (active or public.is_admin());
create policy "Signed in users add foods from reviews" on public.foods for insert to authenticated with check (auth.uid() is not null);
create policy "Admins update foods" on public.foods for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Admins delete foods" on public.foods for delete to authenticated using (public.is_admin());

create policy "Food tags are visible" on public.food_tags for select to anon, authenticated using (true);
create policy "Signed in users add tags" on public.food_tags for insert to authenticated with check (created_by = auth.uid());
create policy "Creators or admins delete tags" on public.food_tags for delete to authenticated using (created_by = auth.uid() or public.is_admin());

create policy "Tag votes are visible" on public.tag_votes for select to anon, authenticated using (true);
create policy "Signed in users vote once per tag" on public.tag_votes for insert to authenticated with check (user_id = auth.uid());
create policy "Users remove their tag vote" on public.tag_votes for delete to authenticated using (user_id = auth.uid());

create policy "Food reactions are visible" on public.food_reactions for select to anon, authenticated using (true);
create policy "Users add their own food reactions" on public.food_reactions for insert to authenticated with check (user_id = auth.uid());
create policy "Users update their own food reactions" on public.food_reactions for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "Users remove their own food reactions" on public.food_reactions for delete to authenticated using (user_id = auth.uid());

create policy "Published reviews are visible" on public.reviews for select to anon, authenticated using (status = 'published' or user_id = auth.uid() or public.is_admin());
create policy "Signed in users write reviews" on public.reviews for insert to authenticated with check (user_id = auth.uid());
create policy "Authors or admins update reviews" on public.reviews for update to authenticated using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid() or public.is_admin());
create policy "Authors or admins delete reviews" on public.reviews for delete to authenticated using (user_id = auth.uid() or public.is_admin());

create policy "Review reactions are visible" on public.review_reactions for select to anon, authenticated using (true);
create policy "Users add their own reactions" on public.review_reactions for insert to authenticated with check (user_id = auth.uid());
create policy "Users update their own reactions" on public.review_reactions for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "Users remove their own reactions" on public.review_reactions for delete to authenticated using (user_id = auth.uid());

create policy "Review replies are visible" on public.review_replies for select to anon, authenticated using (true);
create policy "Signed in users reply" on public.review_replies for insert to authenticated with check (user_id = auth.uid());
create policy "Authors update their replies" on public.review_replies for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "Authors delete their replies" on public.review_replies for delete to authenticated using (user_id = auth.uid());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('review-images', 'review-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "Public read review images" on storage.objects for select to anon, authenticated using (bucket_id = 'review-images');
create policy "Users upload review images to own folder" on storage.objects for insert to authenticated with check (bucket_id = 'review-images' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Users delete their own review images" on storage.objects for delete to authenticated using (bucket_id = 'review-images' and (storage.foldername(name))[1] = auth.uid()::text);
