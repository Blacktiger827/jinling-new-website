// Preview only. The optional mail service is private and restricted to one complete new test.
const pathPrefix = "/api/inquiry-preview";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const previewHost = /^(localhost|127\.0\.0\.1|[a-z0-9-]+\.jinling-new-website\.pages\.dev)$/;
const fileLimit = 10 * 1024 * 1024;
function answer(payload, status=200, headers={}) {
  return Response.json(payload, {status,headers:{"cache-control":"no-store","x-robots-tag":"noindex",...headers}});
}
const fail = status=>answer({error:"Preview request unavailable"}, status);
function fileMatches(name,bytes) {
  const starts=(...sig)=>sig.every((v,i)=>bytes[i]===v);
  if (/\.pdf$/i.test(name)) return starts(37,80,68,70,45);
  if (/\.png$/i.test(name)) return starts(137,80,78,71,13,10,26,10);
  if (/\.jpe?g$/i.test(name)) return starts(255,216,255);
  if(!/\.xlsx$/i.test(name) || !starts(80,75,3,4))return false;
  const tail=new TextDecoder().decode(bytes.subarray(Math.max(0,bytes.length-524288)));
  return tail.includes("xl/workbook.xml") && !tail.toLowerCase().includes("vbaproject.bin");
}
function valid(row) {
  if (!row || !uuid.test(row.id) || !Array.isArray(row.files) || row.files.length>3) return false;
  const fields=["name","country","email","company","whatsapp","intent","product","entry","message","consent"];
  if (!fields.every(k=>typeof row[k]==="string" && row[k].length<=(k==="message"?5000:254))) return false;
  if (!row.name.trim() || !row.country.trim() || !row.message.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)) return false;
  if (!row.files.every(f=>typeof f.name==="string" && f.name.length<=180 && !/[\x00-\x1f\\/:*?"<>|]/.test(f.name) && /\.(?:pdf|png|jpe?g|xlsx)$/i.test(f.name)
      && Number.isSafeInteger(f.size) && f.size>0)) return false;
  return row.files.reduce((n,f)=>n+f.size,0)<=fileLimit;
}
async function downloadFile(db,session,id,record,index){
    if(!record.files[index]?.received)return fail(404);
    const file=record.files[index];
    const data=new Uint8Array(file.size);
    let offset=0;
    while(offset<data.length){
      const part=await db.prepare("SELECT payload FROM preview_parts WHERE owner=? AND id=? AND slot=? AND part_no=?")
        .bind(session,id,Number(index),offset/(256*1024)).first("payload");
      if(!part||!part.length || part.length!==Math.min(256*1024,data.length-offset))return fail(409);
      data.set(part,offset);offset+=part.length;
    }
    return new Response(data,{headers:{"cache-control":"private, no-store","content-type":"application/octet-stream",
       "content-disposition":"attachment; filename*=UTF-8''"+encodeURIComponent(file.name),
       "x-content-type-options":"nosniff","content-security-policy":"default-src 'none'; sandbox"}});
}
// No tester cookie or public request header grants staff privileges.
async function staffAPI(request,env,url,parts){
  const db=env.INQUIRY_TEST_DB,service=env.INQUIRY_STAFF_LAB;
  const {method}=request;
  const [,route,key,action,index]=parts;
  const internal=url.origin+pathPrefix+"/staff/";
  const session=async()=>{
    if(!service)return {enabled:false,authenticated:false};
    const response=await service.fetch(internal+"session",{headers:{"X-Jinling-Preview":"1",Cookie:request.headers.get("cookie")||""}});
    if(!response.ok)throw Error("Staff service unavailable");
    return response.json();
  };
  if(route==="session" && method==="GET" && parts.length===2){
    const info=await session();
    return answer({...info,phase:!!(info.authenticated&&env.INQUIRY_PHASE_LAB),sitekey:info.enabled?env.TEST_TURNSTILE_SITEKEY:""});
  }
  if(!service)return fail(403);
  if(method!=="GET" && (Number(request.headers.get("content-length")||10000)>4096 ||
      !request.headers.get("content-type")?.startsWith("application/json")))return fail(400);
  if(method==="POST" && parts.length===2 && ["request","verify","logout"].includes(route)){
    const {token,email,code}=await request.json();
    if(route==="request"){
      if(typeof token!=="string" || !token || token.length>2048)return fail(403);
      const check=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{
        method:"POST",body:new URLSearchParams({secret:env.TEST_TURNSTILE_SECRET,response:token}),
        signal:AbortSignal.timeout(8000)
      });
      const result=await check.json();
      if(!result.success || result.hostname!==url.hostname || result.action!=="staff_login")return fail(403);
    }
    return service.fetch(internal+route,{method:"POST",headers:{"X-Jinling-Preview":"1",
      "Content-Type":"application/json",Origin:url.origin,Cookie:request.headers.get("cookie")||""},
      body:JSON.stringify(route==="request"?{email}:route==="verify"?{code}:{})});
  }
  if(route!=="records" || !(await session()).authenticated)return fail(403);
  const since=Date.now()-86400000;
  // Expose neither the tester's cookie (owner) nor a cross-session identifier.
  if(method==="GET" && parts.length===2){
    const {results}=await db.prepare("SELECT i.rowid AS number,i.data,o.state FROM preview_inquiries i LEFT JOIN preview_outbox o USING(owner,id) WHERE i.created>? AND json_extract(i.data,'$.staffPreview')=1 ORDER BY i.created DESC LIMIT 201").bind(since).all();
    if(results.length>200)return fail(409);
    return answer(results.map(r=>{
      const item=JSON.parse(r.data);
      return {...item,id:item.id+"."+r.number,mail:r.state||"simulation"};
    }));
  }
  const [id,num,extra]=(key||"").split(".");
  if(!uuid.test(id) || !/^[1-9][0-9]{0,14}$/.test(num||"") || extra!==undefined)return fail(400);
  const row=await db.prepare("SELECT owner,data FROM preview_inquiries WHERE id=? AND rowid=? AND created>? AND json_extract(data,'$.staffPreview')=1").bind(id,Number(num),since).first();
  if(!row)return fail(404);
  if(method==="PATCH" && parts.length===3){
    const {status}=await request.json();
    if(!["New","Valid","Duplicate","Quarantined","Spam","Possible duplicate"].includes(status))return fail(400);
    const result=await db.prepare("UPDATE preview_inquiries SET data=json_set(data,'$.status',?) WHERE rowid=? AND owner=? AND id=? AND created>?")
      .bind(status,Number(num),row.owner,id,since).run();
    return result.meta.changes?answer({ok:true}):fail(409);
  }
  const record=JSON.parse(row.data);
  if(method==="GET" && parts.length===5 && action==="files" && /^[012]$/.test(index) &&
     !["Quarantined","Spam"].includes(record.status))return downloadFile(db,row.owner,id,record,index);
  return fail(403);
}

