// Only categorical signals and public paths survive classification. Never store the raw URL.
export type Source = {channel:string; page:string; signal?:string; referrer?:string};
export const emptySource:Source={channel:"Not tracked",page:""};
export const pref="jl-cookie-v1";
const firstKey="jl-source-first-v2", visitKey="jl-source-visit-v2",epochKey="jl-source-consent-v2";
const firstLife=90*86400000, visitLife=30*60000;
type Snapshot={source:Source; time:number; epoch:string};
const services:[string,RegExp][]=[
  ["ChatGPT",/(^|\.)(chatgpt\.com|chat\.openai\.com)$/], ["Gemini",/^gemini\.google\.com$/],
  ["Perplexity",/(^|\.)perplexity\.ai$/], ["Claude",/(^|\.)claude\.ai$/],
  ["Copilot",/^copilot\.microsoft\.com$/], ["DeepSeek",/^chat\.deepseek\.com$/],
  ["Grok",/(^|\.)grok\.com$/]
];
export const isAI=(s:string)=>/^(?:ChatGPT|Gemini|Perplexity|Copilot|Claude|DeepSeek|Google AI|Grok)\b/i.test(s);
const site=/^(?:www\.)?jinlingmetals\.com$/;
function classifyHost(host:string){
  return services.find(([,re])=>re.test(host))?.[0]||
    (/^(?:www\.)?google\.(?:com|[a-z]{2}|com\.[a-z]{2}|co\.[a-z]{2})$/.test(host)?"Google Organic":
    /^(?:www\.)?bing\.com$/.test(host)?"Bing Organic":"Other referral");
}
export function cleanPath(p:string){
  return p.length<=180&&/^\/(?:[a-z0-9][a-z0-9-]*(?:\/[a-z0-9][a-z0-9-]*)*\/?)?$/.test(p)?p:"";
}
export function classify(url:URL,ref:URL|null):Source{
  const q=url.searchParams;
  const tag=q.get("utm_source")?.toLowerCase().trim()||"",medium=q.get("utm_medium")?.toLowerCase().trim()||"";
  const external=ref&&ref.origin!==url.origin&&!(site.test(ref.hostname)&&site.test(url.hostname));
  const referrer=external?classifyHost(ref.hostname):"";
  const page=cleanPath(url.pathname);
  const source=(channel:string,signal:string)=>({channel,page,signal,referrer});
  if(["gclid","gbraid","wbraid","msclkid"].some(k=>q.get(k))||/^(cpc|ppc|cpm|display|paid.*|retargeting)$/.test(medium))return source("Paid","ad");
  if(q.get("googsrc")==="ai-uk")return source("Google AI (UK)","googsrc");
  if(/^(email|newsletter|e-mail)$/.test(medium))return source("Email campaign","utm");
  const tagged=services.find(([name,re])=>name.toLowerCase()===tag||re.test(tag));
  if(tagged)return source(tagged[0]+" (UTM)","utm");
  if(medium==="organic"&&/^(google|bing)(\.com)?$/.test(tag))return source((tag.startsWith("google")?"Google":"Bing")+" Organic (UTM)","utm");
  if(tag||medium||q.has("utm_campaign"))return source("Other campaign","utm");
  return referrer?source(referrer,"referrer"):source("Direct / Unknown","none");
}
export function readConsent(){
  try{const saved=localStorage.getItem(pref);return saved==="all"||saved==="essential"?saved:""}catch{return ""}
}
function get(store:Storage,key:string,life:number):Snapshot|null{
  try{
    const v=JSON.parse(store.getItem(key)||"null"),age=Date.now()-v?.time;
    if(v&&age>=0&&age<life&&v.epoch===(localStorage.getItem(epochKey)||"")&&typeof v.source?.channel==="string"&&typeof v.source.page==="string")return v;
    store.removeItem(key);
  }catch{ /* Damaged or blocked optional storage. */ }
  return null;
}
// document.referrer is unchanged during Next.js client navigation. Consume it only on entry.
let entered=false;
export function recordVisit(){
  if(readConsent()!=="all"||location.pathname==="/inquiry-preview")return;
  try{
    localStorage.removeItem("jl-preview:first");sessionStorage.removeItem("jl-preview:visit");
    const now=Date.now(),epoch=localStorage.getItem(epochKey)||"";
    const prior=get(sessionStorage,visitKey,visitLife);
    const url=new URL(location.href);
    let ref:URL|null=null;
    if(!entered&&document.referrer){try{ref=new URL(document.referrer)}catch{}}
    const v=classify(url,ref);
    const nav=performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming|undefined;
    const sameVisit=prior&&(entered||v.signal==="none"&&!!ref||nav?.type==="reload"||nav?.type==="back_forward");
    const source=sameVisit?prior.source:entered?classify(new URL(location.origin+location.pathname),null):v;
    const value=JSON.stringify({epoch,time:now,source});
    if(!get(localStorage,firstKey,firstLife))localStorage.setItem(firstKey,value);
    sessionStorage.setItem(visitKey,value);
    entered=true;
  }catch{ /* Source loss must not block submission. */ }
}
export const debugKey="jl-preview:ga-events";
export function clearTracking(){
  entered=false;
  try{
    localStorage.removeItem(firstKey);localStorage.removeItem(epochKey);localStorage.removeItem("jl-preview:first");
    for(const k of [visitKey,"jl-preview:visit",debugKey])sessionStorage.removeItem(k);
    for(const cookie of document.cookie.split(";")){
      const key=cookie.trim().split("=")[0];
      if(/^_ga($|_)/.test(key))for(const scope of ["","; Domain=jinlingmetals.com"])document.cookie=key+"=; Max-Age=0; Path=/"+scope;
    }
  }catch{}
}
export function setPreference(all:boolean){
  try{
    if(all&&readConsent()!=="all")localStorage.setItem(epochKey,crypto.randomUUID());
    localStorage.setItem(pref,all?"all":"essential");
    if(all)recordVisit();else clearTracking();
  }catch{ /* No optional storage without a saved opt-in. */ }
}
export function attribution(){
  const consent=readConsent()||"unset";
  if(consent==="all"){
    try{
      const first=get(localStorage,firstKey,firstLife),current=get(sessionStorage,visitKey,visitLife);
      return {consent,first:first?.source||emptySource,current:current?.source||emptySource,diagnostic:first&&current?"":"missing"};
    }catch{}
  }
  return {consent,first:emptySource,current:emptySource,diagnostic:consent==="all"?"storage":""};
}
