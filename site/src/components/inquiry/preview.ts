export type Mode = "browser" | "database";
export type Source = { channel: string; page: string };
export type MailState = "waiting"|"simulation"|"sending"|"accepted"|"failed"|"check"|"pending"|"retrying"|"deferred"|"delivered"|"held"|"cancelled"|"preparing";
export type Inquiry = {
  mail?: MailState; phase?:boolean; reference?:string; version?:number; trashed?:boolean; attempts?:number; checked?:boolean; reviewDue?:boolean; reason?:string; kind?:string;
  id: string; date: string; name: string; email: string; company: string; country: string;
  whatsapp: string; product: string; message: string; intent: string; entry: string;
  files: {name: string; size: number; received: boolean; held?:boolean; expired?:boolean}[];
  first: Source; current: Source; consent: string; feedback: string; status: string;
};
export const choices = ["Google Search", "Google AI Overview / AI Mode", "ChatGPT", "Gemini, Perplexity or other AI", "Business referral", "Other", "Not sure"];
export const emptySource = {channel: "Not tracked", page: ""};
export const statuses = ["New","Valid","Possible duplicate","Duplicate","Quarantined","Spam"];
export const idLabel = (id: string) => "JL-T-" + id.slice(0,8).toUpperCase();
export const isAI = (s: string) => /ChatGPT|Gemini|Perplexity|Copilot|Claude|DeepSeek|Google AI|Grok/i.test(s);
const prefix = "jl-preview:";
export const pref = "jl-cookie-v1";
export const maxBytes = 10 * 1024 * 1024;
export const email = "info@jinlingsteel.com";
export function readConsent() {
  try { return localStorage.getItem(pref) || ""; } catch { return ""; }
}
export function recordVisit() {
  if (readConsent() !== "all") return;
  try {
    const ref = document.referrer ? new URL(document.referrer) : null;
    const hostname = ref?.hostname || "";
    const utm = new URL(location.href).searchParams.get("utm_source")?.toLowerCase() || "";
    const paid = /^(cpc|ppc|paid|paidsearch)$/i.test(new URL(location.href).searchParams.get("utm_medium") || "");
    const sources: [string,RegExp][] = [
      ["ChatGPT",/(^|\.)(chatgpt\.com|chat\.openai\.com)$/],
      ["Gemini",/^gemini\.google\.com$/],["Perplexity",/(^|\.)perplexity\.ai$/],
      ["Claude",/(^|\.)claude\.ai$/],["Copilot",/^copilot\.microsoft\.com$/],
      ["DeepSeek",/^chat\.deepseek\.com$/],["Grok",/(^|\.)grok\.com$/],
      ["Google Organic",/^(www\.)?google\.(com|[a-z]{2,3}|com\.[a-z]{2}|co\.[a-z]{2})$/],
      ["Bing Organic",/^(www\.)?bing\.com$/]
    ];
    const tagged = sources.find(([name,re])=>isAI(name) && (re.test(utm) || name.toLowerCase()===utm));
    const external = ref && ref.origin !== location.origin;
    const current = sessionStorage.getItem(prefix+"visit");
    if (!external && !utm && current) return;
    const channel = paid ? "Paid" : tagged ? tagged[0]+" (UTM)" :
      external ? sources.find(([,re])=>re.test(hostname))?.[0] || "Other referral" : utm ? "Other campaign" : "Direct / Unknown";
    const visit = JSON.stringify({channel,page:location.pathname.slice(0,180)});
    if (!localStorage.getItem(prefix+"first")) localStorage.setItem(prefix+"first",visit);
    sessionStorage.setItem(prefix+"visit",visit);
  } catch { /* Optional analytics must never block an inquiry. */ }
}
export function setPreference(all:boolean) {
  try {
    localStorage.setItem(pref, all?"all":"essential");
    if(all) recordVisit();
    else {
      localStorage.removeItem(prefix+"first");
      sessionStorage.removeItem(prefix+"visit");
      for (const cookie of document.cookie.split(";")) {
        const key = cookie.trim().split("=")[0];
        if (/^_ga($|_)/.test(key)) {
          for(const scope of ["","; Domain=jinlingmetals.com"]) document.cookie=key+"=; Max-Age=0; Path=/"+scope;
        }
      }
    }
  } catch { /* Essential only if storage is disabled. */ }
}
export function attribution() {
  const consent=readConsent() || "unset";
  if (consent === "all") {
    try {
      const first=localStorage.getItem(prefix+"first"), current=sessionStorage.getItem(prefix+"visit");
      if(first && current) return {consent, first:JSON.parse(first) as Source,current:JSON.parse(current) as Source};
    } catch { /* fall through */ }
  }
  return {consent,first:emptySource,current:emptySource};
}
const endpoint="/api/inquiry-preview";
async function call(path:string,method="GET",body?:string|File) {
  const result=await fetch(endpoint+path,{method,body,cache:"no-store",headers:{"X-Jinling-Preview":"1","Content-Type":body instanceof File?"application/octet-stream":"application/json"},signal:AbortSignal.timeout(body instanceof File ? 90000:15000)});
  if(!result.ok) throw Error("Request unavailable");
  return result.json();
}
export async function unlock(key:string) {
  return call("/unlock","POST",JSON.stringify({key:key.trim()}));
}
export type AdminSession={phase?:boolean;enabled:boolean;authenticated:boolean;sitekey:string;expires?:number};
export const staffSession=():Promise<AdminSession>=>call("/staff/session");
export const staffSignIn=(action:"request"|"verify"|"logout",data:Record<string,string>={})=>
  call("/staff/"+action,"POST",JSON.stringify(data));
