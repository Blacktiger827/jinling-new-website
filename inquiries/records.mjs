import {all,first,run,sql,day,minute,uuid,json,fail,held,ref,hash,log,safeSource,reviewAt} from "./common.mjs";
import {upload,download,manifest} from "./objects.mjs";
import {job,pump,reconcile} from "./mail.mjs";
const fields=["name","email","country","product","company","whatsapp","message","entry","intent"];
const allowed=["New","Valid","Quarantined","Spam","Duplicate","Possible duplicate"];
function valid(r){
 return r&&uuid.test(r.id)&&fields.every(k=>typeof r[k]==="string"&&r[k].length<=(k==="message"?5000:254))&&
   r.name.trim()&&r.country.trim()&&r.message.trim()&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email)&&manifest(r.files);
}
function render(e,r,staff=false){
 const data=JSON.parse(r.data),meta=JSON.parse(r.files||"[]"),mail=JSON.parse(r.mail||"null");
 const files=data.files.map((f,i)=>{
   const m=meta.find(v=>v.slot===i);
   return {...f,received:!!m,held:!!m?.held,expired:!!(m&&(m.removed||m.expires<=Date.now()))};
 });
 return {...data,id:r.id,reference:ref({...r,test:e.MODE==="preview"}),files,status:r.status,
   mail:mail?.state||(held(r.status)?"held":"simulation"),phase:true,
   ...(staff?{version:r.version,trashed:!!r.trashed,reviewDue:Date.now()>=reviewAt(r.contact),
       linked:r.linked,attempts:mail?.attempts||0,kind:mail?.kind,reason:mail?.reason,checked:!!r.reviewed}:{} )};
}
const select="SELECT i.*,"+
 "(SELECT json_group_array(json_object('slot',slot,'held',held,'expires',expires,'removed',removed)) FROM iq_files WHERE id=i.id) files,"+
 "(SELECT json_object('state',state,'kind',kind,'attempts',attempts,'reason',reason) FROM iq_jobs WHERE id=i.id ORDER BY updated DESC,rowid DESC LIMIT 1) mail FROM iq i ";
