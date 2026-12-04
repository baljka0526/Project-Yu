begin;
create index if not exists comment_votes_food_target_reaction_idx on public.comment_votes(food_key,target_key,reaction);
create index if not exists reviews_food_status_created_idx on public.reviews(food_id,status,created_at,id);
create index if not exists review_replies_review_idx on public.review_replies(review_id);

-- One bounded card result; counts and ranking run inside Postgres, not over REST row samples.
create function public.food_card_summary(p_food_id uuid) returns jsonb
language sql stable security invoker set search_path=public as $$
with first_review as (
  select r.*,p.display_name,p.avatar_url from public.reviews r left join public.profiles p on p.id=r.user_id
  where r.food_id=p_food_id and r.status='published' order by r.created_at,r.id limit 1
), thread_votes as (
  select target_key,count(*) filter(where reaction='up') as ups,count(*) filter(where reaction='down') as downs
  from public.comment_votes where food_key=p_food_id::text group by target_key
), candidates as (
  select 'review:'||r.id as key,r.body,r.image_urls as images,r.created_at,p.display_name,p.avatar_url,
    (select count(*) from public.review_reactions v where v.review_id=r.id and v.reaction='up') as ups,
    (select count(*) from public.review_reactions v where v.review_id=r.id and v.reaction='down') as downs
  from public.reviews r left join public.profiles p on p.id=r.user_id where r.food_id=p_food_id and r.status='published'
  union all
  select 'comment:'||c.id,c.body,case when nullif(btrim(c.image_url),'') is null then '{}'::text[] else array[c.image_url] end,c.created_at,p.display_name,p.avatar_url,coalesce(v.ups,0),coalesce(v.downs,0)
  from public.food_comments c left join public.profiles p on p.id=c.user_id left join thread_votes v on v.target_key='comment:'||c.id where c.food_id=p_food_id
  union all
  select 'reply:'||q.id,q.body,'{}'::text[],q.created_at,p.display_name,p.avatar_url,coalesce(v.ups,0),coalesce(v.downs,0)
  from public.review_replies q join public.reviews r on r.id=q.review_id left join public.profiles p on p.id=q.user_id left join thread_votes v on v.target_key='reply:'||q.id where r.food_id=p_food_id and r.status='published'
), featured as (
  select * from candidates where (ups>10 or downs>10) and (btrim(body)<>'' or cardinality(images)>0)
    and key is distinct from (select 'review:'||id from first_review)
  order by greatest(ups,downs) desc,created_at,key limit 9
)
select to_jsonb(f)||jsonb_build_object(
  'restaurants',to_jsonb(place),
  'upvotes',(select count(*) from public.food_reactions v where v.food_id=f.id and v.reaction='up'),
  'downvotes',(select count(*) from public.food_reactions v where v.food_id=f.id and v.reaction='down'),
  'comment_count',(select count(*) from public.reviews r where r.food_id=f.id and r.status='published')+(select count(*) from public.food_comments c where c.food_id=f.id)+(select count(*) from public.review_replies q join public.reviews r on r.id=q.review_id where r.food_id=f.id and r.status='published'),
  'share_count',(select s.share_count from public.get_food_social_stats(array[f.id]) s),
  'voter_count',(select count(distinct v.user_id) from public.tag_votes v join public.food_tags t on t.id=v.tag_id where t.food_id=f.id),
  'original_review',(select jsonb_build_object('id','review:'||id,'body',body,'displayName',coalesce(display_name,'Хэрэглэгч'),'avatarUrl',avatar_url,'createdAt',created_at,'images',image_urls) from first_review),
  'featured_reviews',coalesce((select jsonb_agg(jsonb_build_object('id',key,'body',body,'displayName',coalesce(display_name,'Хэрэглэгч'),'avatarUrl',avatar_url,'createdAt',created_at,'images',images,'upvotes',ups,'downvotes',downs) order by greatest(ups,downs) desc,created_at,key) from featured),'[]'::jsonb)
) from public.foods f join public.restaurants place on place.id=f.restaurant_id where f.id=p_food_id and f.active;
$$;

