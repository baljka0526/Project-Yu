import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDatabase } from './db-setup.mjs';

test('new restaurant and new dish at a selected restaurant share one location and public menu', async () => {
  const db = await createTestDatabase();
  try {
    const user = '00000000-0000-4000-8000-000000000001';
    await db.exec(`insert into auth.users(id) values ('${user}');
      set request.jwt.claim.sub='${user}';
      set role authenticated;`);
    const publish = async (name, restaurantId, lat, lng) => {
      const { rows } = await db.query(
        `select public.publish_food_review_at_location(
          gen_random_uuid(), $1, 'Жишээ газар', 'Хүүхдийн 100', 19000,
          'Халуун, амттай байлаа.', '{}', null, $2, $3, $4
        ) as id`, [name, restaurantId, lat, lng]);
      return rows[0].id;
    };
    const first = await publish('Өвчүүтэй цуйван', null, 47.91, 106.92);
    const { id } = (await db.query('select id from public.restaurants where name=$1', ['Жишээ газар'])).rows[0];
    const second = await publish('Хуушуур', id, null, null);
    assert.notEqual(first, second);
    await db.exec("reset role; set request.jwt.claim.sub=''; set role anon");
    const places = await db.query('select id, address, latitude, longitude from public.restaurants');
    assert.deepEqual(places.rows, [{ id, address: 'Хүүхдийн 100', latitude: 47.91, longitude: 106.92 }]);
    const menu = await db.query(`select public.get_food_cards(array(
      select id from public.foods where restaurant_id=$1 and active order by created_at desc, id
    )) as cards`, [id]);
    assert.deepEqual(menu.rows[0].cards.map(card => card.id).sort(), [first, second].sort());
  } finally {
    await db.close();
  }
});