async function lookup(e,id,owner){
 const r=await first(e,select+"WHERE i.id=?"+(owner?" AND owner=? AND trashed IS NULL":""),id,...(owner?[owner]:[]));
 if(e.MODE==="preview"&&r&&r.created<Date.now()-day)return null;
 return r;
}
async function submit(e,request,owner,ctx){
 const {row:r,website}=await request.json();
 if(!valid(r)||website)return fail(400);
 const prior=await lookup(e,r.id,owner);
 if(prior)return json(render(e,prior));
 const now=Date.now();
 const data=Object.fromEntries(fields.map(k=>[k,r[k].trim()]));
 data.date=new Date(now).toISOString();
 data.consent=["all","essential"].includes(r.consent)?r.consent:"unset";
 data.first=safeSource(r.first,data.consent);data.current=safeSource(r.current,data.consent);
 data.feedback="";data.files=r.files.map(({name,size})=>({name,size}));
 const fp=await hash(JSON.stringify([r.email.trim().toLowerCase(),r.product.trim().toLowerCase(),
   r.message.trim().replace(/\s+/g," "),data.files]));
 const key=await hash("rate/"+Math.floor(now/(10*minute))+"/"+owner);
 const rate=await first(e,"INSERT INTO iq_limits VALUES(?,?,1) ON CONFLICT(key) DO UPDATE SET n=n+1 RETURNING n",key,now);
 if(rate.n>20)return fail(429);
 const isolate=(r.message.match(/https?:\/\//gi)||[]).length>=4||/(.)\1{70}/u.test(r.message)||rate.n>5;
 // Database serialization makes the duplicate check and job reservation atomic.
 const original="(SELECT id FROM iq WHERE fingerprint=? AND created>? AND trashed IS NULL AND status NOT IN ('Spam','Quarantined') ORDER BY seq LIMIT 1)";
 const insert=sql(e,"INSERT INTO iq(id,owner,created,contact,fingerprint,status,data,held,linked) "+
   "SELECT ?,?,?,?,?,CASE WHEN ? THEN 'Quarantined' WHEN prior IS NOT NULL THEN 'Possible duplicate' ELSE 'New' END,?,?,prior FROM (SELECT "+original+" AS prior) WHERE 1 ON CONFLICT(id) DO NOTHING",
   r.id,owner,now,now,fp,Number(isolate),JSON.stringify(data),isolate?now:null,fp,now-day);
 const due=now+(r.files.length?2*minute:0);
 await e.DB.batch([insert,sql(e,"INSERT OR IGNORE INTO iq_jobs(job,id,kind,state,due,updated) "+
   "SELECT id||':initial',id,'initial','pending',?,? FROM iq WHERE id=? AND owner=? AND status IN ('New','Possible duplicate') AND trashed IS NULL",due,now,r.id,owner)]);
 const saved=await lookup(e,r.id,owner);
 if(!saved)return fail(409);
 if(!r.files.length&&!held(saved.status))ctx.waitUntil(pump(e,r.id));
 return json(render(e,saved));
}
async function modify(e,row,request,ctx,staff){
 const {status,action,feedback,version}=await request.json();
 const now=Date.now(),id=row.id;
 if(!staff){
   if(typeof feedback!=="string"||feedback.length>70||row.created<now-60*minute)return fail(403);
   await run(e,"UPDATE iq SET data=json_set(data,'$.feedback',?) WHERE id=? AND trashed IS NULL",feedback,id);
   return json({ok:true});
 }
 if(version!==row.version)return fail(409);
 const ops=[];
 const actor=request.headers.get("X-Actor")||"admin";
 let change,values=[],notify=false;
 if(action==="trash"&&!row.trashed){change="trashed=?";values=[now]}
 else if(action==="restore"&&row.trashed&&row.trashed>now-7*day){change="trashed=NULL"}
 else if(row.trashed)return fail(409);
 else if(action==="review"){change="reviewed=?";values=[now]}
 else if(action==="contact"){change="contact=?";values=[now]}
 else if(action==="resend"&&!held(row.status)&&row.status!=="Duplicate"){
   const last=JSON.parse(row.mail||"null");
   if(!last||!["failed","check","cancelled","simulation"].includes(last.state))return fail(409);
   change="reviewed=?";values=[now];notify=true;
 }else if(allowed.includes(status)&&row.status!==status){
   const h=held(status);
   change="status=?,reviewed=?,held=?";values=[status,now,h?(row.held||now):null];
   if(!h&&held(row.status)&&status!=="Duplicate")notify=true;
 }else return fail(400);
 // Every dependent write is bound to a fresh revision token; only one concurrent
 // review can schedule a resend. Never forward a previously quarantined file.
 const token=crypto.randomUUID();
 ops.push(sql(e,"UPDATE iq SET "+change+",version=version+1,token=? WHERE id=? AND version=?",...values,token,id,version));
 const guard=" AND EXISTS(SELECT 1 FROM iq WHERE id=? AND token=?)";
 if(action==="trash"||held(status)||status==="Duplicate"){
   ops.push(sql(e,"UPDATE iq_jobs SET state='cancelled',claim=NULL,updated=? WHERE id=? AND state IN ('preparing','pending','retrying')"+guard,now,id,id,token));
   if(held(status))ops.push(sql(e,"UPDATE iq_files SET held=1,expires=? WHERE id=? AND removed IS NULL"+guard,
     e.MODE==="preview"?row.created+day:(row.held||now)+30*day,id,id,token));
 }
 if(notify){
   ops.push(sql(e,"INSERT OR IGNORE INTO iq_jobs(job,id,kind,state,due,updated,text_only) SELECT ?,id,?,'pending',?,?,? FROM iq WHERE id=? AND token=?",
     id+":manual:"+version,action==="resend"?"resend":"release",now,now,Number(held(row.status)),id,token));
 }
 ops.push(sql(e,"INSERT INTO iq_log(at,action,ref,actor) SELECT ?,?,id,? FROM iq WHERE id=? AND token=?",now,action||"status."+status,actor,id,token));
 const [result]=await e.DB.batch(ops);
 if(!result.meta.changes)return fail(409);
 if(notify)ctx.waitUntil(pump(e,id));
 return json({ok:true});
}
export async function records(e,req,ctx){
 const url=new URL(req.url),method=req.method;
 const [,scope,id,action,slot,extra]=url.pathname.split("/");
 const staff=scope==="staff";
 if(!staff&&scope!=="visitor"||extra!==undefined)return fail(403);
 const raw=req.headers.get("X-Owner");
 if(!staff&&!uuid.test(raw||""))return fail(403);
 const owner=staff?null:await hash(raw);
 const now=Date.now();
 if(!id&&method==="POST"&&!staff)return submit(e,req,owner,ctx);
 if(!id&&method==="GET"){
   const cursor=Number(url.searchParams.get("before")||Number.MAX_SAFE_INTEGER);
   if(!Number.isSafeInteger(cursor)||cursor<1)return fail(400);
   const max=staff?75:25;
   const rows=await all(e,select+"WHERE seq<? AND created>?"+(staff?"":" AND owner=? AND trashed IS NULL")+" ORDER BY seq DESC LIMIT ?",
     cursor,e.MODE==="preview"?now-day:0,...(staff?[]:[owner]),max+1);
   const more=rows.length>max;
   if(more)rows.pop();
   return json({rows:rows.map(r=>render(e,r,staff)),next:more?rows.at(-1).seq:null});
 }
 if(!uuid.test(id||""))return fail(400);
 const r=await lookup(e,id,owner);
 if(!r)return fail(404);
 if(action==="files"&&/^[012]$/.test(slot)){
   if(method==="PUT"&&!staff){
     const result=await upload(e,r,+slot,req);
     if(result.ok)ctx.waitUntil(reconcile(e,id).then(()=>pump(e,id)));
     return result;
   }
   if(method==="GET"&&(staff||e.MODE==="preview")){
     const file=await download(e,r,+slot);
     if(file.ok)await log(e,"file.download",id,staff?req.headers.get("X-Actor"):"tester").run();
     return file;
   }
 }
 if(action)return fail(404);
 if(method==="GET")return json(render(e,r,staff));
 if(method==="PATCH")return modify(e,r,req,ctx,staff);
 return fail(405);
}
