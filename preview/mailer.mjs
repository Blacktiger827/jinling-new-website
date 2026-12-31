import { EmailMessage } from "cloudflare:email";

const recipient="info@jinlingsteel.com";
const types={xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf:"application/pdf", jpg:"image/jpeg", jpeg:"image/jpeg", png:"image/png"};
const clean=s=>s.replace(/[\x00-\x1f\x7f]/g," ");
const utf8=s=>new TextEncoder().encode(s);
const label=id=>"JL-T-"+id.slice(0,8).toUpperCase();
const sendable=row=>row.status==="New" && row.files.length>0 && row.files.length<=3 &&
  row.files.every(f=>f.received && f.size>0 && /\.(xlsx|pdf|png|jpe?g)$/i.test(f.name)) &&
  row.files.reduce((n,f)=>n+f.size,0)<=10485760;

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

async function build(db,owner,row,from){
  const ref=label(row.id), boundary="jl-"+crypto.randomUUID();
  const subject="[TEST] "+(row.product||row.intent)+" | "+row.country+" | "+(row.company||row.name)+" | "+ref;
  const body=["[TEST] 金凌官网联调测试，仅供内部核对，无需回复或分配给业务员。","",
    "Customer Requirements",row.message,"","Customer Information","Name: "+row.name,"Email: "+row.email,
    "Company: "+(row.company||"—"),"Country / Region: "+row.country,"WhatsApp: "+(row.whatsapp||"—"),
    "Product: "+(row.product||"—"),"Inquiry type: "+row.intent,"Inquiry reference: "+ref,"Submitted (UTC): "+row.date,"",
    "Attachments: "+row.files.length+" of "+row.files.length+" received",...row.files.map(f=>f.name+" ("+f.size+" bytes)"),"",
    "Internal only","Entry: "+row.entry,"First source: "+row.first.channel+" "+row.first.page,
    "Current source: "+row.current.channel+" "+row.current.page,
    "Optional feedback, if submitted later, is recorded in the preview dashboard."].join("\n").replace(/\r?\n/g,"\r\n");
  const lines=["From: Jinling Metals Preview <"+from+">","To: "+recipient,"Date: "+new Date().toUTCString(),
    "Message-ID: <"+crypto.randomUUID()+"@"+from.split("@")[1]+">","Subject: "+header(subject),
    "MIME-Version: 1.0",'Content-Type: multipart/mixed; boundary="'+boundary+'"',"","--"+boundary,
    'Content-Type: text/plain; charset="utf-8"',"Content-Transfer-Encoding: base64","",encode(utf8(body))];
  for(const [slot,f] of row.files.entries()){
    const bytes=new Uint8Array(f.size);
    for(let pos=0,n=0;pos<f.size;n++){
      const part=await db.prepare("SELECT payload FROM preview_parts WHERE owner=? AND id=? AND slot=? AND part_no=?")
        .bind(owner,row.id,slot,n).first("payload");
      if(!part || part.length!==Math.min(f.size-pos,262144))throw Error("Attachment incomplete");
      bytes.set(part,pos);
      pos+=part.length;
    }
    const ext=f.name.split(".").pop().toLowerCase();
    const plain=/^[a-z0-9._ -]{1,72}$/i.test(f.name);
    const disposition=plain?'filename="'+f.name+'"':filename(f.name);
    lines.push("--"+boundary,"Content-Type: "+types[ext],"Content-Transfer-Encoding: base64",
      "Content-Disposition: attachment;\r\n "+disposition,"",encode(bytes));
  }
  lines.push("--"+boundary+"--","");
  return lines.join("\r\n");
}

const reply=(state,status=200)=>Response.json({state},{status,headers:{"cache-control":"no-store"}});
export default {
  async fetch(request,env){
    const url=new URL(request.url),db=env.INQUIRY_TEST_DB;
    if(url.hostname!=="inquiry-mail.internal" || !db || !env.INFO_ONLY ||
       !/^inquiry-test@[a-z0-9-]+\.workers\.dev$/.test(env.TEST_FROM))return reply("unavailable",403);
    if(request.method==="GET" && url.pathname==="/ready"){
      const run=await db.prepare("SELECT state FROM preview_mail_run WHERE slot=1 AND opened<=? AND expires>?")
        .bind(Date.now(),Date.now()).first();
      return reply(run?.state==="ready"?"ready":"off");
    }
    if(request.method!=="POST"||url.pathname!=="/notify")return reply("blocked",403);
    const {owner,id}=await request.json();
    if(![owner,id].every(x=>typeof x==="string" && /^[0-9a-f-]{36}$/.test(x)))return reply("blocked",400);
    const item=await db.prepare("SELECT i.data,i.created FROM preview_inquiries i JOIN preview_outbox o USING(owner,id) JOIN preview_sessions s ON s.session=i.owner WHERE i.owner=? AND i.id=? AND s.expires>? AND o.state='waiting'")
      .bind(owner,id,Date.now()).first();
    if(!item)return reply("off");
    const row=JSON.parse(item.data);
    if(row.id!==id || !sendable(row))return reply("waiting");
    // A single durable claim survives double clicks, retries, deletion and new browser sessions.
    const now=Date.now();
    const claim=await db.prepare("UPDATE preview_mail_run SET state='sending',inquiry=?,claimed=? WHERE slot=1 AND state='ready' AND opened<=? AND expires>? AND EXISTS (SELECT 1 FROM preview_inquiries WHERE owner=? AND id=? AND json_extract(data,'$.status')='New')")
      .bind(id,now,item.created,now,owner,id).run();
    if(!claim.meta.changes){
      await db.prepare("UPDATE preview_outbox SET state='simulation' WHERE owner=? AND id=? AND state='waiting' AND NOT EXISTS (SELECT 1 FROM preview_mail_run WHERE inquiry=?)").bind(owner,id,id).run();
      return reply("off");
    }
    const mark=async(state,mid=null)=>db.batch([
      db.prepare("UPDATE preview_mail_run SET state=?,message_id=? WHERE slot=1 AND inquiry=?").bind(state,mid,id),
      db.prepare("UPDATE preview_outbox SET state=? WHERE owner=? AND id=?").bind(state,owner,id)
    ]);
    await mark("sending");
    let attempted=false;
    try {
      const raw=await build(db,owner,row,env.TEST_FROM);
      const message=new EmailMessage(env.TEST_FROM,recipient,raw);
      const current=await db.prepare("SELECT json_extract(data,'$.status') AS status FROM preview_inquiries WHERE owner=? AND id=?").bind(owner,id).first();
      if(current?.status!=="New")throw Error("No longer eligible");
      attempted=true;
      const result=await env.INFO_ONLY.send(message);
      await mark("accepted",result?.messageId||null);
      return reply("accepted");
    }catch{
      // Never automatically repeat an ambiguous delivery.
      const state=attempted?"check":"failed";
      await mark(state);
      return reply(state);
    }
  }
};
