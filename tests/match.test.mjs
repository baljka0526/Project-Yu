import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createTestDatabase} from './db-setup.mjs';
import {questions,compatibility,matchLabel,validAnswers} from '../src/data/quiz.js';
import match from '../api/match.ts';

const answers=questions.map(()=>[0]);
test('13 answers, weighted and symmetric',()=>{
  assert.equal(questions.length,13);
  assert.equal(compatibility(answers,answers),100);
  const friend=structuredClone(answers);
  friend[12]=[5];
  friend[9]=[1];
  friend[10]=[0,1,2];
  assert.equal(compatibility(answers,friend),55);
  assert.equal(compatibility(friend,answers),55);
  for(const row of [[],[1,1],[9],["1"],[0,1,2,3]]) {
    friend[9]=row;
    assert.equal(validAnswers(friend),false);
  }
});
test('multi-use invite, restricted access, retries, expiry and retained profile',async()=>{
  const db=await createTestDatabase();
  try{
    const id=randomUUID();
    await db.exec(`insert into auth.users(id,email,email_confirmed_at) values('${id}','delivered@resend.dev',now());
      insert into quiz_private.config values(sha256(convert_to('test','UTF8')));
      set role anon;`);
    const call=async(action,user=id,token=null,attempt=null,key='test')=>(await db.query('select public.quiz_match($1,$2,$3,$4,$5,$6) as result',[key,action,user,action==='invite'?null:JSON.stringify(answers),token,attempt])).rows[0].result;
    await assert.rejects(db.query('select * from quiz_private.profiles'));
    await assert.rejects(call('save',id,null,null,'wrong'));
    assert.equal(await call('save'),true);
    const {token}=await call('invite');
    assert.equal((await call('invite')).token,token);
    assert.equal((await call('compare',id,token,randomUUID())).error,'self');
    const attempt=randomUUID();
    for(const a of [attempt,attempt,randomUUID()]){
      const r=await call('compare',null,token,a);
      assert.equal(r.recipient,'delivered@resend.dev');
      assert.deepEqual(r.owner,answers);
    }
    await db.exec('reset role');
    assert.equal((await db.query('select cardinality(attempts) n from quiz_private.invites')).rows[0].n,2);
    await db.exec("update quiz_private.invites set expires_at=now()-interval '1 second'");
    assert.equal((await call('compare',null,token,attempt)).error,'expired');
    await db.exec('delete from quiz_private.invites where expires_at<=now()');
    assert.notEqual((await call('invite')).token,token);
  }finally{await db.close()}
});
test('server uses only verified owner recipient and returns no answers',async()=>{
  const env={...process.env},original=global.fetch;
  try {
    Object.assign(process.env,{VITE_SUPABASE_URL:'https://example.test',VITE_SUPABASE_PUBLISHABLE_KEY:'test',MATCH_SECRET:'test',RESEND_API_KEY:'test'});
    const token=randomUUID(),attempt=randomUUID();
    let mail;
    global.fetch=async(url,init)=>{
      if(String(url).includes('quiz_match'))return Response.json({owner:answers,guest:answers,recipient:'delivered@resend.dev'});
      mail=JSON.parse(init.body);
      return Response.json({id:'local-mock'});
    };
    let body;
    const res={setHeader(){},status(n){assert.equal(n,200);return {json:v=>body=v}}};
    await match({method:'POST',headers:{'content-type':'application/json'},body:{action:'compare',token,attempt,answers,to:'untrusted@example.test'}},res);
    assert.deepEqual(body,{owner:4,guest:4,percent:100,ownerEmail:'de***@resend.dev',emailed:true});
    assert.equal([mail.to].flat()[0],'delivered@resend.dev');
    assert.equal(mail.template.variables.PERCENT,'100');
    assert.equal(mail.template.variables.LABEL,'💘 Амтны ихрүүд');
    assert.ok(!JSON.stringify(body).includes('delivered@resend.dev'));
    global.fetch=async url=>String(url).includes('quiz_match')
      ? Response.json({owner:answers,guest:answers,recipient:'delivered@resend.dev'})
      : Response.json({message:'Provider unavailable'},{status:503});
    await match({method:'POST',headers:{'content-type':'application/json'},body:{action:'compare',token,attempt,answers}},res);
    assert.equal(body.emailed,false);
    assert.equal(body.percent,100);
  } finally {global.fetch=original;process.env=env}
});

test('match labels cover the full range including both ends of each tier',()=>{
  for (const [min,max,label] of [
    [0,39,'🌍 Ер нь бараг хамт хоол идээд хэрэг байна уу?'],
    [40,54,'🍽️ Өөр өөр хоол захиалаад хуваалцъя'],
    [55,69,'🤝 Ээлжилж сонгоё'],
    [70,84,'😋 Нэг ширээний хүмүүс'],
    [85,94,'🔥 Хоолны сайн хамтрагчид'],
    [95,100,'💘 Амтны ихрүүд']
  ]) for(let n=min;n<=max;n++) assert.equal(matchLabel(n),label);
});
