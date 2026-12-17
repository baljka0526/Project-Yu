import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { Resend } from "resend";
import { compatibility, profiles, quizResult, validAnswers } from "../src/data/quiz.js";

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
type Request = {method:string; headers:Record<string,string|undefined>; body:unknown};
type Response = {setHeader:(key:string,value:string)=>void;status:(code:number)=>{json:(body:unknown)=>void}};

export default async function match(req: Request,res: Response) {
  res.setHeader("Cache-Control","private, no-store");
  const fail=(status:number,error:string)=>res.status(status).json({error});
  if (req.method!=="POST") return fail(405,"method");
  if (req.headers["content-type"]?.split(";")[0]!=="application/json") return fail(415,"format");
  const { action, answers, token, attempt } = (req.body ?? {}) as Record<string,unknown>;
  if (action!=="compare" && action!=="invite" && action!=="save") return fail(400,"action");
  if (answers!=null && !validAnswers(answers)) return fail(400,"answers");
  if (action==="compare" && (typeof token!=="string" || !uuid.test(token) ||
      typeof attempt!=="string" || !uuid.test(attempt))) return fail(400,"invalid");
  const {VITE_SUPABASE_URL:url,VITE_SUPABASE_PUBLISHABLE_KEY:key,MATCH_SECRET,RESEND_API_KEY}=process.env;
  if (!url || !key || !MATCH_SECRET || !RESEND_API_KEY) return fail(503,"config");
  try {
    const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
    const bearer=req.headers.authorization;
    let userId=null;
    if (bearer) {
      const {data:{user},error}=await db.auth.getUser(bearer.replace(/^Bearer /,""));
      if (error || !user?.email_confirmed_at) return fail(401,"login");
      userId=user.id;
    }
    if (!userId && (action!=="compare" || !answers)) return fail(401,"login");
    // Signed-in friends have one delivery per invitation, even across devices.
    const event=action==="compare" ? createHash("sha256")
      .update(JSON.stringify([token,userId??attempt])).digest("hex") : "";
    const eventId=event.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*$/,"$1-$2-$3-$4-$5");
    const {data,error}=await db.rpc("quiz_match",{
      p_key:MATCH_SECRET,p_action:action,p_user:userId,p_answers:answers??null,
      p_token:action==="compare"?token:null,p_attempt:action==="compare"?eventId:null
    });
    if (error) return fail(503,"database");
    if (!data) return fail(409,"missing");
    if (action!=="compare") return res.status(200).json(data);
    if (data.error) return fail(data.error==="limit"?429:410,data.error);
    const owner=quizResult(data.owner), guest=quizResult(data.guest);
    const percent=compatibility(data.owner,data.guest);
    if (!data.recipient) return fail(410,"expired");
    const sent=await new Resend(RESEND_API_KEY).emails.send({
      from:"TasteChek <match@mail.tastechek.com>",to:data.recipient,
      template:{id:"63cce00c-e5ca-4571-9420-2f9ad1098d40",variables:{
        PERCENT:String(percent),OWNER:profiles[owner].name,FRIEND:profiles[guest].name
      }}
    },{idempotencyKey:"match/"+event});
    if (sent.error || !sent.data) return fail(502,"email");
    console.info("Match email",sent.data.id);
    return res.status(200).json({owner,guest,percent});
  } catch { return fail(503,"unavailable"); }
}
