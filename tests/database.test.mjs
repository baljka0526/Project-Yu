import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTestDatabase} from './db-setup.mjs';

test('SQL migrations: atomic rollback, idempotency, exact counts, top 9 and feed pagination', {timeout:120000},async()=>{
 const db=await createTestDatabase();
 try {
  const actor='00000000-0000-4000-8000-000000000001';
  await db.exec(`insert into auth.users(id) values('${actor}');set request.jwt.claim.sub='${actor}';`);
  await db.exec(`create function public.reject_test_review() returns trigger language plpgsql as $$ begin if new.body='Force rollback after creating the food' then raise exception 'test failure' using errcode='23514';end if;return new;end;$$;create trigger reject_test_review before insert on public.reviews for each row execute function public.reject_test_review();`);
  const request='00000000-0000-4000-8000-000000000010';
  const publish=async(id,body,food='Regression dish',restaurant='Regression restaurant')=>(await db.query('select public.publish_food_review($1,$2,$3,$4,$5,$6,$7) as id',[id,food,restaurant,'Test address',15000,body,[]])).rows[0].id;
  await db.exec('set role authenticated');
  await assert.rejects(publish(request,'Force rollback after creating the food'),/test failure/);
  assert.equal((await db.query('select count(*)::int as n from public.foods')).rows[0].n,0);
  assert.equal((await db.query('select count(*)::int as n from public.restaurants')).rows[0].n,0);
  const foodId=await publish(request,'A valid review with enough text');
  assert.equal(await publish(request,'A valid review with enough text'),foodId);
  assert.equal((await db.query('select count(*)::int as n from public.reviews')).rows[0].n,1);
  await db.exec("reset role; update public.restaurants set address='' where name='Regression restaurant'; set role authenticated");
  const mapped=(await db.query('select public.publish_food_review_at_location($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) as id',[
    '00000000-0000-4000-8000-000000000022','Mapped dish','Regression restaurant','СБД 5-р хороо, Хүүхдийн 100',16000,'A mapped review with coordinates',[],null,null,47.9185,106.9175
  ])).rows[0].id;
  assert.ok(mapped);
  const point=(await db.query("select latitude,longitude,address from public.restaurants where name='Regression restaurant'")).rows[0];
  assert.equal(point.latitude,47.9185);assert.equal(point.longitude,106.9175);
  assert.equal(point.address,'СБД 5-р хороо, Хүүхдийн 100');
  assert.equal((await db.query('select public.food_card_summary($1) as card',[mapped])).rows[0].card.address_description,'СБД 5-р хороо, Хүүхдийн 100');
  await db.query('select public.publish_food_review_at_location($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',[
    '00000000-0000-4000-8000-000000000023','Mapped dish','Regression restaurant','Гол хаалганы урд тал',16000,'A mapped review with a clearer address',[],mapped,null,null,null
  ]);
  assert.equal((await db.query('select public.food_card_summary($1) as card',[mapped])).rows[0].card.address_description,'Гол хаалганы урд тал');
  assert.equal((await db.query("select address from public.restaurants where name='Regression restaurant'")).rows[0].address,'СБД 5-р хороо, Хүүхдийн 100');
  await assert.rejects(db.query('select public.set_restaurant_coordinates_from_review($1,$2,$3,$4,$5)',[
    mapped,'00000000-0000-4000-8000-000000000023',null,null,'Хуурамч хаяг'
  ]),/Байршил нэмэх эрхгүй/);
  assert.equal((await db.query('select public.food_card_summary($1) as card',[mapped])).rows[0].card.address_description,'Гол хаалганы урд тал');

  await assert.rejects(publish(request,'Changed input on the same request'),/Оролдлогын мэдээлэл/);
  await assert.rejects(publish('00000000-0000-4000-8000-000000000011','short'),/талбарууд/);
  await db.exec("reset role;set request.jwt.claim.sub='';set role anon");
  await assert.rejects(publish('00000000-0000-4000-8000-000000000012','A valid anonymous review'),/permission denied/);
  await db.exec(`reset role;set request.jwt.claim.sub='${actor}';`);
  // More than the default REST row limit. These fixtures never touch production.
  await db.exec(`insert into auth.users(id) select gen_random_uuid() from generate_series(1,1100);
    insert into public.food_reactions(food_id,user_id,reaction) select '${foodId}',id,'up' from public.profiles where id<>'${actor}';
    insert into public.food_tags(food_id,name,emoji) values('${foodId}','One','1'),('${foodId}','Two','2');
    insert into public.tag_votes(tag_id,user_id) select id,'${actor}' from public.food_tags;
    insert into public.review_reactions(review_id,user_id,reaction) select r.id,p.id,'down' from public.reviews r cross join public.profiles p where p.id<>'${actor}';
    update public.profiles set avatar_url='https://example.com/avatar.png' where id='${actor}';
    insert into public.review_replies(review_id,user_id,body) select id,'${actor}','Reply with avatar' from public.reviews where food_id='${foodId}' limit 1;
    insert into public.food_comments(food_id,user_id,body) select '${foodId}','${actor}','Comment '||n from generate_series(1,12) n;
    insert into public.comment_votes(food_key,target_key,user_id,reaction)
      select '${foodId}','comment:'||c.id,p.id,case when right(c.body,1) in ('1','3','5','7','9') then 'down' else 'up' end
      from public.food_comments c cross join lateral (select id from public.profiles order by id limit 11+length(c.body)) p;
    insert into public.foods(restaurant_id,name,price_min,price_max) select restaurant_id,'Paged dish '||n,case when n%2=0 then 10000 else 25000 end,case when n%2=0 then 10000 else 25000 end from public.foods cross join generate_series(1,30) n where id='${foodId}';
  `);
  await db.exec('set role anon');
  const tagSuggestions=(await db.query("select * from public.search_tag_suggestions('On')")).rows;
  assert.equal(tagSuggestions.length,1);
  assert.equal(tagSuggestions[0].name,'One');
  assert.equal((await db.query("select count(*)::int as n from public.search_tag_suggestions('%')")).rows[0].n,0);
  const discoverySuggestions=(await db.query("select * from public.search_discovery_suggestions('Reg')")).rows;
  assert.ok(discoverySuggestions.some(item=>item.kind==='food' && item.label==='Regression dish'));
  assert.ok(discoverySuggestions.some(item=>item.kind==='restaurant' && item.label==='Regression restaurant'));
  assert.equal((await db.query("select count(*)::int as n from public.search_discovery_suggestions('%')")).rows[0].n,0);
  const card=(await db.query('select public.food_card_summary($1) as card',[foodId])).rows[0].card;
  assert.equal(card.upvotes,1100);
  assert.equal(card.voter_count,1); // One person voted on two tags.
  assert.equal(card.featured_reviews.length,9);
  assert.equal(new Set(card.featured_reviews.map(r=>r.id)).size,9);
  assert.ok(card.featured_reviews.every(r=>r.id!==card.original_review.id));
  const reviews=(await db.query('select public.get_food_reviews($1) as rows',[foodId])).rows[0].rows;
  assert.equal(reviews[0].downvotes,1100);
  assert.equal(reviews[0].replies[0].avatarUrl,'https://example.com/avatar.png');
  const first=(await db.query('select public.get_food_feed() as page')).rows[0].page;
  const second=(await db.query('select public.get_food_feed(24,24) as page')).rows[0].page;
  assert.equal(first.items.length,24);assert.equal(first.hasMore,true);
  assert.equal(second.items.length,8);assert.equal(second.hasMore,false);
  assert.equal(new Set([...first.items,...second.items].map(f=>f.id)).size,32);
  const all=(await db.query("select public.get_food_feed(p_tab=>'all',p_limit=>50) as page")).rows[0].page;
  const budget=(await db.query("select public.get_food_feed(p_tab=>'budget',p_limit=>50) as page")).rows[0].page;
  const nearby=(await db.query("select public.get_food_feed(p_tab=>'nearby',p_lat=>47.9185,p_lng=>106.9175,p_limit=>50) as page")).rows[0].page;
  assert.equal(all.items.length,32);assert.equal(budget.items.length,32);assert.equal(nearby.items.length,32);
  assert.equal(all.items[0].id,foodId);
  assert.equal(budget.items[0].price_max,10000);
  assert.equal(budget.items.at(-1).price_max,25000);
  assert.equal(nearby.items[0].id,foodId);
  const searched=(await db.query("select public.get_food_feed(p_tab=>'budget',p_query=>'Paged dish',p_limit=>50) as page")).rows[0].page;
  assert.equal(searched.items.length,30);
  const fallback=(await db.query("select public.get_food_feed(p_tab=>'budget',p_query=>'No dish matches this search',p_allow_fallback=>true) as page")).rows[0].page;
  assert.equal(fallback.showingRecommendations,true);
  assert.equal(fallback.items[0].id,foodId);
  await db.exec(`reset role;insert into public.food_comments(food_id,user_id,body) select '${foodId}','${actor}','Additional root '||n from generate_series(1,13)n;
    insert into public.food_comments(food_id,user_id,parent_key,body) select '${foodId}','${actor}','comment:'||id,'Nested reply' from public.food_comments where food_id='${foodId}' limit 1;
    insert into public.comment_votes(food_key,target_key,user_id,reaction) select '${foodId}','reply:count-test',id,'up' from public.profiles where id<>'${actor}';set request.jwt.claim.sub='';set role anon;`);
  const comments1=(await db.query('select public.get_comment_page($1,0,20) as page',[foodId])).rows[0].page;
  const comments2=(await db.query('select public.get_comment_page($1,20,20) as page',[foodId])).rows[0].page;
  assert.equal(comments1.items.filter(c=>!c.parent).length,20);assert.equal(comments1.hasMore,true);
  assert.ok(comments1.items.some(c=>c.avatarUrl==='https://example.com/avatar.png'));
  assert.equal(comments2.items.filter(c=>!c.parent).length,5);assert.equal(comments2.hasMore,false);
  assert.equal([...comments1.items,...comments2.items].filter(c=>c.body==='Nested reply').length,1);
  const threadVotes=(await db.query('select public.get_thread_vote_counts($1,$2) as rows',[foodId,['reply:count-test']])).rows[0].rows;
  assert.equal(threadVotes[0].upvotes,1100);assert.equal(threadVotes[0].selected,null);
  await assert.rejects(db.query('select public.get_my_review_cards()'),/permission denied/);
  await db.exec(`reset role;set request.jwt.claim.sub='${actor}';set role authenticated`);
  const mine=(await db.query('select public.get_my_review_cards() as items')).rows[0].items;
  assert.equal(mine.length,2);assert.ok(mine.some(item=>item.downvotes===1100));
  await db.exec("reset role;set request.jwt.claim.sub='';set role anon");
  const empty=(await db.query("select public.get_food_feed(p_query=>'no matching food exists') as page")).rows[0].page;
  assert.equal(empty.items.length,0);assert.equal(empty.hasMore,false);
  await db.exec("reset role; insert into public.restaurants(name,address,city,latitude,longitude) values('Far place','Far address','Улаанбаатар',48.1,107.1)");
  const far=(await db.query("insert into public.foods(restaurant_id,name,price_min,price_max) select id,'Far dish',5000,5000 from public.restaurants where name='Far place' returning id")).rows[0].id;
  await db.exec(`insert into public.food_reactions(food_id,user_id,reaction) select '${far}',id,'up' from public.profiles; set role anon`);
  const rated=(await db.query("select public.get_food_feed(p_tab=>'all',p_limit=>50) as page")).rows[0].page;
  const local=(await db.query("select public.get_food_feed(p_tab=>'nearby',p_lat=>47.9185,p_lng=>106.9175,p_limit=>50) as page")).rows[0].page;
  assert.equal(rated.items[0].id,far);
  assert.equal(local.items[0].id,foodId);
  assert.ok(local.items.some(food=>food.id===far));
 } finally {await db.close();}
});