// The phase-one service has no public route. Never trust role, owner, environment
// or mail-mode headers sent by the client. The tester and admin cookies are distinct.
async function phaseGateway(request,env,url,parts,authorized,session){
  if(!env.INQUIRY_PHASE_LAB)return fail(403);
  const [,scope,id,action,slot,extra]=parts,staff=scope==="staff",method=request.method;
  const extraPost=method==="POST"&&parts.length===3&&(staff?id==="manual":id==="whatsapp");
  if((!staff&&scope!=="visitor")||extra!==undefined||
     (id&&!extraPost&&!uuid.test(id))||(action&&(action!=="files"||!/^[012]$/.test(slot||""))))return fail(400);
  if(!["GET","PATCH","POST","PUT"].includes(method))return fail(405);
  const headers=new Headers({"X-Environment":"preview"});
  if(staff){
    if(!env.INQUIRY_STAFF_LAB||(!extraPost&&!["GET","PATCH"].includes(method)))return fail(403);
    const check=await env.INQUIRY_STAFF_LAB.fetch(url.origin+pathPrefix+"/staff/session",{
      headers:{"X-Jinling-Preview":"1",Cookie:request.headers.get("cookie")||""}});
    if(!check.ok||!(await check.json()).authenticated)return fail(403);
    const staffCookie=(request.headers.get("cookie")||"").match(/(?:^|;\s*)__Host-jl_admin=([a-f0-9-]{72})/)?.[1];
    if(!staffCookie)return fail(403);
    const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(staffCookie));
    const key=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("");
    const actor=await env.INQUIRY_TEST_DB.prepare("SELECT slot FROM preview_admin_sessions JOIN preview_admins USING(email) WHERE digest=? AND expires>? AND enabled=1").bind(key,Date.now()).first();
    if(!actor)return fail(403);
    headers.set("X-Actor","staff-"+actor.slot);
  }else{
    if(!authorized)return fail(403);
    headers.set("X-Owner",session);
  }
  let body;
  if(method==="PUT"){
    if(staff||action!=="files"||Number(request.headers.get("content-length")||Infinity)>fileLimit)return fail(413);
    body=await request.arrayBuffer();
  }else if(method!=="GET"){
    if(Number(request.headers.get("content-length")||Infinity)>40000)return fail(413);
    const payload=await request.json();
    if(method==="POST"&&!extraPost){
      if(staff||id||!valid(payload.row)||payload.website)return fail(400);
      const token=payload.token;
      if(typeof token!=="string"||!token||token.length>2048)return fail(403);
      const verify=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{
        method:"POST",body:new URLSearchParams({secret:env.TEST_TURNSTILE_SECRET,response:token}),
        signal:AbortSignal.timeout(8000)});
      const verdict=await verify.json();
      if(!verdict.success||verdict.hostname!==url.hostname||verdict.action!=="inquiry")return fail(403);
    }
    body=JSON.stringify(method==="POST"&&!extraPost?{row:payload.row}:payload);
    headers.set("Content-Type","application/json");
  }
  const dest=new URL("https://inquiries.internal/"+parts.slice(1).join("/"));
  if(!id&&url.searchParams.has("before"))dest.searchParams.set("before",url.searchParams.get("before"));
  return env.INQUIRY_PHASE_LAB.fetch(dest.href,{method,headers,body});
}

