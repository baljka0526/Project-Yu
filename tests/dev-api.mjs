// Isolated browser-test API. No production URL or credentials are used.
import http from 'node:http';
import {createTestDatabase} from './db-setup.mjs';
const db=await createTestDatabase();
const actor='00000000-0000-4000-8000-000000000001';
await db.exec(`insert into auth.users(id) values('${actor}');set request.jwt.claim.sub='${actor}';insert into public.restaurants(name,address,city) values('Туршилтын газар','Туршилтын хаяг','Улаанбаатар');insert into public.foods(restaurant_id,name,price_min,price_max) select r.id,'Туршилтын хоол '||n,case when n%2=0 then 10000 else 25000 end,case when n%2=0 then 10000 else 25000 end from public.restaurants r cross join generate_series(1,31)n;insert into public.reviews(food_id,restaurant_id,user_id,body) select id,restaurant_id,'${actor}','Browser шалгалтын анхны шүүмж. Эдгээр нь production өгөгдөл биш.' from public.foods limit 1;set request.jwt.claim.sub='';set role anon;`);
let fail=false;
const args={get_food_feed:['p_offset','p_limit','p_tab','p_lat','p_lng','p_query','p_max_price','p_max_minutes','p_city','p_allow_fallback'],get_food_cards:['p_food_ids'],get_food_tags:['p_food_id'],get_food_reviews:['p_food_id'],get_discussion_vote_counts:['p_food_key'],get_food_social_stats:['p_food_ids'],get_comment_page:['p_food_key','p_offset','p_limit'],get_thread_vote_counts:['p_food_key','p_target_keys'],get_my_review_cards:[]};
http.createServer(async(req,res)=>{
 res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');res.setHeader('Content-Type','application/json');
 if(req.method==='OPTIONS'){res.end();return;}
 if(req.url==='/test/fail' || req.url==='/test/recover'){fail=req.url.endsWith('fail');res.end(JSON.stringify({fail}));return;}
 try {
  const name=req.url?.split('/').at(-1)?.split('?')[0];
  if(!args[name]){res.end('[]');return;}
  if(fail&&name==='get_food_feed'){res.statusCode=503;res.end(JSON.stringify({message:'Synthetic offline error',code:'TEST_OFFLINE'}));return;}
  let body='';for await(const chunk of req)body+=chunk;
  const input=JSON.parse(body||'{}');
  const supplied=args[name].filter(key=>Object.hasOwn(input,key));
  const sql=supplied.map((key,i)=>`${key}=>$${i+1}`).join(',');
  const data=(await db.query(`select public.${name}(${sql}) as result`,supplied.map(key=>input[key]))).rows;
  await new Promise(resolve=>setTimeout(resolve,300));
  res.end(JSON.stringify(name==='get_food_social_stats' ? data.map(row=>row.result) : data[0].result));
 }catch(error){res.statusCode=400;res.end(JSON.stringify({message:error.message,code:error.code}));}
}).listen(5181,'127.0.0.1',()=>console.log('Isolated test API ready: http://127.0.0.1:5181'));
