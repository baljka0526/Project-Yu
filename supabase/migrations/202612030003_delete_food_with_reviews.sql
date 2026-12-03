begin;
alter table public.foods add column created_by uuid references public.profiles(id) on delete set null;

-- Legacy listings have no creator field: assign the earliest recorded reviewer.
update public.foods f set created_by = (
  select r.user_id from public.reviews r where r.food_id = f.id order by r.created_at, r.id limit 1
);

create function public.set_food_creator()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if TG_OP = 'INSERT' then new.created_by := auth.uid();
  else new.created_by := old.created_by;
  end if;
  return new;
end; $$;
create trigger set_food_creator before insert or update on public.foods
for each row execute function public.set_food_creator();

create function public.delete_food_with_reviews(p_review_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare target_food uuid; owner_id uuid;
begin
  if auth.uid() is null then raise exception 'Нэвтрэх шаардлагатай.'; end if;
  select r.food_id into target_food from public.reviews r
    where r.id = p_review_id and (r.user_id = auth.uid() or public.is_admin());
  if target_food is null then raise exception 'Шүүмж олдсонгүй эсвэл устгах эрхгүй.'; end if;
  select f.created_by into owner_id from public.foods f where f.id = target_food for update;
  if not found then raise exception 'Хоол олдсонгүй.'; end if;
  if owner_id is distinct from auth.uid() and not public.is_admin() then
    raise exception 'Хоолыг анх нэмсэн хэрэглэгч эсвэл админ устгах боломжтой.';
  end if;
  delete from public.comment_votes where food_key = target_food::text;
  -- Foreign keys cascade to reviews, replies, shares, comments, tags and votes.
  delete from public.foods where id = target_food;
  return target_food;
end; $$;
revoke all on function public.delete_food_with_reviews(uuid) from public, anon;
grant execute on function public.delete_food_with_reviews(uuid) to authenticated;
commit;
