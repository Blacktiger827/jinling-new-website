// Test-only Pages endpoint. No access to production bindings, email or other testers' data.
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
  return /\.xlsx$/i.test(name) && starts(80,75,3,4) && new TextDecoder().decode(bytes).includes("xl/workbook.xml");
}
function valid(row) {
  if (!row || !uuid.test(row.id) || !Array.isArray(row.files) || row.files.length>3) return false;
  const fields=["name","country","email","company","whatsapp","intent","product","entry","message","consent"];
  if (!fields.every(k=>typeof row[k]==="string" && row[k].length<=(k==="message"?5000:254))) return false;
  if (!row.name.trim() || !row.country.trim() || !row.message.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)) return false;
  if (!row.files.every(f=>typeof f.name==="string" && f.name.length<=180 && /\.(?:pdf|png|jpe?g|xlsx)$/i.test(f.name)
      && Number.isSafeInteger(f.size) && f.size>0)) return false;
  return row.files.reduce((n,f)=>n+f.size,0)<=fileLimit;
}
async function inquiryAPI(request,env,url) {
  const {method}=request;
  if(!previewHost.test(url.hostname) || request.headers.get("X-Jinling-Preview")!=="1" ||
    (method!=="GET" && request.headers.get("origin")!==url.origin)) return fail(403);
  const parts=url.pathname.slice(pathPrefix.length).split("/").filter(Boolean);
  const [id,action,index]=parts;
  const db=env.INQUIRY_TEST_DB, bucket=env.INQUIRY_TEST_FILES;
  const local=["localhost","127.0.0.1"].includes(url.hostname);
  const session=(request.headers.get("Cookie")||"").match(/(?:^|;\s*)jl_test=([a-f0-9-]+)/)?.[1];
  const configured=!!(db && bucket && (local || (env.TEST_TURNSTILE_SECRET && env.TEST_TURNSTILE_SITEKEY)));
  if(id==="config" && method==="GET"){
    const headers={};
    if (configured && !uuid.test(session||"")) headers["Set-Cookie"]="jl_test="+crypto.randomUUID()+"; Max-Age=86400; Path=/api/inquiry-preview; HttpOnly; SameSite=Strict"+(local?"":"; Secure");
    return answer({mode:configured?"database":"browser",whatsapp:/^[1-9]\d{7,14}$/.test(env.TEST_WHATSAPP||"")?env.TEST_WHATSAPP:"",
      sitekey:configured?env.TEST_TURNSTILE_SITEKEY||"":""},200,headers);
  }
  if (!configured || !uuid.test(session||"") || (id && !uuid.test(id))) return fail(403);
  if (method!=="PUT" && Number(request.headers.get("content-length"))>40000) return fail(413);
  const rows=async()=> (await db.prepare("SELECT data FROM preview_inquiries WHERE owner=? ORDER BY created DESC LIMIT 100").bind(session).all()).results.map(r=>JSON.parse(r.data));
  const read=async key=>{
    const r=await db.prepare("SELECT data FROM preview_inquiries WHERE owner=? AND id=?").bind(session,key).first();
    return r?JSON.parse(r.data):null;
  };
  if (!id && method==="GET") return answer(await rows());
  if (!id && method==="POST"){
    const {row,token}=await request.json();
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
    if(existing.length>=100)return fail(429);
    const duplicate=existing.some(r=>r.email.toLowerCase()===row.email.toLowerCase() && r.product===row.product &&
        r.message.replace(/\s/g,"")===row.message.replace(/\s/g,"") && !row.files.length && !r.files.length &&
        Date.now()-Date.parse(r.date)<86400000);
    const source=s=>row.consent==="all" && typeof s?.channel==="string" && typeof s?.page==="string" ?
      {channel:s.channel.slice(0,70),page:s.page.split(/[?#]/)[0].slice(0,180)}:{channel:"Not tracked",page:""};
    const record={
      id:row.id,date:new Date().toISOString(),name:row.name,email:row.email,company:row.company,
      country:row.country,whatsapp:row.whatsapp,message:row.message,product:row.product,
      entry:row.entry,intent:row.intent,first:source(row.first),current:source(row.current),
      consent:row.consent,feedback:"",files:row.files.map(f=>({name:f.name,size:f.size,received:false})),
      status:(row.message.match(/https?:\/\//gi)||[]).length>3?"Quarantined":duplicate?"Possible duplicate":"New"
    };
    // A simulated outbox is committed with the test row. It has no delivery consumer.
    await db.batch([
      db.prepare("INSERT OR IGNORE INTO preview_inquiries(owner,id,created,data) VALUES(?,?,?,?)").bind(session,row.id,Date.now(),JSON.stringify(record)),
      db.prepare("INSERT OR IGNORE INTO preview_outbox(owner,id,state) VALUES(?,?,'simulation')").bind(session,row.id)
    ]);
    return answer(await read(row.id));
  }
  if(!id)return fail(405);
  const record=await read(id);
  if(!record)return fail(404);
  if(method==="PUT" && action==="files" && /^[012]$/.test(index) && record.files[index]){
    const file=record.files[index];
    if(file.received) return answer({ok:true});
    if(record.status==="Quarantined" || Date.now()-Date.parse(record.date)>3600000) return fail(403);
    if(Number(request.headers.get("content-length"))!==file.size || file.size>fileLimit)return fail(413);
    const bytes=new Uint8Array(await request.arrayBuffer());
    if(bytes.length!==file.size || !fileMatches(file.name,bytes))return fail(400);
    await bucket.put(session+"/"+id+"/"+index,bytes,{httpMetadata:{contentType:"application/octet-stream"},onlyIf:{etagDoesNotMatch:"*"}});
    await db.prepare("UPDATE preview_inquiries SET data=json_set(data,?,json('true')) WHERE owner=? AND id=?")
      .bind("$.files["+index+"].received",session,id).run();
    return answer({ok:true});
  }
  if(method==="DELETE"){
    if(record.files.length)await bucket.delete(record.files.map((_,i)=>session+"/"+id+"/"+i));
    await db.batch(["preview_outbox","preview_inquiries"].map(table=>db.prepare("DELETE FROM "+table+" WHERE owner=? AND id=?").bind(session,id)));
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
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith(pathPrefix)) {
      try { return await inquiryAPI(request,env,url); }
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
