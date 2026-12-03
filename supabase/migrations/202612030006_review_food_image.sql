begin;
-- Cover images belong to foods; review uploads must fill a missing cover too.
create function public.sync_review_food_image()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'published' and nullif(btrim(new.image_url), '') is not null then
    update public.foods set image_url = new.image_url,
      quote = coalesce(nullif(btrim(quote), ''), new.body)
    where id = new.food_id and nullif(btrim(image_url), '') is null;
  end if;
  return new;
end; $$;
create trigger sync_review_food_image after insert or update of image_url, status on public.reviews
for each row execute function public.sync_review_food_image();

-- Repair already-published reviews whose food was created before uploading a photo.
with first_images as (
  select distinct on (food_id) food_id, image_url, body
  from public.reviews
  where status = 'published' and nullif(btrim(image_url), '') is not null
  order by food_id, created_at, id
)
update public.foods f set image_url = r.image_url,
  quote = coalesce(nullif(btrim(f.quote), ''), r.body)
from first_images r
where f.id = r.food_id and nullif(btrim(f.image_url), '') is null;
commit;
