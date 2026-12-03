begin;

alter table public.profiles add column reviewer_number integer unique;

-- Allocate once on the server; serialize allocations to avoid concurrent duplicates.
create or replace function public.assign_reviewer_nickname()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare candidate integer;
begin
  if TG_OP = 'UPDATE' then
    new.reviewer_number := old.reviewer_number;
  else
    new.reviewer_number := null;
  end if;
  if new.reviewer_number is null then
    perform pg_advisory_xact_lock(20261203, 1);
    loop
      candidate := 10000 + floor(random() * 99990000)::integer;
      exit when not exists (select 1 from public.profiles where reviewer_number = candidate);
    end loop;
    new.reviewer_number := candidate;
  end if;
  new.display_name := 'Шүүмжлэгч #' || new.reviewer_number::text;
  return new;
end;
$$;

create trigger assign_reviewer_nickname
before insert or update on public.profiles
for each row execute function public.assign_reviewer_nickname();

-- Existing accounts also receive a permanent nickname.
update public.profiles set display_name = display_name where reviewer_number is null;
alter table public.profiles alter column reviewer_number set not null;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, avatar_url)
  values (new.id, new.raw_user_meta_data ->> 'avatar_url')
  on conflict (id) do nothing;
  return new;
end;
$$;

commit;
