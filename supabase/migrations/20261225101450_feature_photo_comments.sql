create or replace function public.food_card_summary(p_food_id uuid) returns jsonb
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
  select * from candidates where (
    exists (select 1 from unnest(images) as img(url) where btrim(img.url)<>'')
    or (btrim(body)<>'' and (ups>5 or downs>5))
  )
    and key is distinct from (select 'review:'||id from first_review)
  order by ups desc,created_at,key limit 9
)
select to_jsonb(f)||jsonb_build_object(
  'restaurants',to_jsonb(place),
  'upvotes',(select count(*) from public.food_reactions v where v.food_id=f.id and v.reaction='up'),
  'downvotes',(select count(*) from public.food_reactions v where v.food_id=f.id and v.reaction='down'),
  'comment_count',(select count(*) from public.reviews r where r.food_id=f.id and r.status='published')+(select count(*) from public.food_comments c where c.food_id=f.id)+(select count(*) from public.review_replies q join public.reviews r on r.id=q.review_id where r.food_id=f.id and r.status='published'),
  'share_count',(select s.share_count from public.get_food_social_stats(array[f.id]) s),
  'voter_count',(select count(distinct v.user_id) from public.tag_votes v join public.food_tags t on t.id=v.tag_id where t.food_id=f.id),
  'original_review',(select jsonb_build_object('id','review:'||id,'body',body,'displayName',coalesce(display_name,'Хэрэглэгч'),'avatarUrl',avatar_url,'createdAt',created_at,'images',image_urls) from first_review),
  'featured_reviews',coalesce((select jsonb_agg(jsonb_build_object('id',key,'body',body,'displayName',coalesce(display_name,'Хэрэглэгч'),'avatarUrl',avatar_url,'createdAt',created_at,'images',images,'upvotes',ups,'downvotes',downs) order by ups desc,created_at,key) from featured),'[]'::jsonb)
) from public.foods f join public.restaurants place on place.id=f.restaurant_id where f.id=p_food_id and f.active;
$$;
