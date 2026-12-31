import {EmailMessage} from "./transport.mjs";
import {all, first, sql, run, log, ref, minute, day, held} from "./common.mjs";
import {getFile} from "./objects.mjs";
const recipient="info@jinlingsteel.com";
const types={xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf:"application/pdf", jpg:"image/jpeg", jpeg:"image/jpeg", png:"image/png"};
const clean=s=>s.replace(/[\x00-\x1f\x7f]/g," ");
const utf8=s=>new TextEncoder().encode(s);
function encode(bytes) {
  const result=[];
  for(let i=0;i<bytes.length;i+=57*256){
    const chunk=bytes.subarray(i,i+57*256);
    const b64=chunk.toBase64 ? chunk.toBase64() : btoa(String.fromCharCode(...chunk));
    result.push(b64.match(/.{1,76}/g).join("\r\n"));
  }
  return result.join("\r\n");
}
function header(text){
  return clean(text).match(/.{1,10}/gu).map(t=>"=?UTF-8?B?"+encode(utf8(t))+"?=").join("\r\n ");
}
function filename(name){
  const encoded=encodeURIComponent(clean(name)).replace(/['()*]/g,c=>"%"+c.charCodeAt(0).toString(16));
  const parts=encoded.match(/(?:%[A-F0-9]{2}|.){1,19}/g);
  return parts.map((p,i)=>"filename*"+(parts.length>1?i+"*":"")+"="+(i===0?"UTF-8''":"")+p).join(";\r\n ");
}


async function included(e,id){
 const sent=await all(e,"SELECT mask FROM iq_jobs WHERE id=? AND state IN ('simulation','accepted','deferred','delivered')",id);
 return sent.reduce((mask,row)=>mask|row.mask,0);
}
export async function build(e,r,kind,from,textOnly=false){
 const previous=kind==="update"?await included(e,r.id):0;
 const row=JSON.parse(r.data),files=row.files,reference=ref({...r,test:e.MODE==="preview"});
 const stored=await all(e,"SELECT * FROM iq_files WHERE id=? ORDER BY slot",r.id);
 const parts=[],notes=[];
 let mask=0,unavailable=false;
 for(const [slot,f] of files.entries()){
   const m=stored.find(x=>x.slot===slot);
   let reason="not uploaded";
   if(m){
     reason=m.held?"held for review":m.removed?"expired":"temporarily unavailable";
     if(previous&(1<<slot))reason="sent previously";
     else if(!textOnly&&!m.held&&!m.removed){
       try{const bytes=await getFile(e,m,f.size);parts.push({f,bytes});mask|=1<<slot;reason="attached"}
       catch{unavailable=true}
     }
   }
   notes.push(f.name+" ("+reason+")");
 }
 const title=kind==="update"?"[Attachment Update]":"[Website Inquiry]";
 const subject=(e.MODE==="preview"?"[TEST] ":"")+title+" "+(row.product||"General Inquiry")+" | "+row.country+" | "+reference;
 const body=[...(e.MODE==="preview"?["[TEST] Internal review only.",""]:[]),
   "Customer Requirements",kind==="update"?"Additional files for "+reference:row.message,
   "","Customer Information","Name: "+row.name,"Email: "+row.email,
   ...(row.company?["Company: "+row.company]:[]),"Country / Region: "+row.country,
   ...(row.whatsapp?["WhatsApp: "+row.whatsapp]:[]),"Product: "+(row.product||"General Inquiry"),
   "Inquiry type: "+row.intent,"Inquiry reference: "+reference,"Submitted (UTC): "+row.date,
   "","Attachments: "+parts.length+" of "+files.length+" attached",...notes,
   "","Internal only","Entry: "+row.entry,"First source: "+row.first.channel+" "+row.first.page,
   "Current source: "+row.current.channel+" "+row.current.page,"Customer feedback: "+(row.feedback||"—"),
   "Review: "+r.status].join("\n").replace(/\r?\n/g,"\r\n");
 const boundary="jl-"+crypto.randomUUID();
 const lines=["From: Jinling Metals <"+from+">","To: "+recipient,"Date: "+new Date().toUTCString(),
   "Message-ID: <"+crypto.randomUUID()+"@"+from.split("@")[1]+">","Subject: "+header(subject),
   "MIME-Version: 1.0",'Content-Type: multipart/mixed; boundary="'+boundary+'"',"","--"+boundary,
   'Content-Type: text/plain; charset="utf-8"',"Content-Transfer-Encoding: base64","",encode(utf8(body))];
 for(const {f,bytes} of parts){
    const ext=f.name.split(".").pop().toLowerCase();
    const plain=/^[a-z0-9._ -]{1,72}$/i.test(f.name);
    const disposition=plain?'filename="'+f.name+'"':filename(f.name);
    lines.push("--"+boundary,"Content-Type: "+types[ext],"Content-Transfer-Encoding: base64",
      "Content-Disposition: attachment;\r\n "+disposition,"",encode(bytes));
  }
  lines.push("--"+boundary+"--","");
  return {raw:lines.join("\r\n"),mask,unavailable};
}


export function job(e,id,kind,due,at,onlyText=false,key=id+":"+kind){
 return sql(e,"INSERT OR IGNORE INTO iq_jobs(job,id,kind,state,due,updated,text_only) "+
   "SELECT ?,id,?,'pending',?,?,? FROM iq WHERE id=? AND status NOT IN ('Quarantined','Spam','Duplicate') AND trashed IS NULL",
   key,kind,due,at,Number(onlyText),id);
}
const delays=[1,5,15];
// Only pre-handoff failures can be automatically retried. A crash after claiming
// the handoff must go to review, not back into the send queue.
export async function dispatch(e,key,now=Date.now()){
 const claim=crypto.randomUUID();
 const j=await first(e,"UPDATE iq_jobs SET state='preparing',claim=?,attempts=attempts+1,updated=? "+
   "WHERE job=? AND state IN ('pending','retrying') AND due<=? RETURNING *",claim,now,key,now);
 if(!j)return;
 const finish=async(state,reason=null,delay=0,mid=null)=>e.DB.batch([
   sql(e,"UPDATE iq_jobs SET state=?,reason=?,provider=?,updated=?,due=?,claim=NULL WHERE job=? AND claim=?",
     state,reason,mid,now,now+delay*minute,key,claim),log(e,"mail."+state,j.id)]);
 let started=false,finished=false;
 try{
   const row=await first(e,"SELECT * FROM iq WHERE id=?",j.id);
   if(!row||row.trashed||held(row.status)||row.status==="Duplicate")return await finish("cancelled");
   if(e.MODE==="live"&&(!e.INFO_ONLY||!/^[\w.+-]+@[\w.-]+$/.test(e.FROM||"")))throw Error("Missing transport");
   const result=await build(e,row,j.kind,e.FROM||"inquiry@example.invalid",!!j.text_only);
   if(result.unavailable)await log(e,"files.unavailable",row.id).run();
   if(j.kind==="update"&&!result.mask)throw Error("Files unavailable");
   const message=e.MODE==="live"?new EmailMessage(e.FROM,recipient,result.raw):null;
   const claimSend=await run(e,"UPDATE iq_jobs SET state='sending',mask=?,updated=? WHERE job=? AND claim=? AND state='preparing' "+
     "AND EXISTS(SELECT 1 FROM iq WHERE id=? AND status NOT IN ('Spam','Quarantined','Duplicate') AND trashed IS NULL)",
     result.mask,now,key,claim,j.id);
   if(!claimSend.meta.changes)return await finish("cancelled");
   if(e.MODE==="preview"){
     await finish("simulation",result.unavailable?"file-error":null);
   }else{
     started=true;
     const response=await e.INFO_ONLY.send(message);
     await finish("accepted",result.unavailable?"file-error":null,0,response?.messageId||null);
   }
   finished=true;
   // A file may have been committed while this notification was in flight.
   await reconcile(e,j.id,now);
 }catch{
   if(finished){await log(e,"files.reconcile",j.id).run();return}
   if(started)return await finish("check","unconfirmed");
   if(j.attempts<=delays.length)return await finish("retrying","before-send",delays[j.attempts-1]);
   await finish("failed","before-send");
 }
}
export async function reconcile(e,id,now=Date.now()){
 const row=await first(e,"SELECT status,trashed,json_array_length(data,'$.files') AS total FROM iq WHERE id=?",id);
 if(!row||row.trashed||held(row.status)||!row.total)return;
 const files=await first(e,"SELECT count(*) AS n,coalesce(sum(1<<slot),0) AS mask FROM iq_files WHERE id=? AND held=0 AND removed IS NULL",id);
 if(files.n===row.total)await run(e,"UPDATE iq_jobs SET due=? WHERE job=? AND state='pending' AND due>?",now,id+":initial",now);
 const sent=await first(e,"SELECT * FROM iq_jobs WHERE id=? ORDER BY rowid DESC LIMIT 1",id);
 if(sent?.kind==="update"&&sent.state==="pending"&&files.n===row.total){
   await run(e,"UPDATE iq_jobs SET due=? WHERE job=? AND state='pending' AND due>?",now,sent.job,now);
 }
 if(!sent||sent.text_only||!["simulation","accepted","delivered","deferred"].includes(sent.state)||sent.reason==="file-error")return;
 const previous=await included(e,id);
 if(files.mask&~previous){
   await job(e,id,"update",now+(files.n===row.total?0:2*minute),now,false,id+":update:"+previous).run();
 }
}
export async function pump(e,id=null,now=Date.now()){
 await run(e,"UPDATE iq_jobs SET state='check',claim=NULL,reason='stalled' WHERE state='sending' AND updated<?",now-10*minute);
 await run(e,"UPDATE iq_jobs SET state='retrying',claim=NULL,due=? WHERE state='preparing' AND updated<?",now,now-10*minute);
 const jobs=await all(e,"SELECT job FROM iq_jobs WHERE state IN ('pending','retrying') AND due<=?"+
   (id?" AND id=?":"")+" ORDER BY due LIMIT "+(e.MODE==="preview"?1:4),now,...(id?[id]:[]));
 for(const j of jobs)await dispatch(e,j.job,now);
}
export async function event(e,msg){
 const {type,source,payload:p}=msg||{};
 if(e.MODE!=="live"||!e.SENDING_DOMAIN||source?.domain!==e.SENDING_DOMAIN||source?.type!=="email.sending"||
    p?.recipient?.toLowerCase()!==recipient||p.sender!==e.FROM||!p.messageId)return;
 const state=({"cf.email.sending.message.delivered":"delivered","cf.email.sending.message.deferred":"deferred",
   "cf.email.sending.message.bounced":"failed","cf.email.sending.message.rejected":"failed",
   "cf.email.sending.message.dropped":"failed"})[type];
 if(!state)return;
 const j=await first(e,"UPDATE iq_jobs SET state=?,updated=?,reason=? WHERE provider=? AND state IN ('accepted','deferred') RETURNING *",
   state,Date.now(),state==="failed"?"bounce":null,p.messageId);
 if(!j)return;
 await log(e,"delivery."+state,j.id).run();
 if(state==="delivered")await run(e,"UPDATE iq_files SET expires=min(expires,?) WHERE id=? AND held=0 AND ((1<<slot)&?)!=0",Date.now()+60*minute,j.id,j.mask);
 if(state==="failed"&&j.mask&&!j.text_only)await job(e,j.id,"fallback",Date.now(),Date.now(),true).run();
}
