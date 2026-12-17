import { supabase } from "./supabase";

export const inviteToken = () => new URLSearchParams(location.hash.slice(1)).get("match");
export type Comparison = {owner:number;guest:number;percent:number;ownerEmail:string;emailed:boolean};

export async function matchRequest(action:"invite"|"save"|"compare", answers?:number[][], token?:string) {
  const session=(await supabase?.auth.getSession())?.data.session;
  const headers:Record<string,string>={"Content-Type":"application/json"};
  if (session) headers.Authorization="Bearer "+session.access_token;
  let attempt;
  if (token) {
    const key="tc:match:"+token+":"+(session?.user.id??"guest");
    attempt=sessionStorage.getItem(key)??crypto.randomUUID();
    sessionStorage.setItem(key,attempt);
  }
  const response=await fetch("/api/match",{method:"POST",headers,body:JSON.stringify({action,answers,token,attempt})});
  const data=await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

export async function shareInvitation(token:string) {
  const title="Та хоёрын хоолны нийцэл хэдэн хувь вэ? · TasteChek";
  const text="Таны найз таньтай хоолны нийцлээ шалгахаар урьсан байна:";
  const url=new URL("/quiz#match="+token,location.origin).href;
  if (navigator.share) {
    await navigator.share({title,text,url});
    return;
  }
  await navigator.clipboard.writeText(text+" "+url);
  return "Холбоос болон урилгын текстийг хууллаа.";
}
