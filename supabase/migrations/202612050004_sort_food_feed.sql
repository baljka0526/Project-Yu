begin;

create or replace function public.get_food_feed(
 p_offset integer default 0,p_limit integer default 24,p_tab text default 'all',
 p_lat double precision default null,p_lng double precision default null,p_query text default '',
 p_max_price integer default null,p_max_minutes integer default null,p_city text default '',p_allow_fallback boolean default false
) returns jsonb language sql stable security invoker set search_path=public as $$
with available as (
 select f.*,place.name as place_name,place.city,
 (select count(*) from public.food_reactions v where v.food_id=f.id and v.reaction='up') as ups,
 case when p_lat between -90 and 90 and p_lng between -180 and 180 and place.latitude is not null and place.longitude is not null then
 ceil((6371*2*asin(sqrt(least(1.0,greatest(0.0,power(sin(radians(place.latitude-p_lat)/2),2)+cos(radians(p_lat))*cos(radians(place.latitude))*power(sin(radians(place.longitude-p_lng)/2),2))))))*1.25/0.075) end as minutes
 from public.foods f join public.restaurants place on place.id=f.restaurant_id where f.active
), eligible as (
 select * from available where
 (coalesce(btrim(p_query),'')='' or position(lower(btrim(p_query)) in lower(concat_ws(' ',name,place_name,category,city)))>0)
 and (p_max_price is null or price_min<=p_max_price)
 and (p_max_minutes is null or minutes is null or minutes<=p_max_minutes)
 and (coalesce(btrim(p_city),'')='' or city='' or position(lower(p_city) in lower(city))>0 or position(lower(city) in lower(p_city))>0)
), mode as (select p_allow_fallback and not exists(select 1 from eligible) as fallback), ranked as (
 select a.id,row_number() over(order by
   case when not m.fallback and p_tab='nearby' and p_lat between -90 and 90 and p_lng between -180 and 180 then
     case when a.minutes is null then 4 when a.minutes<=5 then 0 when a.minutes<=15 then 1 when a.minutes<=30 then 2 else 3 end end asc nulls last,
   case when not m.fallback and p_tab='budget' then
     case when a.price_max<=0 then 2 when a.price_max<20000 then 0 else 1 end end asc nulls last,
   case when not m.fallback and p_tab='budget' then nullif(a.price_max,0) end asc nulls last,
   a.ups desc,
   case when not m.fallback and p_tab='nearby' then a.minutes end asc nulls last,
   a.created_at desc,a.id
 ) as rank_no
 from available a cross join mode m
 where m.fallback or exists(select 1 from eligible e where e.id=a.id)
), page as (
 select id,rank_no from ranked where rank_no>greatest(p_offset,0)
 order by rank_no limit least(greatest(p_limit,1),50)
)
select jsonb_build_object(
 'items',coalesce((select jsonb_agg(public.food_card_summary(id) order by rank_no) from page),'[]'::jsonb),
 'hasMore',exists(select 1 from ranked where rank_no>greatest(p_offset,0)+least(greatest(p_limit,1),50)),
 'nextOffset',greatest(p_offset,0)+(select count(*) from page),
 'showingRecommendations',(select fallback from mode)
);
$$;

commit;
