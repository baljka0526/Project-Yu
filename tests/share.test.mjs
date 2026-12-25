import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import share from '../api/share.js';

test('food share metadata uses the public card, review and fallback image', async t => {
  const id = randomUUID();
  const env = {...process.env};
  t.after(() => { process.env = env; });
  process.env.VITE_SUPABASE_URL = 'https://example.test';
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'test';
  const review = {body:'Амттай <3', images:[]};
  const food = {name:'Pizza', restaurants:{name:'A & B'}, original_review:review};
  t.mock.method(global, 'fetch', async (url, init) => {
    assert.equal(url.pathname, '/rest/v1/rpc/get_food_cards');
    assert.deepEqual(JSON.parse(init.body), {p_food_ids:[id]});
    return Response.json([food]);
  });
  const preview = () => share({query:{id}}, {
    setHeader(){}, status(code){assert.equal(code,200);return this;}, send(html){return html;}
  });
  const html = await preview();
  assert.ok(html.includes('property="og:title" content="A &amp; B — Pizza"'));
  assert.ok(html.includes('property="og:description" content="Амттай &lt;3"'));
  assert.ok(html.includes('property="og:image" content="https://tastechek.com/food-preview.png"'));
  assert.ok(html.includes('https://tastechek.com/food/'+id));
  review.images.push('https://example.test/review.jpg');
  assert.ok((await preview()).includes('property="og:image" content="https://example.test/review.jpg"'));
  food.image_url = 'https://example.test/food.jpg';
  assert.ok((await preview()).includes('property="og:image" content="https://example.test/food.jpg"'));
});
