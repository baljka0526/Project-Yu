import { supabase } from "./supabase";

export const inviteToken = () => new URLSearchParams(location.hash.slice(1)).get("match");
export type Comparison = {owner:number;guest:number;percent:number};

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
