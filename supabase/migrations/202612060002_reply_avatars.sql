begin;

create or replace function public.get_comment_page(p_food_key text,p_offset integer default 0,p_limit integer default 20) returns jsonb
language sql stable security invoker set search_path=public as $$
with recursive roots as (
 select c.* from public.food_comments c where coalesce(c.food_id::text,c.sample_key)=p_food_key and c.parent_key is null
 order by c.created_at desc,c.id offset greatest(p_offset,0) limit least(greatest(p_limit,1),50)+1
), chosen as (select * from roots limit least(greatest(p_limit,1),50)), thread as (
 select * from chosen
 union all
 select c.* from public.food_comments c join thread parent on c.parent_key='comment:'||parent.id where coalesce(c.food_id::text,c.sample_key)=p_food_key
), legacy as (
 select c.* from public.food_comments c where coalesce(c.food_id::text,c.sample_key)=p_food_key and (c.parent_key like 'review:%' or c.parent_key like 'reply:%')
 union all
 select c.* from public.food_comments c join legacy parent on c.parent_key='comment:'||parent.id where coalesce(c.food_id::text,c.sample_key)=p_food_key
), items as (select * from thread union select * from legacy)
select jsonb_build_object('items',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'parent',c.parent_key,'body',c.body,'image',c.image_url,'name',coalesce(p.display_name,'Хэрэглэгч'),'avatarUrl',p.avatar_url,'createdAt',c.created_at) order by c.created_at desc,c.id) from items c left join public.profiles p on p.id=c.user_id),'[]'::jsonb),
'hasMore',(select count(*) from roots)>least(greatest(p_limit,1),50),'nextOffset',greatest(p_offset,0)+(select count(*) from chosen));
$$;

create or replace function public.get_food_reviews(p_food_id uuid) returns jsonb
language sql stable security invoker set search_path=public as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'foodId',r.food_id,'userId',r.user_id,'displayName',coalesce(p.display_name,'Хэрэглэгч'),'avatarUrl',p.avatar_url,'label',r.label,'body',r.body,'imageUrl',r.image_url,'imageUrls',r.image_urls,'createdAt',r.created_at,
 'upvotes',(select count(*) from public.review_reactions v where v.review_id=r.id and v.reaction='up'),
 'downvotes',(select count(*) from public.review_reactions v where v.review_id=r.id and v.reaction='down'),
 'replies',coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'userId',q.user_id,'displayName',coalesce(qp.display_name,'Хэрэглэгч'),'avatarUrl',qp.avatar_url,'body',q.body,'createdAt',q.created_at) order by q.created_at,q.id) from public.review_replies q left join public.profiles qp on qp.id=q.user_id where q.review_id=r.id),'[]'::jsonb)) order by r.created_at desc,r.id),'[]'::jsonb)
 from public.reviews r left join public.profiles p on p.id=r.user_id where r.food_id=p_food_id and r.status='published';
$$;

commit;
