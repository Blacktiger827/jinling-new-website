// Fully local. No network, customer data or live email bindings.
const {Miniflare}=require(process.env.JL_MINIFLARE||"miniflare");
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const read=f=>fs.readFileSync(path.join(__dirname,f),"utf8");
const origin="https://feature-inquiry-preview.jinling-new-website.pages.dev";
const endpoint=origin+"/api/inquiry-preview";
const captured=[];
const d1={INQUIRY_TEST_DB:"preview-only"};
const mailer=read("mailer.mjs")
  .replace('import { EmailMessage } from "cloudflare:email";','class EmailMessage {constructor(from,to,raw){Object.assign(this,{from,to,raw})}}')
  .replace("env.INFO_ONLY.send(message)",'env.INFO_ONLY.fetch("https://capture.invalid/",{method:"POST",body:message.raw}).then(r=>r.json())');
const mf=new Miniflare({host:"127.0.0.1",port:0,workers:[{
 name:"pages",modules:true,script:read("../site/public/_worker.js"),compatibilityDate:"2025-02-01",
 d1Databases:d1,bindings:{TEST_TURNSTILE_SITEKEY:"local",TEST_TURNSTILE_SECRET:"test",INQUIRY_LAB_KEY:"testing"},
 serviceBindings:{INQUIRY_MAIL_LAB:"private-mail"},
 outboundService:async r=>{
  assert.equal(r.url,"https://challenges.cloudflare.com/turnstile/v0/siteverify");
  return Response.json({success:(await r.text()).includes("response=local"),action:"inquiry",hostname:new URL(origin).hostname});
 }
},{
 name:"private-mail",modules:true,script:mailer,compatibilityDate:"2025-02-01",d1Databases:d1,
 bindings:{TEST_FROM:"inquiry-test@lab.workers.dev"},
 serviceBindings:{INFO_ONLY:async r=>{captured.push(await r.text());return Response.json({messageId:"local-id"});}}
}]});
(async()=>{
 const db=await mf.getD1Database("INQUIRY_TEST_DB","pages");
 for(const statement of read("schema.sql").replace(/^--.*$/gm,"").split(";").map(s=>s.trim()).filter(Boolean))await db.prepare(statement).run();
 async function call(route,body,method=body?"POST":"GET",expected=200){
  const payload=Buffer.isBuffer(body)?body:body?JSON.stringify(body):undefined;
  const headers={Origin:origin,"X-Jinling-Preview":"1",Cookie:cookie};
  if(payload)headers["Content-Length"]=String(Buffer.byteLength(payload));
  const res=await mf.dispatchFetch(endpoint+route,{method,headers,body:payload});
  assert.equal(res.status,expected,method+" "+route);
  if(route==="/unlock")cookie=res.headers.get("set-cookie").split(";")[0];
  return res.json();
 }
 let cookie="";
 await call("",null,"GET",403);
 await call("/unlock",{key:"testing"});
 assert.equal((await call("/config")).mailReady,false);
 const q=async()=>call("");
 const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ9sAAAAASUVORK5CYII=","base64");
 const pdf=Buffer.concat([Buffer.from("%PDF-1.4\n"),Buffer.alloc(process.argv.includes("--large")?10485000:590000)]);
 const jpeg=Buffer.from([255,216,255,217]);
 const attachments=[png,pdf,jpeg];
 const files=attachments.map((file,i)=>({size:file.length,name:["file.png","中文规格 304.pdf","test.jpg"][i]}));
 const make=(change={})=>({id:crypto.randomUUID(),name:"Test",email:"test@example.com",country:"Brazil",company:"Test Trading",whatsapp:"",intent:"Samples",product:"SS Coil",entry:"Contact Us",message:"Demo 304 镜面板",consent:"essential",files,...change});
 const post=row=>call("",{row,token:"local",mailTest:true});
 const file=(row,i)=>call("/"+row.id+"/files/"+i,attachments[i],"PUT");
 const old=await post(make());
 await db.prepare("INSERT INTO preview_mail_run(slot,opened,expires,state) VALUES(1,?,?,'ready')").bind(Date.now()-1,Date.now()+60000).run();
 assert.equal((await call("/config")).mailReady,true);
 for(const i of [0,1,2])await file(old,i);
 await call("/"+old.id,{status:"Quarantined"},"PATCH");
 await call("/"+old.id+"/files/0",null,"GET",403);
 await call("/"+old.id+"/files/0",png,"PUT",403);
 await call("/"+old.id,{status:"New"},"PATCH");
 assert.equal(captured.length,0);
 const empty=await post(make({files:[]}));
 assert.equal(empty.mail,"simulation");
 const three=await post(make({message:"https://example.com ".repeat(3),files:[]}));
 assert.equal(three.status,"New");
 const spam=await post(make({message:"https://example.com ".repeat(3)+"HTTP://example.com/4"}));
 assert.equal(spam.status,"Quarantined");
 assert.equal(spam.mail,"simulation");
 await call("/"+spam.id+"/files/0",png,"PUT",403);
 await call("/"+spam.id+"/files/0",null,"GET",403);
 await call("/"+spam.id,{status:"Spam"},"PATCH");
 await call("/"+spam.id+"/files/0",png,"PUT",403);
 await call("/"+spam.id,{status:"New"},"PATCH");
 const restored=(await q()).find(r=>r.id===spam.id);
 assert.equal(restored.status,"New");
 assert.equal(restored.mail,"simulation");
 assert.equal(captured.length,0);
 assert.equal((await call("/config")).mailReady,true);
 console.log("PASS: 3 URLs normal, 4 held, files blocked, spam and recovery send nothing and preserve the allowance");
 const a=await post(make());
 assert.equal(a.mail,"waiting");
 await file(a,0);await file(a,0);await file(a,1);
 assert.equal(captured.length,0);
 assert.equal((await call("/config")).mailReady,true);
 await Promise.all([file(a,2),file(a,2)]);
 for(let n=0;n<120&&(await q()).find(r=>r.id===a.id)?.mail==="waiting";n++)await new Promise(r=>setTimeout(r,50));
 for(let n=0;n<120&&(await q()).find(r=>r.id===a.id)?.mail==="sending";n++)await new Promise(r=>setTimeout(r,50));
 const final=(await q()).find(r=>r.id===a.id);
 assert.equal(final.mail,"accepted");
 assert.ok(final.files.every(f=>f.received));
 assert.equal((await call("/config")).mailReady,false);
 await post(a);await file(a,2);
 await call("/"+a.id,{feedback:"ChatGPT"},"PATCH");
 assert.equal((await q()).find(r=>r.id===a.id).feedback,"ChatGPT");
 assert.equal(captured.length,1);
 const raw=captured[0];
 assert.ok(raw.includes("To: info@jinlingsteel.com\r\n"));
 assert.ok(!/\r\n(Bcc|Cc):/i.test(raw));
 const parts=raw.split(/--jl-[0-9a-f-]+\r\n/);
 attachments.forEach((b,i)=>assert.ok(b.equals(Buffer.from(parts[2+i].split("\r\n\r\n")[1].split("\r\n--")[0],"base64"))));
 if(process.env.JL_TEST_EML)fs.writeFileSync(process.env.JL_TEST_EML,raw);
 await call("/"+a.id,null,"DELETE");
 await call("/unlock",{key:"testing"});
 assert.equal((await call("/config")).mailReady,false);
 assert.equal((await q()).length,0);
 assert.equal(captured.length,1);
 console.log("PASS: gated forms, old rows, no-file, quarantine, incomplete & concurrent retries, 1 notification, 3 matching files, feedback and isolation");
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>mf.dispose());
