// Local integration only. Every network request is denied or captured in memory.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {Miniflare}=require(process.env.JL_MINIFLARE||"miniflare");
const esbuild=require(process.env.JL_ESBUILD||"esbuild");
const read=s=>fs.readFileSync(path.join(__dirname,s),"utf8");

const image=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ9sAAAAASUVORK5CYII=","base64");
const meta={name:"photo.png",size:image.length};
const make=(options={})=>({id:crypto.randomUUID(),email:"demo@example.com",country:"Brazil",name:"Example",company:"Test",whatsapp:"",message:"304 coil "+crypto.randomUUID(),product:"Coil",entry:"Product",intent:"Request",files:[],consent:"essential",first:{channel:"Google Organic",page:"/products"},...options});
const origin="https://feature-inquiry-preview.jinling-new-website.pages.dev";
const staff=crypto.randomUUID()+crypto.randomUUID(),address="test@example.com";
const mock="__Host-jl_admin="+staff;
async function main(){
 const script=(await esbuild.build({entryPoints:[path.join(__dirname,"worker.mjs")],write:false,format:"esm",bundle:true,plugins:[{name:"no-mail",setup(b){b.onResolve({filter:/^\.\/transport\.mjs$/},()=>({path:path.join(__dirname,"lab-transport.mjs")}))}}]})).outputFiles[0].text;
 const mf=new Miniflare({host:"127.0.0.1",port:0,workers:[
   {name:"pages",modules:true,script:read("../site/public/_worker.js"),compatibilityDate:"2025-02-01",
    d1Databases:{INQUIRY_TEST_DB:"lab"},bindings:{INQUIRY_LAB_KEY:"testing",TEST_TURNSTILE_SITEKEY:"mock",TEST_TURNSTILE_SECRET:"mock"},
    serviceBindings:{INQUIRY_PHASE_LAB:"phase",INQUIRY_STAFF_LAB:async r=>Response.json({enabled:true,authenticated:r.headers.get("cookie")===mock})},
    outboundService:async req=>Response.json({success:new URLSearchParams(await req.text()).get("response")==="ok",hostname:new URL(origin).hostname,action:"inquiry"})},
   {name:"phase",modules:true,script,compatibilityDate:"2025-02-01",d1Databases:{DB:"lab"},bindings:{MODE:"preview",LAB_CHUNKS:"yes"},
    outboundService:()=>new Response(null,{status:403})}
 ]});
 try{
  const db=await mf.getD1Database("INQUIRY_TEST_DB","pages");
  for(const name of ["../preview/schema.sql","schema.sql","lab-storage.sql"])for(const s of read(name).replace(/^--.*$/gm,"").split(";").map(x=>x.trim()).filter(Boolean))await db.prepare(s).run();
  async function api(route,cookie="",data,method=data?"POST":"GET",status=200){
    const body=data?(Buffer.isBuffer(data)?data:JSON.stringify(data)):undefined;
    const headers={"X-Jinling-Preview":"1",Origin:origin,Cookie:cookie,"X-Actor":"untrusted","X-Environment":"live"};
    if(body)headers["Content-Length"]=String(Buffer.byteLength(body));
    const r=await mf.dispatchFetch(origin+"/api/inquiry-preview/"+route,{method,headers,body});
    assert.equal(r.status,status,method+" "+route+" returned "+r.status);
    return r;
  }
  await api("phase/visitor","",null,"GET",403);
  await api("phase/staff","",null,"GET",403);
  const cookie=(await api("unlock","",{key:"testing"})).headers.get("set-cookie").split(";")[0];
  assert((await (await api("config",cookie)).json()).phase);
  await api("phase/staff",cookie,null,"GET",403);
  await api("phase/staff",mock,null,"GET",403);
  const row=make({files:[meta]});
  await api("phase/visitor",cookie,{row,token:"invalid"},"POST",403);
  const receipt=await (await api("phase/visitor",cookie,{row,token:"ok"})).json();
  assert(receipt.phase&&receipt.reference.startsWith("JL-T-"));
  const file="/"+row.id+"/files/0";
  await api("phase/visitor"+file,cookie,image,"PUT");
  const digest=require("node:crypto").createHash("sha256").update(staff).digest("hex");
  await db.prepare("INSERT INTO preview_admins VALUES(1,?,1)").bind(address).run();
  await db.prepare("INSERT INTO preview_admin_sessions VALUES(?,?,?)").bind(digest,address,Date.now()+60000).run();
  assert((await (await api("staff/session",mock)).json()).phase);
  const [record]=(await (await api("phase/staff",mock)).json()).rows;
  assert(record.files[0].received&&record.reference===receipt.reference);
  assert.deepEqual(Buffer.from(await (await api("phase/staff"+file,mock)).arrayBuffer()),image);
  await api("phase/staff/"+row.id,mock,{version:record.version,status:"Valid"},"PATCH");
  assert.equal((await db.prepare("SELECT actor FROM iq_log WHERE action='status.Valid'").first()).actor,"staff-1");
  const ref="JL-WA-ABCDEF123456",tap={ref,page:"/products/stainless-steel-coil?buyer=private",consent:"all",
    first:{channel:"ChatGPT",page:"/knowledge-base/test?private=1",signal:"referrer"},current:{channel:"Google Organic",page:"/contact"}};
  const manual={id:crypto.randomUUID(),name:"Example",product:"Coil",country:"Brazil",message:"[TEST] received",via:"WhatsApp",waRef:ref,feedback:"Google Search"};
  await api("phase/staff/manual",cookie,manual,"POST",403);
  await api("phase/visitor/whatsapp",cookie,{...tap,consent:"essential"},"POST",400);
  await api("phase/visitor/whatsapp",cookie,tap);
  assert.equal((await db.prepare("SELECT count(*) n FROM iq").first()).n,1);
  await api("phase/staff/manual",mock,manual);
  await api("phase/staff/manual",mock,{...manual,id:crypto.randomUUID()},"POST",409);
  const wa=await (await api("phase/staff/"+manual.id,mock)).json();
  assert.equal(wa.first.channel,"ChatGPT");assert.equal(wa.current.channel,"Google Organic");assert.equal(wa.feedback,"Google Search");
  assert(!JSON.stringify(wa).includes("private"));
  await api("phase/visitor/"+manual.id,cookie,null,"GET",404);
  const direct={...manual,id:crypto.randomUUID(),waRef:"",via:"Email",feedback:"ChatGPT"};
  await api("phase/staff/manual",mock,direct);
  assert.equal((await (await api("phase/staff/"+direct.id,mock)).json()).first.channel,"Not tracked");
  assert.equal((await db.prepare("SELECT count(*) n FROM iq_jobs").first()).n,1);
  console.log("PASS consent, private WhatsApp correlation, no click-as-lead, unique match, manual email independent, no new email job");
  await db.prepare("UPDATE preview_admins SET enabled=0").run();
  await api("phase/staff",mock,null,"GET",403);
  console.log("PASS Pages + service binding, anonymous denial, challenge, receipt, private attachment, actual staff slot, revocation");
 } finally {await mf.dispose()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
