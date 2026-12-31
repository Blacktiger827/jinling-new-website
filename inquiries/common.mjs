export const minute=60000, day=86400000, maxBytes=10*1024*1024;
export const held=s=>s==="Quarantined" || s==="Spam";
export const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export const sql=(e,q,...v)=>e.DB.prepare(q).bind(...v);
export const first=(e,q,...v)=>sql(e,q,...v).first();
export const all=async(e,q,...v)=>(await sql(e,q,...v).all()).results;
export const run=(e,q,...v)=>sql(e,q,...v).run();
export const log=(e,action,ref=null,actor=null)=>sql(e,"INSERT INTO iq_log(at,action,ref,actor) VALUES(?,?,?,?)",Date.now(),action,ref,actor);
export const ref=r=>(r.test?"JL-T-":"JL-")+new Date(r.created+8*3600000).toISOString().slice(2,10).replaceAll("-","")+"-"+String(r.seq).padStart(5,"0");
export const json=(data,status=200)=>Response.json(data,{status,headers:{"cache-control":"private,no-store","x-robots-tag":"noindex","x-content-type-options":"nosniff"}});
export const fail=status=>json({error:"Inquiry service unavailable"},status);
export const bytes=s=>new TextEncoder().encode(s);
export async function hash(input){
 const value=await crypto.subtle.digest("SHA-256",typeof input==="string"?bytes(input):input);
 return Array.from(new Uint8Array(value),x=>x.toString(16).padStart(2,"0")).join("");
}
export function config(e){
 if(!e.DB || !["preview","live"].includes(e.MODE))throw Error("Missing database");
 // A preview can never acquire real mail permissions by switching a client flag.
 if(e.MODE==="preview"&&(e.INFO_ONLY||e.ALERTS))throw Error("Unexpected mail binding");
 if(e.MODE==="live"&&e.LAB_CHUNKS)throw Error("Preview storage forbidden");
}
const channels=["ChatGPT","Gemini","Perplexity","Claude","Copilot","DeepSeek","Grok","Google Organic","Bing Organic"];
const known=new Set([...channels,...channels.map(c=>c+" (UTM)"),"Google AI (UK)","Paid","Other campaign","Email campaign","Other referral","Direct / Unknown"]);
export function safePath(p){
 if(typeof p!=="string")return "";
 const path=p.split(/[?#]/)[0];
 return path.length<=180&&/^\/(?:[a-z0-9][a-z0-9-]*(?:\/[a-z0-9][a-z0-9-]*)*\/?)?$/.test(path)?path:"";
}
export function safeSource(s,consent){
 if(consent!=="all"||!known.has(s?.channel))return {channel:"Not tracked",page:""};
 return {channel:s.channel,page:safePath(s.page),signal:["ad","utm","googsrc","referrer","none"].includes(s.signal)?s.signal:"",
   referrer:known.has(s.referrer)?s.referrer:""};
}
export function reviewAt(ms,months=24){
 const d=new Date(ms),n=d.getUTCDate();
 d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+months);
 const end=new Date(d);end.setUTCMonth(end.getUTCMonth()+1);end.setUTCDate(0);
 d.setUTCDate(Math.min(n,end.getUTCDate()));return +d;
}
