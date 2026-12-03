begin;
alter table public.reviews add column image_urls text[] not null default '{}';
update public.reviews set image_urls = array[image_url] where nullif(btrim(image_url), '') is not null;
alter table public.reviews add constraint review_image_limit check (cardinality(image_urls) <= 5);

-- Keep the existing cover-image contract for older clients and food cover sync.
create function public.normalize_review_images()
returns trigger language plpgsql set search_path = public as $$
begin
  if cardinality(new.image_urls) > 0 then
    new.image_url := new.image_urls[1];
  elsif nullif(btrim(new.image_url), '') is not null then
    new.image_urls := array[new.image_url];
  end if;
  return new;
end; $$;
create trigger normalize_review_images before insert or update of image_url, image_urls on public.reviews
for each row execute function public.normalize_review_images();
commit;
