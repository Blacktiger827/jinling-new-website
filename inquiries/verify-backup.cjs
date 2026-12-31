// Validates a downloaded encrypted backup in ephemeral SQLite. No network or file writes.
const {DatabaseSync}=require("node:sqlite");
const {createDecipheriv}=require("node:crypto");
const fs=require("node:fs"),path=require("node:path");
function verify(buffer,name,secret){
 if(!/^daily\/\d{4}-\d\d-\d\d\.sql\.gcm$/.test(name))throw Error("Unexpected archive name");
 const d=createDecipheriv("aes-256-gcm",secret,buffer.subarray(0,12));
 d.setAAD(Buffer.from(name));d.setAuthTag(buffer.subarray(-16));
 const dump=Buffer.concat([d.update(buffer.subarray(12,-16)),d.final()]).toString("utf8");
 const db=new DatabaseSync(":memory:");
 try{
   db.exec(dump);
   if(db.prepare("PRAGMA integrity_check").get().integrity_check!=="ok"||db.prepare("PRAGMA foreign_key_check").all().length)throw Error("Integrity check failed");
   return db.prepare("SELECT count(*) inquiries,(SELECT count(*) FROM iq_jobs) notifications FROM iq").get();
 }finally{db.close()}
}
module.exports=verify;
if(require.main===module){
 const filename=process.argv[2];
 console.log(verify(fs.readFileSync(filename),"daily/"+path.basename(filename),Buffer.from(process.env.BACKUP_KEY,"base64")));
}
