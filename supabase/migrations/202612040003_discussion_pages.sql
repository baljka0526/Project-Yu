begin;
create function public.get_comment_page(p_food_key text,p_offset integer default 0,p_limit integer default 20) returns jsonb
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
select jsonb_build_object('items',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'parent',c.parent_key,'body',c.body,'image',c.image_url,'name',coalesce(p.display_name,'Хэрэглэгч'),'createdAt',c.created_at) order by c.created_at desc,c.id) from items c left join public.profiles p on p.id=c.user_id),'[]'::jsonb),
'hasMore',(select count(*) from roots)>least(greatest(p_limit,1),50),'nextOffset',greatest(p_offset,0)+(select count(*) from chosen));
$$;
create function public.get_thread_vote_counts(p_food_key text,p_target_keys text[]) returns jsonb
language sql stable security invoker set search_path=public as $$
 select coalesce(jsonb_agg(to_jsonb(counts)),'[]'::jsonb) from (
 select target_key,count(*) filter(where reaction='up') as upvotes,count(*) filter(where reaction='down') as downvotes,max(reaction) filter(where user_id=auth.uid()) as selected
 from public.comment_votes where food_key=p_food_key and target_key=any(p_target_keys) group by target_key
 ) counts;
$$;
create function public.get_my_review_cards() returns jsonb
language sql stable security invoker set search_path=public as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'foodId',r.food_id,'foodName',f.name,'restaurant',place.name,'body',r.body,'imageUrl',r.image_url,'createdAt',r.created_at,
 'upvotes',(select count(*) from public.review_reactions v where v.review_id=r.id and v.reaction='up'),
 'downvotes',(select count(*) from public.review_reactions v where v.review_id=r.id and v.reaction='down'),
 'commentCount',(select count(*) from public.review_replies q where q.review_id=r.id),
 'shareCount',(select count(*) from public.review_shares s where s.review_id=r.id)) order by r.created_at desc,r.id),'[]'::jsonb)
 from public.reviews r join public.foods f on f.id=r.food_id join public.restaurants place on place.id=r.restaurant_id where r.user_id=auth.uid();
$$;
revoke all on function public.get_comment_page(text,integer,integer),public.get_thread_vote_counts(text,text[]),public.get_my_review_cards() from public;
grant execute on function public.get_comment_page(text,integer,integer),public.get_thread_vote_counts(text,text[]) to anon,authenticated;
grant execute on function public.get_my_review_cards() to authenticated;
commit;
