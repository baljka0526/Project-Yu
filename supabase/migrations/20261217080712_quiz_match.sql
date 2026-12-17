create schema if not exists quiz_private;
revoke all on schema quiz_private from public, anon, authenticated;

create table quiz_private.profiles (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  answers jsonb not null check (jsonb_typeof(answers)='array' and jsonb_array_length(answers)=13 and pg_column_size(answers)<2048)
);
create table quiz_private.invites (
  owner_id uuid primary key references quiz_private.profiles(owner_id) on delete cascade,
  token uuid unique not null default gen_random_uuid(),
  expires_at timestamptz not null default (now()+interval '24 hours'),
  attempts uuid[] not null default '{}'
);
create index quiz_expiry on quiz_private.invites(expires_at);
create table quiz_private.config (key_hash bytea primary key);
alter table quiz_private.profiles enable row level security;
alter table quiz_private.invites enable row level security;
alter table quiz_private.config enable row level security;

-- A dedicated server credential. Only its SHA-256 digest is provisioned in config.
create function public.quiz_match(p_key text, p_action text, p_user uuid, p_answers jsonb,
                                   p_token uuid, p_attempt uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  link quiz_private.invites;
  saved jsonb;
  recipient text;
begin
  if not exists (select 1 from quiz_private.config where key_hash=sha256(convert_to(p_key,'UTF8'))) then
    raise insufficient_privilege;
  end if;
  if p_user is not null then
    if p_answers is not null then
      insert into quiz_private.profiles values(p_user,p_answers) on conflict do nothing;
    end if;
    select answers into saved from quiz_private.profiles where owner_id=p_user;
  end if;
  if p_action='save' then return to_jsonb(saved is not null); end if;
  if p_action='invite' then
    if saved is null then return null; end if;
    insert into quiz_private.invites(owner_id) values(p_user)
    on conflict(owner_id) do update set token=excluded.token,expires_at=excluded.expires_at,attempts='{}'
      where quiz_private.invites.expires_at<=now();
    select * into link from quiz_private.invites where owner_id=p_user;
    return jsonb_build_object('token',link.token,'expires',link.expires_at);
  end if;
  if p_action='compare' and p_attempt is not null then
    select * into link from quiz_private.invites where token=p_token and expires_at>now() for update;
    if not found then return jsonb_build_object('error','expired'); end if;
    if link.owner_id=p_user then return jsonb_build_object('error','self'); end if;
    if coalesce(saved,p_answers) is null then return null; end if;
    if not (p_attempt=any(link.attempts)) then
      if cardinality(link.attempts)>=30 then return jsonb_build_object('error','limit'); end if;
      update quiz_private.invites set attempts=array_append(attempts,p_attempt) where token=p_token;
    end if;
    select email into recipient from auth.users where id=link.owner_id and email_confirmed_at is not null;
    return jsonb_build_object('recipient',recipient,'owner',(select answers from quiz_private.profiles where owner_id=link.owner_id),
                              'guest',coalesce(saved,p_answers));
  end if;
  raise invalid_parameter_value;
end $$;
revoke all on function public.quiz_match(text,text,uuid,jsonb,uuid,uuid) from public, authenticated, anon;
grant execute on function public.quiz_match(text,text,uuid,jsonb,uuid,uuid) to anon;

-- On Supabase, remove expired links and delivery identifiers. Account answers stay private.
do $$
begin
  if exists(select from pg_available_extensions where name='pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('tastechek-expired-quiz-links','* * * * *',
      'delete from quiz_private.invites where expires_at <= now()');
  end if;
end $$;
