import {all,bytes,day,sql} from "./common.mjs";
// Only the inquiry schema. Never include staff credentials, temporary files or sessions.
const tables=["iq","iq_files","iq_jobs","iq_log","iq_health","iq_runs","iq_rollup","iq_erased","iq_limits"];
const literal=x=>x===null?"NULL":typeof x==="number"?String(x):"'"+String(x).replaceAll("'","''").replaceAll("\0","")+"'";
const ident=x=>'"'+x.replaceAll('"','""')+'"';
export async function backup(e,now){
 if(!e.BACKUPS||!e.BACKUP_KEY)throw Error("Backup storage unavailable");
 const key=await crypto.subtle.importKey("raw",Uint8Array.from(atob(e.BACKUP_KEY),c=>c.charCodeAt(0)),"AES-GCM",false,["encrypt","decrypt"]);
 const ddl=await all(e,"SELECT sql FROM sqlite_master WHERE tbl_name IN ("+tables.map(()=>"?").join(",")+") AND type IN ('table','index') AND sql IS NOT NULL ORDER BY type DESC",...tables);
 // D1 batch is a single transaction. Stop and alert rather than produce a partial dump.
 const snapshot=await e.DB.batch(tables.map(t=>sql(e,"SELECT * FROM "+t)));
 const lines=["BEGIN;",...ddl.map(d=>d.sql+";")];
 let size=0;
 for(const [i,result] of snapshot.entries()){
   if(!result.success)throw Error("Snapshot incomplete");
   for(const row of result.results){
     const q="INSERT INTO "+tables[i]+" ("+Object.keys(row).map(ident).join(",")+") VALUES ("+Object.values(row).map(literal).join(",")+");";
     if((size+=q.length)>8000000)throw Error("Snapshot requires external export");
     lines.push(q);
   }
 }
 lines.push("COMMIT;");
 const iv=crypto.getRandomValues(new Uint8Array(12)),name="daily/"+new Date(now+8*3600000).toISOString().slice(0,10)+".sql.gcm";
 const plain=bytes(lines.join("\n"));
 const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:bytes(name)},key,plain);
 const payload=new Uint8Array(12+cipher.byteLength);
 payload.set(iv);payload.set(new Uint8Array(cipher),12);
 await e.BACKUPS.put(name,payload,{httpMetadata:{contentType:"application/octet-stream"}});
 const object=await e.BACKUPS.get(name);
 if(!object)throw Error("Backup missing");
 const check=new Uint8Array(await object.arrayBuffer());
 const restored=await crypto.subtle.decrypt({name:"AES-GCM",iv:check.slice(0,12),additionalData:bytes(name)},key,check.subarray(12));
 if(restored.byteLength!==plain.length)throw Error("Backup verification failed");
 const list=await e.BACKUPS.list({prefix:"daily/"});
 const old=list.objects.filter(o=>o.uploaded.getTime()<=now-30*day).map(o=>o.key);
 if(old.length)await e.BACKUPS.delete(old);
 return name;
}
