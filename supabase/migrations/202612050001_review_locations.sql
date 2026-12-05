begin;
create function public.set_restaurant_coordinates_from_review(p_food_id uuid,p_request_id uuid,p_latitude double precision,p_longitude double precision,p_address text) returns void
language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is null or not exists(select 1 from public.review_publications where request_id=p_request_id and food_id=p_food_id and user_id=auth.uid()) then
    raise exception 'Байршил нэмэх эрхгүй.' using errcode='42501';
  end if;
  update public.restaurants r set latitude=p_latitude,longitude=p_longitude,
    address=case when btrim(coalesce(r.address,''))='' then btrim(coalesce(p_address,'')) else r.address end
  from public.foods f
  where f.id=p_food_id and r.id=f.restaurant_id and r.latitude is null and r.longitude is null;
end; $$;
revoke all on function public.set_restaurant_coordinates_from_review(uuid,uuid,double precision,double precision,text) from public,anon;
grant execute on function public.set_restaurant_coordinates_from_review(uuid,uuid,double precision,double precision,text) to authenticated;
create function public.publish_food_review_at_location(
  p_request_id uuid, p_food_name text, p_restaurant_name text, p_address text,
  p_price integer, p_body text, p_image_urls text[] default '{}',
  p_food_id uuid default null, p_restaurant_id uuid default null,
  p_latitude double precision default null, p_longitude double precision default null
) returns uuid language plpgsql security invoker set search_path=public as $$
declare
  actor uuid := auth.uid(); target_restaurant uuid; target_food uuid; target_review uuid;
  receipt public.review_publications; fingerprint text;
  food_name text := btrim(coalesce(p_food_name,'')); restaurant_name text := btrim(coalesce(p_restaurant_name,''));
  review_body text := btrim(coalesce(p_body,'')); images text[] := coalesce(p_image_urls,'{}');
begin
  if actor is null then raise exception 'Нэвтрэх шаардлагатай.' using errcode='42501'; end if;
  if p_request_id is null or char_length(food_name) not between 2 and 120 or char_length(restaurant_name) not between 2 and 120
    or char_length(coalesce(p_address,''))>240 or p_price is null or p_price<1
    or char_length(review_body)>500 or (char_length(review_body)>0 and char_length(review_body)<10)
    or (review_body='' and cardinality(images)=0) or cardinality(images)>5
    or (p_latitude is null)<>(p_longitude is null)
    or (p_latitude is not null and (p_latitude not between -90 and 90 or p_longitude not between -180 and 180))
    or exists(select 1 from unnest(images) u where u is null or btrim(u)='' or u !~ '^https://') then
    raise exception 'Шүүмжийн талбарууд эсвэл зургууд буруу байна.' using errcode='22023';
  end if;
  fingerprint := encode(sha256(convert_to(case when p_latitude is null then jsonb_build_array(food_name,restaurant_name,coalesce(p_address,''),p_price,review_body,images,p_food_id,p_restaurant_id) else jsonb_build_array(food_name,restaurant_name,coalesce(p_address,''),p_price,review_body,images,p_food_id,p_restaurant_id,p_latitude,p_longitude) end::text,'UTF8')),'hex');
  perform pg_advisory_xact_lock(hashtextextended(actor::text||p_request_id::text,0));
  select * into receipt from public.review_publications where request_id=p_request_id;
  if found then
    if receipt.user_id<>actor or receipt.payload_hash<>fingerprint then raise exception 'Оролдлогын мэдээлэл өөрчлөгдсөн.' using errcode='22023'; end if;
    return receipt.food_id;
  end if;
  -- Serialize identity lookup + insert without imposing a new restaurant naming policy.
  perform pg_advisory_xact_lock(hashtextextended(lower(restaurant_name),1));
  if p_restaurant_id is not null then
    select id into target_restaurant from public.restaurants where id=p_restaurant_id and lower(btrim(name))=lower(restaurant_name);
    if not found then raise exception 'Сонгосон газар олдсонгүй.' using errcode='22023'; end if;
  else
    select id into target_restaurant from public.restaurants where lower(btrim(name))=lower(restaurant_name) order by created_at,id limit 1;
    if not found then
      insert into public.restaurants(name,address,city,latitude,longitude) values(restaurant_name,btrim(coalesce(p_address,'')),'',p_latitude,p_longitude) returning id into target_restaurant;
    end if;
  end if;
  if p_food_id is not null then
    select id into target_food from public.foods where id=p_food_id and active and restaurant_id=target_restaurant and lower(btrim(name))=lower(food_name);
    if not found then raise exception 'Сонгосон хоол олдсонгүй.' using errcode='22023'; end if;
  else
    select id into target_food from public.foods where active and restaurant_id=target_restaurant and lower(btrim(name))=lower(food_name) order by created_at,id limit 1;
    if not found then
      insert into public.foods(restaurant_id,name,category,price_min,price_max,image_url,quote)
      values(target_restaurant,food_name,'Бусад',p_price,p_price,coalesce(images[1],''),review_body) returning id into target_food;
    end if;
  end if;
  insert into public.reviews(food_id,restaurant_id,user_id,label,body,price_paid,image_url,image_urls)
  values(target_food,target_restaurant,actor,'',review_body,p_price,images[1],images)
  on conflict(food_id,user_id) do update set body=excluded.body,price_paid=excluded.price_paid,image_url=excluded.image_url,image_urls=excluded.image_urls
  returning id into target_review;
  insert into public.review_publications(request_id,user_id,food_id,review_id,payload_hash)
  values(p_request_id,actor,target_food,target_review,fingerprint);
  if p_latitude is not null then perform public.set_restaurant_coordinates_from_review(target_food,p_request_id,p_latitude,p_longitude,p_address); end if;
  return target_food;
end; $$;
revoke all on function public.publish_food_review_at_location(uuid,text,text,text,integer,text,text[],uuid,uuid,double precision,double precision) from public,anon;
grant execute on function public.publish_food_review_at_location(uuid,text,text,text,integer,text,text[],uuid,uuid,double precision,double precision) to authenticated;
commit;
