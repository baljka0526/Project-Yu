begin;
alter table public.reviews add column price_paid integer check (price_paid > 0);

-- Keep the food card price in sync with the latest submitted published review.
create function public.sync_review_food_price()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.price_paid is not null and new.status = 'published' then
    update public.foods set price_min = new.price_paid, price_max = new.price_paid
      where id = new.food_id;
  end if;
  return new;
end; $$;
create trigger sync_review_food_price after insert or update of price_paid, status on public.reviews
for each row execute function public.sync_review_food_price();
commit;