create function public.get_food_cards(p_food_ids uuid[]) returns jsonb
language sql stable security invoker set search_path=public as $$
 select coalesce(jsonb_agg(card),'[]'::jsonb) from (
  select public.food_card_summary(id) as card from unnest(p_food_ids) id limit 100
 ) cards where card is not null;
$$;

create function public.get_food_feed(
 p_offset integer default 0,p_limit integer default 24,p_tab text default 'nearby',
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
 and case when p_tab='budget' then price_max>0 and price_max<20000
   when p_lat is not null and p_lng is not null then minutes<=15 else true end
), mode as (select p_allow_fallback and not exists(select 1 from eligible) as fallback), ranked as (
 select a.* from available a,mode m where m.fallback or exists(select 1 from eligible e where e.id=a.id)
 order by case when (select fallback from mode) or p_tab='budget' or (p_lat is not null and p_lng is not null) then ups end desc nulls last,created_at desc,id
 offset greatest(p_offset,0) limit least(greatest(p_limit,1),50)+1
), page as (select * from ranked limit least(greatest(p_limit,1),50))
select jsonb_build_object('items',coalesce((select jsonb_agg(public.food_card_summary(id) order by case when (select fallback from mode) or p_tab='budget' or (p_lat is not null and p_lng is not null) then ups end desc nulls last,created_at desc,id) from page),'[]'::jsonb),
 'hasMore',(select count(*) from ranked)>least(greatest(p_limit,1),50),
 'nextOffset',greatest(p_offset,0)+(select count(*) from page),'showingRecommendations',(select fallback from mode));
$$;

create function public.get_food_tags(p_food_id uuid) returns jsonb
language sql stable security invoker set search_path=public as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'foodId',t.food_id,'name',t.name,'emoji',coalesce(t.emoji,'✨'),
 'votes',(select count(*) from public.tag_votes v where v.tag_id=t.id),
 'voted',exists(select 1 from public.tag_votes v where v.tag_id=t.id and v.user_id=auth.uid())) order by t.created_at,t.id),'[]'::jsonb)
 from public.food_tags t where t.food_id=p_food_id;
$$;

create function public.get_food_reviews(p_food_id uuid) returns jsonb
language sql stable security invoker set search_path=public as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'foodId',r.food_id,'userId',r.user_id,'displayName',coalesce(p.display_name,'Хэрэглэгч'),'avatarUrl',p.avatar_url,'label',r.label,'body',r.body,'imageUrl',r.image_url,'imageUrls',r.image_urls,'createdAt',r.created_at,
 'upvotes',(select count(*) from public.review_reactions v where v.review_id=r.id and v.reaction='up'),
 'downvotes',(select count(*) from public.review_reactions v where v.review_id=r.id and v.reaction='down'),
 'replies',coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'userId',q.user_id,'displayName',coalesce(qp.display_name,'Хэрэглэгч'),'body',q.body,'createdAt',q.created_at) order by q.created_at,q.id) from public.review_replies q left join public.profiles qp on qp.id=q.user_id where q.review_id=r.id),'[]'::jsonb)) order by r.created_at desc,r.id),'[]'::jsonb)
 from public.reviews r left join public.profiles p on p.id=r.user_id where r.food_id=p_food_id and r.status='published';
$$;

create function public.get_discussion_vote_counts(p_food_key text) returns jsonb
language sql stable security invoker set search_path=public as $$
 select coalesce(jsonb_agg(to_jsonb(counts)),'[]'::jsonb) from (
 select target_key,count(*) filter(where reaction='up') as upvotes,count(*) filter(where reaction='down') as downvotes,
 max(reaction) filter(where user_id=auth.uid()) as selected
 from public.comment_votes where food_key=p_food_key group by target_key
 ) counts;
$$;
revoke all on function public.food_card_summary(uuid),public.get_food_cards(uuid[]),public.get_food_feed(integer,integer,text,double precision,double precision,text,integer,integer,text,boolean),public.get_food_tags(uuid),public.get_food_reviews(uuid),public.get_discussion_vote_counts(text) from public;
grant execute on function public.food_card_summary(uuid),public.get_food_cards(uuid[]),public.get_food_feed(integer,integer,text,double precision,double precision,text,integer,integer,text,boolean),public.get_food_tags(uuid),public.get_food_reviews(uuid),public.get_discussion_vote_counts(text) to anon,authenticated;
commit;