export async function combined(staff:boolean,phase:boolean):Promise<Inquiry[]>{
  const archive:Inquiry[]=await call(staff?"/staff/records":"");
  if(!phase)return archive;
  const rows:Inquiry[]=[];
  let before:number|null=null;
  do{
    const chunk:{rows:Inquiry[];next:number|null}=await call("/phase/"+(staff?"staff":"visitor")+(before?"?before="+before:""));
    rows.push(...chunk.rows);
    if(chunk.next&&before&&chunk.next>=before)throw Error("Invalid cursor");
    before=chunk.next;
  }while(before);
  return [...rows,...archive].sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
}
export const staffList=(phase=false)=>combined(true,phase);
export const phaseChange=(r:Inquiry,change:{action?:string;status?:string})=>
  call("/phase/staff/"+r.id,"PATCH",JSON.stringify({...change,version:r.version}));
export const receiptFor=async(c:Config,id:string):Promise<Inquiry|undefined>=>c.phase?
  call("/phase/visitor/"+id):(await list(c.mode)).find(r=>r.id===id);

export const staffChange=(id:string,status:string)=>call("/staff/records/"+id,"PATCH",JSON.stringify({status}));
export function attachmentUrl(id:string,index:number) {
  return endpoint+"/"+id+"/files/"+index;
}
export async function downloadAttachment(id:string,index:number,name:string,staff=false,phase=false) {
  const response=await fetch(attachmentUrl(phase?"phase/"+(staff?"staff/":"visitor/")+id:staff?"staff/records/"+id:id,index),{headers:{"X-Jinling-Preview":"1"},cache:"no-store"});
  if(!response.ok)throw Error("File unavailable");
  const a=document.createElement("a");
  a.href=URL.createObjectURL(await response.blob());
  a.download=name;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),3000);
}
export type Config = {phase?:boolean;mode:Mode; locked:boolean; cloud:boolean; mailReady?:boolean; whatsapp:string; sitekey:string};
export async function config():Promise<Config> {
  const c = await call("/config");
  if(c.mode!=="database" && c.mode!=="browser") throw Error("Invalid preview");
  return c;
}
const dataKey=prefix+"records";
function records():Inquiry[] {return JSON.parse(sessionStorage.getItem(dataKey)||"[]");}
function save(rows:Inquiry[]) {sessionStorage.setItem(dataKey,JSON.stringify(rows));}
export async function list(mode:Mode):Promise<Inquiry[]> {
  return mode==="browser"?records():call("");
}
export async function submit(mode:Mode,row:Inquiry,token:string,mailTest=false,phase=false):Promise<Inquiry> {
  if(phase)return call("/phase/visitor","POST",JSON.stringify({row,token}));
  if(mode==="database") return call("","POST",JSON.stringify({row,token,mailTest}));
  const rows=records(), old=rows.find(x=>x.id===row.id);
  if(old)return old;
  if(rows.some(x=>x.email.toLowerCase()===row.email.toLowerCase() && x.product===row.product &&
    x.message.replace(/\s/g,"")===row.message.replace(/\s/g,"") && !row.files.length && !x.files.length &&
    Date.now()-Date.parse(x.date)<86400000)) row.status="Possible duplicate";
  if((row.message.match(/https?:\/\//gi)||[]).length>3) row.status="Quarantined";
  save([row,...rows]);return row;
}
export async function update(mode:Mode,id:string,change:{feedback?:string;status?:string},phase=false) {
  if(phase)return call("/phase/visitor/"+id,"PATCH",JSON.stringify(change));
  if(mode==="database") return call("/"+id,"PATCH",JSON.stringify(change));
  save(records().map(x=>x.id===id?{...x,...change}:x));
}
export async function remove(mode:Mode,id:string) {
  if (mode==="database") return call("/"+id,"DELETE");
  save(records().filter(x=>x.id!==id));
}
export async function fileOK(file:File) {
  const b=new Uint8Array(await file.slice(0,12).arrayBuffer());
  const ext=file.name.split(".").pop()?.toLowerCase()||"";
  const starts=(...signature:number[])=>signature.every((v,i)=>b[i]===v);
  if(ext==="pdf")return starts(37,80,68,70,45);
  if(ext==="png")return starts(137,80,78,71,13,10,26,10);
  if(ext==="jpg"||ext==="jpeg")return starts(255,216,255);
  if(ext==="xlsx")return starts(80,75,3,4) && (await file.text()).includes("xl/workbook.xml");
  return false;
}
export async function upload(mode:Mode,id:string,slot:number,file:File,phase=false) {
  if(phase)return call("/phase/visitor/"+id+"/files/"+slot,"PUT",file);
  if(mode==="database") return call("/"+id+"/files/"+slot,"PUT",file);
  const rows=records(),row=rows.find(x=>x.id===id);
  if(!row) throw Error("Test not found");
  row.files[slot].received=true;save(rows);
}