async function inquiryAPI(request,env,url,ctx) {
  const {method}=request;
  if(!previewHost.test(url.hostname) || request.headers.get("X-Jinling-Preview")!=="1" ||
    (method!=="GET" && request.headers.get("origin")!==url.origin)) return fail(403);
  const parts=url.pathname.slice(pathPrefix.length).split("/").filter(Boolean);
  const [id,action,index]=parts;
  const db=env.INQUIRY_TEST_DB;
  const local=["localhost","127.0.0.1"].includes(url.hostname);
  const session=(request.headers.get("Cookie")||"").match(/(?:^|;\s*)jl_test=([a-f0-9-]+)/)?.[1];
  const onLab=url.hostname==="feature-inquiry-preview.jinling-new-website.pages.dev";
  const lab=!!(onLab && db && env.INQUIRY_LAB_KEY && env.TEST_TURNSTILE_SECRET && env.TEST_TURNSTILE_SITEKEY);
  if(id==="staff")return lab?staffAPI(request,env,url,parts):fail(403);
  const cookie=val=>({"Set-Cookie":"jl_test="+val+"; Max-Age=86400; Path=/api/inquiry-preview; HttpOnly; SameSite=Strict"+(local?"":"; Secure")});
  if(id==="unlock" && method==="POST" && lab){
    if (Number(request.headers.get("content-length")||500)>120)return fail(400);
    const {key}=await request.json();
    if(typeof key!=="string" || key!==env.INQUIRY_LAB_KEY)return fail(403);
    const sid=crypto.randomUUID(), now=Date.now();
    await db.batch([
      db.prepare("DELETE FROM preview_sessions WHERE expires<?").bind(now),
      db.prepare("DELETE FROM preview_outbox WHERE (owner,id) IN (SELECT owner,id FROM preview_inquiries WHERE created<?)").bind(now-86400000),
      db.prepare("DELETE FROM preview_inquiries WHERE created<?").bind(now-86400000),
      db.prepare("INSERT INTO preview_sessions(session,expires) VALUES(?,?)").bind(sid,now+86400000)
    ]);
    return answer({ok:true},200,cookie(sid));
  }
  const authorized=lab && uuid.test(session||"") && !!await db.prepare("SELECT 1 FROM preview_sessions WHERE session=? AND expires>?").bind(session,Date.now()).first();
  if(id==="phase")return lab?phaseGateway(request,env,url,parts,authorized,session):fail(403);
  const configured=!!(db && (local || authorized));
  const mailService=authorized && env.INQUIRY_MAIL_LAB;
  async function mailAvailable(){
    if(!mailService)return false;
    try {
      const check=await mailService.fetch("https://inquiry-mail.internal/ready");
      return check.ok && (await check.json()).state==="ready";
    }catch{return false}
  }
  if(id==="config" && method==="GET"){
    const headers=local && configured && !uuid.test(session||"")?cookie(crypto.randomUUID()):{};
    return answer({mode:configured?"database":"browser",locked:lab&&!authorized,cloud:!!authorized,
      whatsapp:(onLab || local) && /^[1-9]\d{7,14}$/.test(env.TEST_WHATSAPP||"")?env.TEST_WHATSAPP:"",
      phase:!!(authorized&&env.INQUIRY_PHASE_LAB),mailReady:env.INQUIRY_PHASE_LAB?false:await mailAvailable(),sitekey:authorized?env.TEST_TURNSTILE_SITEKEY:""},200,headers);
  }
  if (!configured || !uuid.test(session||"") || (id && !uuid.test(id))) return fail(403);
  if (method!=="PUT" && Number(request.headers.get("content-length"))>40000) return fail(413);
  const select="SELECT i.data, o.state FROM preview_inquiries i LEFT JOIN preview_outbox o USING(owner,id) WHERE i.owner=?";
  const unpack=r=>({...JSON.parse(r.data),mail:r.state||"simulation"});
  const rows=async()=> (await db.prepare(select+" ORDER BY i.created DESC LIMIT 100").bind(session).all()).results.map(unpack);
  const read=async key=>{
    const r=await db.prepare(select+" AND i.id=?").bind(session,key).first();
    return r?unpack(r):null;
  };
  async function notify(key) {
    const latest=await read(key);
    if(!mailService || latest?.mail!=="waiting" || latest.status!=="New" || !latest.files.length ||
       !latest.files.every(f=>f.received))return;
    try {
      const response=await mailService.fetch("https://inquiry-mail.internal/notify",{
        method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({owner:session,id:key})
      });
      if(!response.ok)throw Error("Mail service unavailable");
      await response.json();
    }catch{
      await db.prepare("UPDATE preview_outbox SET state='check' WHERE owner=? AND id=? AND state IN ('waiting','sending')").bind(session,key).run();
    }
  }
  if (!id && method==="GET") return answer(await rows());
  if (!id && method==="POST"){
    const {row,token,mailTest}=await request.json();
    if(!valid(row))return fail(400);
    const previous=await read(row.id);
    if(previous)return answer(previous);
    if(!local || env.TEST_TURNSTILE_SECRET){
      if (typeof token!=="string" || !token || token.length>2048)return fail(403);
      const check=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{
        method:"POST",body:new URLSearchParams({secret:env.TEST_TURNSTILE_SECRET,response:token}),
        signal:AbortSignal.timeout(8000)
      });
      const verified=await check.json();
      if(!verified.success || verified.hostname!==url.hostname || verified.action!=="inquiry")return fail(403);
    }
    const existing=await rows();
    if(existing.length>=20)return fail(429);
    const duplicate=existing.some(r=>r.email.toLowerCase()===row.email.toLowerCase() && r.product===row.product &&
        r.message.replace(/\s/g,"")===row.message.replace(/\s/g,"") && !row.files.length && !r.files.length &&
        Date.now()-Date.parse(r.date)<86400000);
    const source=s=>row.consent==="all" && typeof s?.channel==="string" && typeof s?.page==="string" ?
      {channel:s.channel.slice(0,70),page:s.page.split(/[?#]/)[0].slice(0,180)}:{channel:"Not tracked",page:""};
    const record={
      staffPreview:!!authorized,id:row.id,date:new Date().toISOString(),name:row.name,email:row.email,company:row.company,
      country:row.country,whatsapp:row.whatsapp,message:row.message,product:row.product,
      entry:row.entry,intent:row.intent,first:source(row.first),current:source(row.current),
      consent:row.consent,feedback:"",files:row.files.map(f=>({name:f.name,size:f.size,received:false})),
      status:(row.message.match(/https?:\/\//gi)||[]).length>3?"Quarantined":duplicate?"Possible duplicate":"New"
    };
    const mail=mailTest===true && record.status==="New" && record.files.length && await mailAvailable()?"waiting":"simulation";
    await db.batch([
      db.prepare("INSERT OR IGNORE INTO preview_inquiries(owner,id,created,data) VALUES(?,?,?,?)").bind(session,row.id,Date.now(),JSON.stringify(record)),
      db.prepare("INSERT OR IGNORE INTO preview_outbox(owner,id,state) VALUES(?,?,?)").bind(session,row.id,mail)
    ]);
    return answer(await read(row.id));
  }
  if(!id)return fail(405);
  const record=await read(id);
  if(!record)return fail(404);
  if(action==="files" && ["Quarantined","Spam"].includes(record.status))return fail(403);
  if(method==="PUT" && action==="files" && /^[012]$/.test(index) && record.files[index]){
    const file=record.files[index];
    if(file.received) return answer({ok:true});
    if(Date.now()-Date.parse(record.date)>3600000) return fail(403);
    if(Number(request.headers.get("content-length"))!==file.size || file.size>fileLimit)return fail(413);
    const bytes=new Uint8Array(await request.arrayBuffer());
    if(bytes.length!==file.size || !fileMatches(file.name,bytes))return fail(400);
    // Keep each temporary file part below D1's row limit. Commit the receipt with all parts.
    const chunkSize=256*1024;
    const statements=[];
    for(let offset=0;offset<bytes.length;offset+=chunkSize){
      statements.push(db.prepare("INSERT OR IGNORE INTO preview_parts(owner,id,slot,part_no,payload) VALUES(?,?,?,?,?)")
        .bind(session,id,Number(index),offset/chunkSize,bytes.slice(offset,offset+chunkSize).buffer));
    }
    statements.push(db.prepare("UPDATE preview_inquiries SET data=json_set(data,?,json('true')) WHERE owner=? AND id=?")
      .bind("$.files["+index+"].received",session,id));
    await db.batch(statements);
    // The last attachment triggers delivery even if the browser closes during the response.
    if(mailService && record.mail==="waiting") ctx.waitUntil(notify(id));
    return answer({ok:true});
  }
  if(method==="GET" && action==="files" && /^[012]$/.test(index)){
    return downloadFile(db,session,id,record,index);
  }
  if(method==="DELETE"){
    await db.batch(["preview_parts","preview_outbox","preview_inquiries"].map(table=>db.prepare("DELETE FROM "+table+" WHERE owner=? AND id=?").bind(session,id)));
    return answer({ok:true});
  }
  if(method==="PATCH"){
    const {feedback,status}=await request.json();
    if(typeof feedback==="string" && feedback.length<70){
      await db.prepare("UPDATE preview_inquiries SET data=json_set(data,'$.feedback',?) WHERE owner=? AND id=?").bind(feedback,session,id).run();
    }else if(["New","Valid","Duplicate","Quarantined","Spam","Possible duplicate"].includes(status)){
      await db.prepare("UPDATE preview_inquiries SET data=json_set(data,'$.status',?) WHERE owner=? AND id=?").bind(status,session,id).run();
    }else return fail(400);
    return answer({ok:true});
  }
  return fail(405);
}

const ASSET_EXTENSION = /\.(?:avif|bmp|css|csv|docx?|eot|gif|ico|jpe?g|js|json|map|mp3|mp4|ogg|otf|pdf|png|svg|ttf|txt|webm|webp|woff2?|xlsx?|xml|zip)$/i;
const LEGACY_PAGE_EXTENSION = /\.(?:aspx?|html?|php)$/i;
const SYSTEM_PATH = /^\/(?:_next|cdn-cgi)(?:\/|$)/;
const GOOGLE_SITE_VERIFICATION_RESPONSES = new Map([
  ["/googlee13a9dcb0a5eaebc.html", "google-site-verification: googlee13a9dcb0a5eaebc.html\n"],
  ["/googlefe87bd278ecbddbd.html", "google-site-verification: googlefe87bd278ecbddbd.html"],
]);

function shouldRedirectMissingPage(request, url) {
  if (request.method !== "GET" && request.method !== "HEAD") return false;
  if (SYSTEM_PATH.test(url.pathname)) return false;
  if (LEGACY_PAGE_EXTENSION.test(url.pathname)) return true;
  return !ASSET_EXTENSION.test(url.pathname);
}

const worker = {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith(pathPrefix)) {
      try { return await inquiryAPI(request,env,url,ctx); }
      catch { return fail(503); }
    }
    if (url.hostname === "jinlingmetals.com") {
      return Response.redirect(`https://www.jinlingmetals.com${url.pathname}${url.search}`, 301);
    }

    if (GOOGLE_SITE_VERIFICATION_RESPONSES.has(url.pathname)) {
      const body = GOOGLE_SITE_VERIFICATION_RESPONSES.get(url.pathname);
      return new Response(request.method === "HEAD" ? null : body, {
        headers: { "content-type": "text/html; charset=UTF-8" },
      });
    }

    const response = await env.ASSETS.fetch(request);

    if (response.status !== 404) return response;

    if (!shouldRedirectMissingPage(request, url)) return response;

    return Response.redirect(new URL("/", url), 301);
  },
};

export default worker;
