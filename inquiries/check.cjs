// Local integration only. Every network request is denied or captured in memory.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {Miniflare}=require(process.env.JL_MINIFLARE||"miniflare");
const esbuild=require(process.env.JL_ESBUILD||"esbuild");
const read=s=>fs.readFileSync(path.join(__dirname,s),"utf8");
const uploads=[],alerts=[];
const owner=crypto.randomUUID(),other=crypto.randomUUID(),base="https://inquiries.internal";
const image=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ9sAAAAASUVORK5CYII=","base64");
const meta={name:"photo.png",size:image.length};
const make=(options={})=>({id:crypto.randomUUID(),email:"demo@example.com",country:"Brazil",name:"Example",company:"Test",whatsapp:"",message:"304 coil "+crypto.randomUUID(),product:"Coil",entry:"Product",intent:"Request",files:[],consent:"essential",first:{channel:"Google Organic",page:"/products"},...options});
async function main(){
 const script=(await esbuild.build({stdin:{contents:
   'import worker from "./worker.mjs";import {dispatch,event,pump} from "./mail.mjs";import {maintenance} from "./maintenance.mjs";'+
   'export default { async fetch(req,env,ctx){env={...env};const url=new URL(req.url); const now=Number(url.searchParams.get("now"));'+
   'if(req.headers.has("preview")){env.MODE="preview";delete env.INFO_ONLY;delete env.ALERTS;delete env.FILES;env.LAB_CHUNKS="yes"}'+
   'if(req.headers.has("offline"))delete env.INFO_ONLY;'+
   'if(url.pathname==="/tick"){await pump(env,null,now);await maintenance(env,now);return Response.json({ok:true})}'+
   'if(url.pathname==="/event"){await event(env,await req.json());return Response.json({ok:true})}'+
   'return worker.fetch(req,env,ctx)}}',resolveDir:__dirname},write:false,format:"esm",platform:"browser",target:"es2022",bundle:true,
   plugins:[{name:"fake-email",setup(b){
     b.onResolve({filter:/^cloudflare:email$/},()=>({path:"email",namespace:"fake"}));
     b.onLoad({filter:/.*/,namespace:"fake"},()=>({contents:'export class EmailMessage{constructor(from,to,raw){this.from=from;this.to=to;this.raw=raw}}'}));
     b.onLoad({filter:/\.mjs$/},a=>({contents:fs.readFileSync(a.path,"utf8")
       .replaceAll(/e\.(INFO_ONLY|ALERTS)\.send\(message\)/g,'e.$1.fetch("https://capture.invalid/",{method:"POST",body:JSON.stringify(message)}).then(r=>r.json())'),loader:"js"}))
   }}]})).outputFiles[0].text;
 const modes={fail:false};
 const backupKey=require("node:crypto").randomBytes(32);
 const mf=new Miniflare({host:"127.0.0.1",port:0,modules:true,script,compatibilityDate:"2025-02-01",d1Databases:["DB"],r2Buckets:["FILES","BACKUPS"],
   bindings:{MODE:"live",FROM:"test@example.com",SENDING_DOMAIN:"example.com",BACKUP_KEY:backupKey.toString("base64"),ADMIN:"admin@example.com"},
   serviceBindings:{INFO_ONLY:async r=>{uploads.push(await r.json());return modes.fail?new Response("unknown"):Response.json({messageId:"mid-"+uploads.length})},
     ALERTS:async r=>{alerts.push(await r.json());return Response.json({messageId:"alert"})}},
   outboundService:()=>new Response("no network",{status:503})});
 try{
 const db=await mf.getD1Database("DB");
 for(const name of ["schema.sql","lab-storage.sql"])for(const s of read(name).replace(/^--.*$/gm,"").split(";").map(x=>x.trim()).filter(Boolean))await db.prepare(s).run();
 const one=(q,...args)=>db.prepare(q).bind(...args).first();
 const sql=(q,...args)=>db.prepare(q).bind(...args).run();
 const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 async function call(route,body=null,status=200,headers={},method=body?"POST":"GET"){
   const data=body?Buffer.isBuffer(body)?body:JSON.stringify(body):undefined;
   const h={"X-Owner":owner,"X-Environment":headers.preview?"preview":"live",...headers};
   if(data)h["Content-Length"]=String(Buffer.byteLength(data));
   const res=await mf.dispatchFetch(base+route,{method,headers:h,body:data});
   assert.equal(res.status,status,method+" "+route+" returned "+res.status);
   return res.headers.get("content-type")==="application/octet-stream"?Buffer.from(await res.arrayBuffer()):res.json();
 }
 const send=(row,h={})=>call("/visitor",{row},200,h);
 const info=r=>call("/staff/"+r.id);
 async function wait(r,state){
   for(let n=0;n<130;n++){const v=await info(r);if(v.mail===state)return v;await delay(30)}
   throw Error("Expected "+state+" got "+(await info(r)).mail);
 }
 const tick=now=>call("/tick?now="+now);
 const plain=make();
 await Promise.all([send(plain),send(plain)]);
 const a=await wait(plain,"accepted");assert.equal(a.first.channel,"Not tracked");assert.equal(uploads.length,1);
 assert.match(uploads[0].raw,/To: info@jinlingsteel.com/);
 assert(!uploads[0].raw.includes("Bcc:"));
 await call("/visitor/"+plain.id,null,404,{"X-Owner":other});
 await call("/visitor/"+plain.id,{status:"Spam"},403,{},"PATCH");
 await call("/staff/"+plain.id,null,403,{"X-Environment":"preview"});
 const dup=make({...plain,id:crypto.randomUUID()});assert.equal((await send(dup)).status,"Possible duplicate");await wait(dup,"accepted");
 assert.equal(uploads.length,2);
 console.log("PASS text-only, concurrent retries, separate buyer, business duplicate still notified");
 const r=make({files:[meta,{...meta,name:"二号.png"}]});
 const initial=await send(r);const file=(x,n,b=image,s=200,h={})=>call("/visitor/"+x.id+"/files/"+n,b,s,h,"PUT");
 await file(r,0);await file(r,0);
 assert.equal((await info(r)).mail,"pending");
 const later=Date.now()+130000;
 await tick(later);await wait(r,"accepted");
 assert.equal(uploads.length,3);
 const raw=uploads.at(-1).raw;
 assert(raw.includes('filename="photo.png"'));
 assert(image.equals(Buffer.from(raw.split('filename="photo.png"\r\n\r\n')[1].split("\r\n--")[0],"base64")));
 await file(r,1);
 for(let n=0;n<100&&uploads.length<4;n++)await delay(30);
 assert.equal(uploads.length,4);assert(!uploads.at(-1).raw.includes('filename="photo.png"'));assert.equal((await info(r)).reference,initial.reference);
 assert.equal((await one("SELECT count(*) n FROM iq WHERE id=?",r.id)).n,1);
 assert.deepEqual(await call("/staff/"+r.id+"/files/1"),image);
 console.log("PASS private R2, partial send, attachment update, original bytes, original reference");
 const spam=make({message:"https://example.com ".repeat(4),files:[meta]});
 await send(spam);await file(spam,0);
 await call("/staff/"+spam.id+"/files/0",null,403);
 await call("/staff/"+spam.id,{status:"New",version:0},200,{},"PATCH");
 await wait(spam,"accepted");assert(!uploads.at(-1).raw.includes('filename="photo.png"'));
 await call("/staff/"+spam.id+"/files/0",null,404);
 await call("/staff/"+spam.id,{status:"New",version:0},409,{},"PATCH");
 console.log("PASS quarantine, text-only release and stale action guard");
 await sql("DELETE FROM iq_limits");
 const offline=make();await send(offline,{offline:"1"});await wait(offline,"retrying");
 const retry=await one("SELECT * FROM iq_jobs WHERE id=?",offline.id);assert.equal(retry.due-retry.updated,60000);
 await tick(retry.due+1);await wait(offline,"accepted");
 const lost=make();modes.fail=true;await send(lost);await wait(lost,"check");modes.fail=false;
 const count=uploads.length;await tick(Date.now()+26*60000);assert.equal(uploads.length,count);
 await call("/staff/"+lost.id,{action:"resend",version:0},200,{},"PATCH");
 await wait(lost,"accepted");assert.equal(uploads.length,count+1);
 console.log("PASS retry before handoff, uncertain handoff held for manual confirmation, single manual resend");
 const lab=make({files:[meta]});
 const before=uploads.length;
 await send(lab,{preview:"1"});await file(lab,0,image,200,{preview:"1"});await wait(lab,"simulation");
 assert.deepEqual(await call("/staff/"+lab.id+"/files/0",null,200,{preview:"1"}),image);
 assert.equal(uploads.length,before);
 console.log("PASS preview chunks and strict no-send mode");
 const day=86400000;
 const event=(state,provider)=>call("/event",{type:"cf.email.sending.message."+state,source:{domain:"example.com",type:"email.sending"},payload:{messageId:provider,sender:"test@example.com",recipient:"info@jinlingsteel.com"}});
 await event("deferred","mid-1");await wait(plain,"deferred");await event("delivered","mid-1");await wait(plain,"delivered");
 await event("bounced","mid-1");await wait(plain,"delivered");
 await call("/staff/"+plain.id,{action:"trash",version:0},200,{},"PATCH");
 assert.equal((await info(plain)).trashed,true);
 await call("/staff/"+plain.id,{action:"restore",version:1},200,{},"PATCH");
 assert.equal((await info(plain)).trashed,false);
 await sql("DELETE FROM iq_limits");
 const keep=make({message:"https://example.com ".repeat(4)+"review",files:[meta]});
 await send(keep);await file(keep,0);
 const morning=Math.floor(Date.now()/day)*day+day+3600000;
 const startAlerts=alerts.length;
 await tick(morning);await tick(morning);
 assert(alerts.length>startAlerts);
 assert.equal(alerts.filter(x=>x.to==="info@jinlingsteel.com"&&x.raw.includes(new Date(morning).toISOString().slice(0,10))).length,1);
 assert(!JSON.stringify(alerts).includes("demo@example.com"));
 const bucket=await mf.getR2Bucket("BACKUPS"),key="daily/"+new Date(morning).toISOString().slice(0,10)+".sql.gcm";
 const saved=await bucket.get(key);assert(saved,"missing backup");
 const encrypted=Buffer.from(await saved.arrayBuffer());assert(!encrypted.includes("demo@example.com"));
 const verify=require("./verify-backup.cjs");const result=verify(encrypted,key,backupKey);
 assert.equal(result.inquiries,(await one("SELECT count(*) n FROM iq")).n);
 encrypted[20]^=1;assert.throws(()=>verify(encrypted,key,backupKey));
 await tick(morning+8*day);
 assert.equal((await info(r)).files[0].expired,true);assert.equal((await info(keep)).files[0].expired,false);
 await tick(morning+31*day);await call("/staff/"+keep.id,null,404);
 console.log("PASS delivery receipts, recycle/restore, Beijing digest deduplication, AES-GCM backup, isolated restore & tamper check, 7/30 day expiry");
 }finally{await mf.dispose()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
