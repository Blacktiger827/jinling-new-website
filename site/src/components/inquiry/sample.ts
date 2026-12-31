import { attachmentUrl, email, idLabel, type Inquiry } from "./preview";

// Offline copy for review. No SMTP/API delivery, address overrides or external links.
function base64(bytes:Uint8Array) {
  const pieces:string[]=[];
  for(let i=0;i<bytes.length;i+=57*240) {
    const encoded=btoa(String.fromCharCode(...bytes.subarray(i,i+57*240)));
    pieces.push((encoded.match(/.{1,76}/g)||[]).join("\r\n"));
  }
  return pieces.join("\r\n");
}
function encodedHeader(text:string) {
  const parts=text.replace(/[\r\n]/g," ").match(/.{1,10}/gu)||[];
  return parts.map(piece=>"=?UTF-8?B?"+base64(new TextEncoder().encode(piece))+"?=").join("\r\n ");
}
export function mailSubject(r:Inquiry) {
  if(r.phase)return "[TEST] [Website Inquiry] "+(r.product||"General Inquiry")+" | "+r.country+" | "+r.reference;
  return "[TEST] "+(r.product||r.intent)+" | "+r.country+" | "+(r.company||r.name)+" | "+idLabel(r.id);
}
export async function saveSample(r:Inquiry){
  if(["Quarantined","Spam"].includes(r.status))throw Error("Review quarantined files first");
  const boundary="jl-preview-"+crypto.randomUUID();
  const summary=[
    "PREVIEW ONLY — no email was sent.","","Customer Requirements",r.message,"",
    "Customer Information","Name: "+r.name,"Email: "+r.email,"Company: "+(r.company||"—"),
    "Country / Region: "+r.country,"WhatsApp: "+(r.whatsapp||"—"),"Product: "+(r.product||"—"),
    "Inquiry reference: "+(r.reference||idLabel(r.id)),"",
    "Attachments: "+r.files.filter(f=>f.received).length+" of "+r.files.length+" received",
    ...r.files.map(f=>f.name+(f.received?" (attached)":" (missing)")),"",
    "Internal only","Entry: "+r.entry,"First source: "+r.first.channel,"Current source: "+r.current.channel,
    "Customer feedback: "+(r.feedback||"—")
  ].join("\r\n");
  const out=[
    "From: Jinling Preview <preview@example.invalid>","To: "+email,
    "Date: "+new Date(r.date).toUTCString(),"Subject: "+encodedHeader(mailSubject(r)),
    "MIME-Version: 1.0",'Content-Type: multipart/mixed; boundary="'+boundary+'"',"","--"+boundary,
    'Content-Type: text/plain; charset="UTF-8"',"Content-Transfer-Encoding: base64","",
    base64(new TextEncoder().encode(summary))
  ];
  const types:Record<string,string>={xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    pdf:"application/pdf",jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png"};
  for(const [index,file] of r.files.entries()){
    if(!file.received)continue;
    const ext=file.name.split(".").pop()?.toLowerCase()||"";
    const response=await fetch(attachmentUrl(r.phase?"phase/visitor/"+r.id:r.id,index),{headers:{"X-Jinling-Preview":"1"},cache:"no-store"});
    if(!response.ok||!types[ext])throw Error("Missing attachment");
    const bytes=new Uint8Array(await response.arrayBuffer());
    if(bytes.length!==file.size)throw Error("Size mismatch");
    const fn=encodeURIComponent(file.name).replaceAll("'","%27");
    out.push("--"+boundary,"Content-Type: "+types[ext],"Content-Transfer-Encoding: base64",
      "Content-Disposition: attachment; filename*=utf-8''"+fn,"",base64(bytes));
  }
  out.push("--"+boundary+"--","");
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([out.join("\r\n")],{type:"message/rfc822"}));
  a.download=(r.reference||idLabel(r.id))+"-NOT-SENT.eml";
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}
