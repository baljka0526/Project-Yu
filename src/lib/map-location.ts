export type MapLocation = {latitude:number;longitude:number};
export function parseGoogleMapsLocation(value:string):MapLocation|null {
  let url:URL;
  try {url=new URL(value.trim());} catch {return null;}
  if(url.protocol!=='https:' || !['google.com','www.google.com','maps.google.com'].includes(url.hostname))return null;
  const query=url.searchParams.get('query')||url.searchParams.get('q');
  const candidates=[url.href.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/)?.slice(1).join(','),query,url.pathname.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/)?.slice(1).join(',')];
  for(const candidate of candidates){
    const match=candidate?.match(/^\s*(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)\s*$/);
    if(!match)continue;
    const latitude=Number(match[1]),longitude=Number(match[2]);
    if(latitude>=-90&&latitude<=90&&longitude>=-180&&longitude<=180)return {latitude,longitude};
  }
  return null;
}
export function googleMapsSearchUrl(query:string){return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query.trim()||'Улаанбаатар')}`;}
