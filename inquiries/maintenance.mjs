import {EmailMessage} from "./transport.mjs";
import {sql,first,all,run,day,minute,log,reviewAt} from "./common.mjs";
import {expireFiles} from "./objects.mjs";
import {backup} from "./backup.mjs";

const inbox="info@jinlingsteel.com";
const number=(r,k)=>Number(r?.[k]||0);
async function report(e,to,subject,body){
 if(e.MODE!=="live")return;
 if(!e.ALERTS||!e.FROM||![to,e.FROM].every(a=>/^[\w.+-]+@[\w.-]+$/.test(a||"")))throw Error("Alert recipient unavailable");
 const message=new EmailMessage(e.FROM,to,["From: Jinling Operations <"+e.FROM+">","To: "+to,
   "Subject: [Jinling] "+subject,"Date: "+new Date().toUTCString(),"MIME-Version: 1.0",
   "Content-Type: text/plain; charset=utf-8","",body,"Open the authenticated inquiry dashboard for details."].join("\r\n"));
 await e.ALERTS.send(message);
}
async function health(e,name,ok,now){
 const previous=await first(e,"SELECT * FROM iq_health WHERE name=?",name);
 if(ok&&!previous)return;
 if(ok){
   if(previous.notified)await report(e,e.ADMIN,"Recovered: "+name,"The latest check passed.");
   await run(e,"DELETE FROM iq_health WHERE name=?",name);
   await log(e,"recovery."+name).run();return;
 }
 const row=await first(e,"INSERT INTO iq_health(name,since,last_at,failures) VALUES(?,?,?,1) ON CONFLICT(name) DO UPDATE SET last_at=excluded.last_at,failures=failures+1 RETURNING *",name,now,now);
 if(!row.notified&&row.failures>=(name==="mail"?1:2)){
   await report(e,e.ADMIN,"Attention: "+name,"Service check failed. Review the pending queue.");
   if(["mail","site","form"].includes(name))await report(e,inbox,"Attention: "+name,"Use the backup contact route.");
   if(e.OWNER_ALERTS==="approved"&&["site","form"].includes(name))await report(e,e.OWNER,"Attention: "+name,"Website service is unavailable.");
   await run(e,"UPDATE iq_health SET notified=1 WHERE name=?",name);
 }
}
async function once(e,task,now,fn,max=1){
 const claim=await first(e,"INSERT INTO iq_runs VALUES(?,?,'running',1) ON CONFLICT(task) DO UPDATE SET started=excluded.started,state='running',count=count+1 "+
   "WHERE count<? AND (state='failed' OR (state='running' AND started<?)) RETURNING task",task,now,max,now-15*minute);
 if(!claim)return;
 try{
   await fn();
   await run(e,"UPDATE iq_runs SET state='done' WHERE task=?",task);
 }catch{
   await run(e,"UPDATE iq_runs SET state='failed' WHERE task=?",task);
   await log(e,"maintenance.failed",task).run();
   if(task.startsWith("backup"))await health(e,"backup",false,now);
 }
}
export async function summary(e,now){
 const counts=await first(e,"SELECT count(*) total,sum(status='Quarantined') held,sum(status='Quarantined' AND held<=?) aging,"+
   "sum(status='Quarantined' AND held<=?) expiring,sum(status='Possible duplicate') duplicates,"+
   "sum(status='New' AND reviewed IS NULL AND created<=?) unseen,"+
   "sum(status NOT IN ('Quarantined','Spam') AND created<=? AND json_array_length(data,'$.files')>(SELECT count(*) FROM iq_files f WHERE f.id=iq.id)) missing,"+
   "sum(contact<? AND status NOT IN ('Spam','Quarantined')) review "+
   "FROM iq WHERE trashed IS NULL AND created>?",now-2*day,now-27*day,now-day,now-2*minute,reviewAt(now,-24),e.MODE==="preview"?now-day:0);
 const mail=await first(e,"SELECT count(*) n FROM iq_jobs j JOIN iq i ON i.id=j.id WHERE i.trashed IS NULL AND i.status NOT IN ('Spam','Quarantined','Duplicate') AND "+
   "(j.state IN ('check','failed') OR (j.state IN ('pending','retrying','accepted','deferred') AND j.updated<?) OR j.reason='file-error') AND "+
   "NOT EXISTS (SELECT 1 FROM iq_jobs j2 WHERE j2.id=j.id AND j2.rowid>j.rowid AND j2.state IN ('delivered','accepted','simulation'))",now-day);
 const problems=await all(e,"SELECT name FROM iq_health");
 return {...Object.fromEntries(Object.keys(counts).map(k=>[k,number(counts,k)])),mail:mail.n,problems:problems.map(p=>p.name)};
}
async function purge(e,now){
 await run(e,"DELETE FROM iq_wa WHERE expires<=?",now);
 const cutoff=e.MODE==="preview"?now-day:0;
 const overdue=await all(e,"SELECT id FROM iq WHERE (created<? OR (held IS NOT NULL AND held<=?) OR trashed<=?) LIMIT 12",cutoff,now-30*day,now-7*day);
 for(const {id} of overdue){
   await run(e,"UPDATE iq_files SET expires=? WHERE id=? AND removed IS NULL",now,id);
   await run(e,"UPDATE iq_jobs SET state='cancelled',claim=NULL WHERE id=? AND state IN ('pending','retrying','preparing')",id);
 }
 await expireFiles(e,now);
 for(const {id} of overdue){
   await e.DB.batch([
     sql(e,"INSERT OR IGNORE INTO iq_erased(id,at) SELECT id,? FROM iq WHERE id=? AND (created<? OR (held IS NOT NULL AND held<=?) OR trashed<=?) AND NOT EXISTS (SELECT 1 FROM iq_files WHERE id=? AND removed IS NULL)",now,id,cutoff,now-30*day,now-7*day,id),
     sql(e,"DELETE FROM iq WHERE id=? AND EXISTS(SELECT 1 FROM iq_erased WHERE id=?)",id,id)
   ]);
 }
 await e.DB.batch([sql(e,"DELETE FROM iq_log WHERE at<?",now-90*day),sql(e,"DELETE FROM iq_limits WHERE at<?",now-7*day),
   sql(e,"DELETE FROM iq_runs WHERE started<?",now-90*day),sql(e,"DELETE FROM iq_erased WHERE at<?",now-31*day),
   sql(e,"DELETE FROM iq_rollup WHERE month<?",new Date(reviewAt(now,-60)).toISOString().slice(0,7))]);
}
async function rollup(e,now){
 // Only broad classifications: no free-text campaign, product or customer values.
 const month=new Date(now+8*3600000).toISOString().slice(0,7);
 await run(e,"INSERT OR REPLACE INTO iq_rollup(month,source,product,total) SELECT ?, "+
   "CASE replace(json_extract(data,'$.first.channel'),' (UTM)','') WHEN 'Google Organic' THEN 'Google' WHEN 'Google AI (UK)' THEN 'Google AI' WHEN 'ChatGPT' THEN 'ChatGPT' WHEN 'Not tracked' THEN 'Not tracked' ELSE 'Other' END, "+
   "CASE json_extract(data,'$.product') WHEN 'Stainless Steel Coil' THEN 'Coil' WHEN 'Stainless Steel Sheet' THEN 'Sheet' ELSE 'Other' END, count(*) FROM iq "+
   "WHERE status IN ('New','Valid') AND trashed IS NULL AND strftime('%Y-%m',created/1000,'unixepoch','+8 hours')=? GROUP BY 2,3",month,month);
}
export async function maintenance(e,now){
 const local=new Date(now+8*3600000),date=local.toISOString().slice(0,10),hour=local.getUTCHours();
 if(local.getUTCMinutes()%5===0){
   await purge(e,now);
   if(e.MODE==="live"){
     for(const [name,url] of [["site",e.SITE_CHECK],["form",e.FORM_CHECK],["admin",e.ADMIN_CHECK]]){
       if(!url||name==="admin"&&local.getUTCMinutes()%15!==0)continue;
       let ok=false;
       try{ok=(await fetch(url,{method:"GET",redirect:"manual",signal:AbortSignal.timeout(5000)})).ok}catch{}
       await health(e,name,ok,now);
     }
     if(local.getUTCMinutes()%15===0){
       let storage=false;
       try{await e.FILES.list({limit:1});storage=true}catch{}
       await health(e,"files",storage,now);
     }
   }
 }
 if(e.MODE!=="live")return;
 if(hour>=3)await once(e,"backup-"+date,now,async()=>{
   await rollup(e,now);await backup(e,now);await health(e,"backup",true,now);
 },3);
 if(local.getUTCMinutes()%5===0){
   const m=await first(e,"SELECT count(*) n FROM iq_jobs WHERE state IN ('check','failed') AND updated>?",now-15*minute);
   await health(e,"mail",m.n<3,now);
   // Watch repeated technical failures only. A refusal, unknown referrer or
   // unanswered feedback question never counts as a technical fault.
   const recent=await all(e,"SELECT json_extract(data,'$.diagnostic') issue FROM iq WHERE created>? "+
     "AND trashed IS NULL AND status IN ('New','Valid') AND json_extract(data,'$.consent')='all' "+
     "AND json_extract(data,'$.via') IS NULL ORDER BY created DESC LIMIT 3",now-day);
   if(recent.length===3)await health(e,"attribution",!recent.every(r=>r.issue==="storage"||r.issue==="missing"),now);
 }
 if(hour<9)return;
 await once(e,"daily-"+date,now,async()=>{
   const s=await summary(e,now);
   const review=["Held: "+s.held,"Over 48 hours: "+s.aging,"Expiring in three days: "+s.expiring,"Duplicates: "+s.duplicates,
     "Mail to check: "+s.mail,"Missing attachments: "+s.missing,"Unreviewed after 24h: "+s.unseen].join("\r\n");
   if(s.held+s.duplicates+s.mail+s.missing+s.unseen)await report(e,inbox,"Inquiry review "+date,review);
   if(s.mail+s.missing+s.review+s.problems.length)await report(e,e.ADMIN,"Daily checks "+date,
     review+"\r\nRetention review: "+s.review+"\r\nService checks: "+s.problems.join(", "));
 });
}
