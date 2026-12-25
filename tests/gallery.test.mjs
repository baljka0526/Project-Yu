import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTestDatabase} from './db-setup.mjs';

test('gallery includes unvoted photos, excludes five votes, orders by upvotes',async()=>{
  const db=await createTestDatabase();
  try {
    await db.exec(`
      insert into auth.users(id) select gen_random_uuid() from generate_series(1,12);
      insert into public.restaurants(name,address) values('Gallery','Test');
      insert into public.foods(restaurant_id,name,price_min,price_max)
        select id,'Gallery dish',10000,10000 from public.restaurants;
      insert into public.food_comments(food_id,user_id,body,image_url)
        select f.id,(select id from public.profiles limit 1),label,url from public.foods f
        cross join (values ('Photo','https://example.test/photo.jpg'),('Five',null),('Six',null),('Down',null)) items(label,url);
      insert into public.comment_votes(food_key,target_key,user_id,reaction)
        select c.food_id::text,'comment:'||c.id,p.id,case when c.body='Down' then 'down' else 'up' end
        from public.food_comments c cross join lateral (select id from public.profiles
          limit case c.body when 'Five' then 5 when 'Six' then 6 when 'Down' then 11 else 0 end) p;
      set role anon;
    `);
    const {rows}=await db.query("select public.food_card_summary(id)->'featured_reviews' as slides from public.foods");
    const slides=rows[0].slides;
    assert.equal(slides[0].body,'Six');
    assert.deepEqual(slides.map(s=>s.body).sort(),['Down','Photo','Six']);
  } finally {await db.close()}
});
