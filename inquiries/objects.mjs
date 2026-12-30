import {maxBytes, day, sql, all, first, run, hash, held, fail, json} from "./common.mjs";
export function manifest(files){
 return Array.isArray(files)&&files.length<=3&&files.every(f=>typeof f?.name==="string"&&
   !/[\x00-\x1f\x7f\\/:*?"<>|\u202a-\u202e\u2066-\u2069]/.test(f.name)&&f.name.length<=180&&
   !/\.(?:exe|scr|cmd|bat|js|vbs|ps1|xlsm|com|lnk|hta)\./i.test(f.name)&&
   /^.+\.(?:pdf|xlsx|png|jpe?g)$/i.test(f.name)&&Number.isSafeInteger(f.size)&&f.size>0)&&
   files.reduce((sum,f)=>sum+f.size,0)<=maxBytes;
}
// Inspect ZIP metadata without unpacking uploads or running document code.
function workbook(data){
 const view=new DataView(data.buffer,data.byteOffset,data.byteLength);
 const u16=n=>view.getUint16(n,true),u32=n=>view.getUint32(n,true);
 if(data.length<22||u32(0)!==0x04034b50)return false;
 let end=data.length-22;
 while(end>=Math.max(0,data.length-65557)&&u32(end)!==0x06054b50)end--;
 if(end<0||u32(end)!==0x06054b50||u16(end+20)+end+22!==data.length||u32(end+4)!==0)return false;
 const count=u16(end+10),names=new Set(),decoder=new TextDecoder();
 let pos=u32(end+16),size=0;
 if(count>4096||pos+u32(end+12)!==end)return false;
 for(let k=0;k<count;k++){
   if(pos+46>end||u32(pos)!==0x02014b50||u16(pos+8)&1||![0,8].includes(u16(pos+10)))return false;
   const len=u16(pos+28),local=u32(pos+42);
   const name=decoder.decode(data.subarray(pos+46,pos+46+len)).toLowerCase();
   size+=u32(pos+24);
   if(size>100*1024*1024||names.has(name)||!name||/\\|(^|\/)\.\.(\/|$)|^\/|vbaproject|macrosheets|activex|embeddings|\.bin$|\.exe$/.test(name))return false;
   if(local+30+len>end||u32(local)!==0x04034b50||u16(local+26)!==len||
     decoder.decode(data.subarray(local+30,local+30+len)).toLowerCase()!==name)return false;
   names.add(name);pos+=46+len+u16(pos+30)+u16(pos+32);
 }
 return pos===end&&names.has("xl/workbook.xml")&&names.has("[content_types].xml")&&
   [...names].some(n=>n.startsWith("xl/worksheets/")&&n.endsWith(".xml"));
}
export function inspect(name,b){
 const starts=(...sig)=>sig.every((v,i)=>b[i]===v);
 if(/\.xlsx$/i.test(name))return workbook(b);
 if(/\.pdf$/i.test(name))return starts(37,80,68,70,45)&&new TextDecoder().decode(b.slice(-1024)).includes("%%EOF");
 if(/\.png$/i.test(name))return b.length>40&&starts(137,80,78,71,13,10,26,10)&&
   new TextDecoder().decode(b.slice(12,16))==="IHDR"&&new TextDecoder().decode(b.slice(-8,-4))==="IEND";
 return /\.jpe?g$/i.test(name)&&b.length>20&&starts(255,216,255)&&b.at(-2)===255&&b.at(-1)===217;
}
const chunks=e=>e.MODE==="preview"&&e.LAB_CHUNKS==="yes"&&!e.FILES;
async function put(e,key,b){
 if(!chunks(e)){
   if(!e.FILES||!await e.FILES.put(key,b,{httpMetadata:{contentType:"application/octet-stream"}}))throw Error("Storage offline");
   return;
 }
 const parts=[];
 for(let i=0;i<b.length;i+=262144)parts.push(sql(e,
   "INSERT INTO iq_lab_bytes VALUES (?,?,?,?)",key,i/262144,b.slice(i,i+262144).buffer,Date.now()));
 await e.DB.batch(parts);
}
export async function eraseObject(e,key){
 if(chunks(e))await run(e,"DELETE FROM iq_lab_bytes WHERE object_key=?",key);
 else await e.FILES.delete(key);
}
export async function getFile(e,meta,size){
 if(!meta||meta.held||meta.removed||meta.expires<=Date.now())throw Error("File unavailable");
 let b;
 if(chunks(e)){
   b=new Uint8Array(size);
   for(let i=0;i<size;){
     const parts=await all(e,"SELECT part,payload FROM iq_lab_bytes WHERE object_key=? AND part>=? ORDER BY part LIMIT 3",meta.object_key,i/262144);
     if(!parts.length)throw Error("Incomplete");
     for(const part of parts){
       if(part.part!==i/262144||part.payload.length!==Math.min(size-i,262144))throw Error("Incomplete");
       b.set(part.payload,i);
       i+=part.payload.length;
     }
   }
 }else{
   const obj=await e.FILES.get(meta.object_key);
   if(!obj||obj.size!==size)throw Error("Incomplete");
   b=new Uint8Array(await obj.arrayBuffer());
 }
 if(b.length!==size||await hash(b)!==meta.content_hash)throw Error("Corrupt");
 return b;
}
export async function upload(e,r,slot,request){
 const file=JSON.parse(r.data).files[slot],now=Date.now();
 if(!file||now-r.created>3600000||r.trashed||r.status==="Spam")return fail(403);
 if(Number(request.headers.get("content-length"))!==file.size)return fail(413);
 const b=new Uint8Array(await request.arrayBuffer());
 if(b.length!==file.size||!inspect(file.name,b))return fail(415);
 const digest=await hash(b);
 const old=await first(e,"SELECT content_hash FROM iq_files WHERE id=? AND slot=?",r.id,slot);
 if(old)return old.content_hash===digest?json({ok:true}):fail(409);
 const quarantine=held(r.status)||!!r.held;
 const key=(quarantine?"isolation/":"pending/")+r.id+"/"+crypto.randomUUID();
 await put(e,key,b);
 // Only the winner of a concurrent upload can publish this object. Unknown commit
 // outcomes are reconciled by expiry, never by deleting a potentially attached file.
 const ttl=e.MODE==="preview"?day:(quarantine?30:7)*day;
 const stored=await run(e,"INSERT OR IGNORE INTO iq_files(id,slot,object_key,uploaded,expires,held,content_hash) "+
   "SELECT id,?,?,?,?,?,? FROM iq WHERE id=? AND trashed IS NULL AND version=?",
   slot,key,now,r.created+ttl,Number(quarantine),digest,r.id,r.version);
 if(!stored.meta.changes){
   await eraseObject(e,key);
   const other=await first(e,"SELECT content_hash FROM iq_files WHERE id=? AND slot=?",r.id,slot);
   return other?.content_hash===digest?json({ok:true}):fail(409);
 }
 return json({ok:true});
}
export async function download(e,r,slot){
 if(held(r.status)||r.trashed)return fail(403);
 const f=JSON.parse(r.data).files[slot];
 const meta=await first(e,"SELECT * FROM iq_files WHERE id=? AND slot=?",r.id,slot);
 if(!f||!meta||meta.held||meta.removed||meta.expires<=Date.now())return fail(404);
 const b=await getFile(e,meta,f.size);
 return new Response(b,{headers:{"Content-Type":"application/octet-stream","Cache-Control":"private,no-store",
   "Content-Disposition":"attachment; filename*=UTF-8''"+encodeURIComponent(f.name).replace(/['()*]/g,c=>"%"+c.charCodeAt().toString(16)),
   "X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; sandbox"}});
}
export async function expireFiles(e,now){
 for(const m of await all(e,"SELECT * FROM iq_files WHERE removed IS NULL AND expires<=? LIMIT 12",now)){
   await eraseObject(e,m.object_key);
   await run(e,"UPDATE iq_files SET removed=? WHERE object_key=?",now,m.object_key);
 }
 if(chunks(e))await run(e,"DELETE FROM iq_lab_bytes WHERE created<? AND NOT EXISTS(SELECT 1 FROM iq_files f WHERE f.object_key=iq_lab_bytes.object_key)",now-day);
}
