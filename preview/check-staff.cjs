// Ephemeral D1 and an in-memory inbox. Never make an external request.
const {Miniflare}=require(process.env.JL_MINIFLARE||"miniflare");
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const read=f=>fs.readFileSync(path.join(__dirname,f),"utf8");
const origin="https://feature-inquiry-preview.jinling-new-website.pages.dev";
const base=origin+"/api/inquiry-preview",captured=[];
const d1={INQUIRY_TEST_DB:"staff-only"};
const staff=read("staff.mjs")
  .replace('import { EmailMessage } from "cloudflare:email";','class EmailMessage {constructor(from,to,raw){this.raw=raw}}')
  .replace("ctx.waitUntil(issue(env,email.toLowerCase(),nonce))","await issue(env,email.toLowerCase(),nonce)")
  .replace("env.STAFF_ONLY.send(new EmailMessage(env.TEST_FROM,row.email,raw))",
    'env.STAFF_ONLY.fetch("https://capture.invalid/",{method:"POST",body:raw})');
assert(!staff.includes(".send("));
const mf=new Miniflare({host:"127.0.0.1",port:0,workers:[{
 name:"pages",modules:true,script:read("../site/public/_worker.js"),compatibilityDate:"2025-02-01",
 d1Databases:d1,bindings:{TEST_TURNSTILE_SITEKEY:"local",TEST_TURNSTILE_SECRET:"test",TEST_WHATSAPP:"15555550123",INQUIRY_LAB_KEY:"testing"},
 serviceBindings:{INQUIRY_STAFF_LAB:"private-auth"},
 outboundService:async r=>{
   assert.equal(r.url,"https://challenges.cloudflare.com/turnstile/v0/siteverify");
   return Response.json({success:(await r.text()).includes("response=local"),action:"staff_login",hostname:new URL(origin).hostname});
 }
},{
 name:"private-auth",modules:true,script:staff,compatibilityDate:"2025-02-01",d1Databases:d1,
 bindings:{TEST_FROM:"inquiry-test@lab.workers.dev"},
 serviceBindings:{STAFF_ONLY:async r=>{captured.push(await r.text());return new Response("captured")}},
 outboundService:()=>{throw Error("Network disabled")}
}]});
(async()=>{
 const db=await mf.getD1Database("INQUIRY_TEST_DB","pages");
 for(const sql of read("schema.sql").replace(/^--.*$/gm,"").split(";").map(x=>x.trim()).filter(Boolean))await db.prepare(sql).run();
 const sql=(q,...args)=>db.prepare(q).bind(...args).run();
 let cookie="";
 async function call(route,body,expected=200,method=body?"POST":"GET",target=base){
   const payload=body?JSON.stringify(body):undefined;
   const headers={Origin:origin,"X-Jinling-Preview":"1",Cookie:cookie,"Content-Type":"application/json"};
   if(payload)headers["Content-Length"]=String(Buffer.byteLength(payload));
   const res=await mf.dispatchFetch(target+route,{method,headers,body:payload});
   assert.equal(res.status,expected,method+" "+route+" returned "+res.status);
   if(res.headers.has("set-cookie")){
     const line=res.headers.get("set-cookie");
     assert.match(line,/HttpOnly/);assert.match(line,/Secure/);assert.match(line,/SameSite=Strict/);
     cookie=line.split(";")[0];
   }
   if(res.headers.get("content-type")==="application/octet-stream")return res.text();
   return res.json();
 }
 const sess=()=>call("/staff/session");
 const request=email=>call("/staff/request",{email,token:"local"});
 const verify=(code,status)=>call("/staff/verify",{code},status);
 const rows=()=>call("/staff/records");
 assert.equal((await call("/config")).whatsapp,"15555550123");
 assert.equal((await call("/config",null,200,"GET",base.replace("feature-inquiry-preview","1234abcd"))).whatsapp,"");
 await call("/staff/session",null,403,"GET",base.replace("feature-inquiry-preview","1234abcd"));
 await call("/staff/session",null,403,"GET","https://www.jinlingmetals.com/api/inquiry-preview");
 await call("/unlock",{key:"testing"});
 const tester=cookie;
 await call("/staff/records",null,403);
 const one="a@example.com",two="b@example.com";
 await sql("INSERT INTO preview_admins(slot,email) VALUES(1,?),(2,?)",one,two);
 assert.equal((await sess()).enabled,false);
 await call("/staff/request",{email:one,token:"local"},403);
 assert.equal(captured.length,0);
 await sql("UPDATE preview_admins SET enabled=1");
 await request("other@example.com");assert.equal(captured.length,0);
 await call("/staff/request",{email:one,token:"bad"},403);
 const id=crypto.randomUUID(),owner=crypto.randomUUID(),other=crypto.randomUUID();
 for(const [key,status,created] of [[owner,"New",Date.now()],[other,"Quarantined",Date.now()],[crypto.randomUUID(),"New",1]]){
   await sql("INSERT INTO preview_inquiries(owner,id,created,data) VALUES (?,?,?,?)",key,id,created,JSON.stringify({id,status,staffPreview:true,files:[{size:2,name:"test.pdf",received:true}]}));
 }
 await sql("INSERT INTO preview_inquiries(owner,id,created,data) VALUES (?,?,?,?)",crypto.randomUUID(),id,Date.now(),JSON.stringify({id,status:"New"}));
 await sql("INSERT INTO preview_parts(owner,id,slot,part_no,payload) VALUES(?,?,0,0,?)",owner,id,new TextEncoder().encode("OK").buffer);
 cookie=tester;assert.equal((await call("")).length,0);
 async function signIn(email){
   await request(email);
   for(let i=0;i<50&&!captured.at(-1)?.includes("To: "+email);i++)await new Promise(resolve=>setTimeout(resolve,20));
   const pin=captured.at(-1).match(/code is (\d{6})/)[1],nonce=cookie;
   cookie="";await verify(pin,403);cookie=nonce;
   await verify(pin==="000000"?"999999":"000000",403);await verify(pin,200);
   const valid=cookie;cookie=nonce;await verify(pin,403);cookie=valid;
   assert.equal((await sess()).authenticated,true);return valid;
 }
 const first=await signIn(one);
 const listed=await rows();
 assert.equal(listed.length,2);assert(!JSON.stringify(listed).includes(owner));
 assert.notEqual(listed[0].id,listed[1].id);
 const pathFor=status=>"/staff/records/"+listed.find(r=>r.status===status).id;
 await call(pathFor("New"),{},403,"DELETE");
 await call(pathFor("Quarantined")+"/files/0",null,403);
 assert.equal(await call(pathFor("New")+"/files/0"),"OK");
 await call(pathFor("New"),{status:"Valid"},200,"PATCH");
 await request(one);assert.equal(captured.length,1);
 const second=await signIn(two);
 assert.equal((await rows()).filter(r=>r.status==="Valid").length,1);
 assert.equal(captured.length,2);
 await sql("UPDATE preview_admins SET enabled=0 WHERE slot=1");
 cookie=first;await call("/staff/records",null,403);
 cookie=second;await call("/staff/logout",{});cookie=second;await call("/staff/records",null,403);
 await sql("UPDATE preview_admin_codes SET issued=0");
 await request(two);
 for(let i=0;i<50&&captured.length<3;i++)await new Promise(resolve=>setTimeout(resolve,20));
 const pin=captured.at(-1).match(/code is (\d{6})/)[1];
 for(let i=0;i<5;i++)await verify(pin==="000000"?"999999":"000000",403);
 await verify(pin,403);
 console.log("PASS: disabled accounts, isolated tester, challenge, approved recipients only, single use, lockout, two equal staff, separate owners, shared status, held files, retention, revocation and logout. No external delivery.");
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>mf.dispose());
