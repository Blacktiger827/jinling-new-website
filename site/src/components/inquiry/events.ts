import {attribution,cleanPath,debugKey,readConsent,recordVisit,isAI} from "./sources";
import entries from "./entries.json";
import type {Inquiry,Config} from "./preview";
type EventName="request_button_click"|"floating_inquiry_click"|"inquiry_form_open"|"inquiry_form_start"|
  "generate_lead"|"inquiry_form_error"|"whatsapp_click"|"email_click"|"inquiry_feedback"|"inquiry_upload_error";
type Reason="offline"|"validation"|"challenge"|"unconfirmed"|"upload"|"feedback"|"unavailable";
export type LocalHit={name:EventName;at:number;params:Record<string,string>};
const delivered=new Set<string>();
export const live=()=>location.hostname==="www.jinlingmetals.com";
export function previewEvents():LocalHit[]{
  try{
    return !live()&&readConsent()==="all"?JSON.parse(sessionStorage.getItem(debugKey)||"[]"):[];
  }catch{return []}
}
export function pageType(path:string){
  if(!path)return "未记录";
  if(path==="/")return "首页";
  if(path.startsWith("/knowledge-base/"))return "Blog";
  if(path.startsWith("/insights/"))return "市场报告";
  if(/^\/(products|grades|surfaces|datasheets)\//.test(path))return "产品相关";
  if(path.startsWith("/solutions/"))return "解决方案";
  if(path==="/contact")return "Contact Us";
  return "其他页面";
}
function category(c:string){
  if(isAI(c))return c.startsWith("Google AI")?"google_ai_uk":c.endsWith("(UTM)")?"ai_tag":"ai_referral";
  if(c.startsWith("Google Organic"))return "google_organic";
  if(c.startsWith("Bing Organic"))return "bing_organic";
  return ({"Paid":"paid","Email campaign":"email","Other campaign":"campaign","Other referral":"referral","Direct / Unknown":"direct_unknown"} as Record<string,string>)[c]||"unknown";
}
export function hit(name:EventName,entry:string,reason?:Reason){
  try{
    if(readConsent()!=="all"||location.pathname==="/inquiry-preview")return;
    const {first,current}=attribution();
    const path=cleanPath(location.pathname),slug=path.split("/").pop()||"";
    const entryType=entry==="Contact Us"?"contact":entry==="Floating email"?"floating_email":
      entry==="WhatsApp"?"whatsapp":entry==="Email"?"email":"request";
    // No customer fields, free text, query strings, file names, contact IDs or consent tokens.
    const params:Record<string,string>={entry_type:entryType,content_group:pageType(path),
      first_source_group:category(first.channel),visit_source_group:category(current.channel)};
    if(Object.hasOwn(entries,slug))params.product_slug=slug;
    if(reason)params.error_type=reason;
    if(name==="generate_lead")params.lead_source=params.visit_source_group;
    if(!live()){
      const list=previewEvents();
      sessionStorage.setItem(debugKey,JSON.stringify([...list,{name,at:Date.now(),params}].slice(-50)));
      return;
    }
    window.gtag?.("event",name,{...params,page_location:location.origin+(path||"/"),page_referrer:safeReferrer()});
  }catch{ /* Telemetry is optional, including when extensions block gtag. */ }
}
export function safeReferrer(){
  try{
    const u=new URL(document.referrer);
    return /^https?:$/.test(u.protocol)?u.origin+"/":"";
  }catch{return ""}
}
export function receiptHit(row:Inquiry,entry:string){
  if(row.consent!=="all"||row.status!=="New"||delivered.has(row.id))return;
  delivered.add(row.id);
  hit("generate_lead",entry);
}
export function whatsApp(number:string,settings?:Config){
  if(!/^[1-9]\d{7,14}$/.test(number))return;
  let dest="https://wa.me/"+number;
  try{
    if(readConsent()==="all"){
      recordVisit();
      hit("whatsapp_click","WhatsApp");
      if(settings?.phase&&settings.cloud&&!settings.locked){
        const ref="JL-WA-"+crypto.randomUUID().replaceAll("-","").slice(0,12).toUpperCase();
        const page=cleanPath(location.pathname);
        const draft="Hi Jinling Metals! Could you help me with pricing and availability?"+
          (page?"\nhttps://www.jinlingmetals.com"+page:"")+"\nRef. "+ref;
        dest+="?text="+encodeURIComponent(draft);
        void fetch("/api/inquiry-preview/phase/visitor/whatsapp",{method:"POST",keepalive:true,
          headers:{"X-Jinling-Preview":"1","Content-Type":"application/json"},
          body:JSON.stringify({ref,page,...attribution()})}).catch(()=>{});
      }
    }
  }catch{}
  window.open(dest,"_blank","noopener,noreferrer");
}
