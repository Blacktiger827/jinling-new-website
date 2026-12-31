// Offline browser tests. All requests use static build files or in-memory replies.
// No server, external analytics, real customers, messages or live Cloudflare session.
const {chromium}=require(process.env.JL_PLAYWRIGHT||"playwright");
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const out=path.resolve(__dirname,"../site/out");
const base="https://preview.example.org",coil="/products/stainless-steel-coil";
const form="/contact#pricing-request",debug="jl-preview:ga-events";
const types={".css":"text/css",".html":"text/html",".js":"text/javascript",".json":"application/json",".txt":"text/plain",".webp":"image/webp",".svg":"image/svg+xml"};
const browserOptions={headless:true,channel:"chrome"};
async function scenario(browser,width,prod=false){
 const origin=prod?"https://www.jinlingmetals.com":base;
 const context=await browser.newContext({viewport:{width,height:880},serviceWorkers:"block"});
 const p=await context.newPage(),external=[],errors=[],events=[],saved=[];
 p.setDefaultTimeout(6000);
 p.on("pageerror",e=>errors.push(e.message));
 await context.route("**/*",async route=>{
   const url=new URL(route.request().url()),rel=url.pathname;
   if(url.origin!==origin){external.push(url.host);return route.abort()}
   if(rel==="/api/inquiry-preview/config")return route.fulfill({json:{mode:"database",cloud:true,phase:true,locked:false,whatsapp:"12025550142"}});
   if(rel.startsWith("/api/inquiry-preview/phase/visitor")){
     const req=route.request();
     if(rel.endsWith("/whatsapp")){events.push(req.postDataJSON());return route.fulfill({json:{ok:true}})}
     if(req.method()==="POST"){
       const {row}=req.postDataJSON();
       const r={...row,phase:true,mail:"simulation",version:0,reference:"JL-T-DEMO",status:row.message.includes("SPAM")?"Quarantined":"New"};
       saved.push(r);return route.fulfill({json:r});
     }
     if(req.method()==="PATCH"){saved.at(-1).feedback=req.postDataJSON().feedback;return route.fulfill({json:{ok:true}})}
     return route.fulfill({json:{rows:saved,next:null}});
   }
   if(rel==="/api/inquiry-preview")return route.fulfill({json:[]});
   const file=path.resolve(out,"."+(rel==="/" ? "/index":rel));
   if(!file.startsWith(out+path.sep))return route.abort();
   const found=[file,file+".html"].find(s=>fs.statSync(s,{throwIfNoEntry:false})?.isFile());
   return found?route.fulfill({path:found,contentType:types[path.extname(found)]||"application/octet-stream"}):route.fulfill({status:404,body:""});
 });
 await p.addInitScript(()=>{window.open=url=>{window.draft=url;return null}});
 const btn=name=>p.getByRole("button",{name,exact:true});
 const go=async(route,referer)=>{await p.goto(origin+route,{referer,waitUntil:"domcontentloaded"});await p.waitForTimeout(320)};
 const log=()=>p.evaluate(key=>JSON.parse(sessionStorage.getItem(key)||"[]"),debug);
 const src=()=>p.evaluate(()=>[localStorage.getItem("jl-source-first-v2"),sessionStorage.getItem("jl-source-visit-v2")].map(s=>JSON.parse(s)?.source));
 const send=async(msg,scope=p.locator(".jl-contact"))=>{
   for(const [name,v] of Object.entries({name:"Private Buyer",country:"Brazil",email:"buyer@example.com",message:msg}))await scope.locator("[name="+name+"]").fill(v);
   await scope.locator("button[type=submit]").click();
   await scope.getByText("Test inquiry saved").waitFor();
 };
 try{
  await go(coil+"?email=private%40example.org","https://chatgpt.com/");
  assert.deepEqual(await src(),[undefined,undefined]);await btn("Essential only").click();
  await btn("WhatsApp").click();assert(!(await p.evaluate(()=>window.draft)).includes("text="));assert.equal(events.length,0);
  await go(form);await send("Withheld");
  assert.equal(saved[0].first.channel,"Not tracked");assert.deepEqual(await log(),[]);
  assert(!external.some(x=>/googletagmanager|clarity/.test(x)));
  await go(coil+"?utm_source=chatgpt.com&email=private%40example.org#cookie-settings");
  await btn("Accept all").click();
  assert.equal((await src())[0].channel,"ChatGPT (UTM)");
  await p.locator("[data-inquiry-request]").first().click();
  await send("Not public",p.locator("dialog[open]"));
  if(prod){
    const calls=await p.evaluate(()=>window.dataLayer.map(v=>Array.from(v)));
    assert.equal(calls.filter(c=>c[1]==="generate_lead").length,1);
    assert(!/private|buyer@example|Not public|JL-T-DEMO/i.test(JSON.stringify(calls)));
    assert.deepEqual(await log(),[]);
    console.log("PASS offline production-host test, GA4 queue sanitized, one lead");return;
  }
  let hits=await log();
  assert.deepEqual(hits.map(h=>h.name),["request_button_click","inquiry_form_open","inquiry_form_start","generate_lead"]);
  assert(!/private|buyer@example|Not public|JL-T-DEMO/i.test(JSON.stringify(hits)));
  await go(form,"https://www.google.com/");
  const [first,now]=await src();
  assert.equal(first.page,coil);assert.equal(now.channel,"Google Organic");
  await send("SPAM");
  assert.equal((await log()).filter(h=>h.name==="generate_lead").length,1);
  await go("/?googsrc=ai-uk","https://www.google.co.uk/");
  assert.equal((await src())[1].channel,"Google AI (UK)");
  await btn("WhatsApp").click();await p.waitForTimeout(200);
  assert(events[0].ref.startsWith("JL-WA-"));assert(decodeURIComponent(await p.evaluate(()=>window.draft)).includes(events[0].ref));
  assert.equal(saved.length,3);
  await btn("Send an inquiry").click();await p.keyboard.press("Escape");
  await go("/?utm_source=chatgpt.com&utm_medium=cpc","https://www.google.com/");assert.equal((await src())[1].channel,"Paid");
  await go("/inquiry-preview");await btn("来源分析").click();
  await btn("首次 → 提交").click();await p.locator(".jr-bar").getByText(/ChatGPT/).first().click();
  await p.locator(".jr-drill").waitFor();
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await p.evaluate(()=>window.scrollTo(0,0));await p.waitForTimeout(420);
  if(process.env.JL_TMP)await p.screenshot({path:process.env.JL_TMP+"sources-"+width+".png",fullPage:true});
  await p.evaluate(()=>{const k="jl-source-first-v2",v=JSON.parse(localStorage.getItem(k));v.time-=91*86400000;localStorage.setItem(k,JSON.stringify(v))});
  await go("/contact","https://www.bing.com/");assert.equal((await src())[0].channel,"Bing Organic");
  await p.getByText("Cookie settings",{exact:true}).first().click();await btn("Essential only").click();
  assert.deepEqual(await src(),[undefined,undefined]);assert.deepEqual(await log(),[]);
  assert(!external.some(x=>/googletagmanager|clarity|google-analytics/.test(x)));
  assert.deepEqual(errors,[]);
  console.log("PASS",width,"consent, refusal, 90-day expiry, paid and AI sources, WhatsApp draft only, GA4 simulation, no duplicate conversion, source drill-down");
 }finally{await context.close()}
}
(async()=>{
 const html=fs.readFileSync(path.join(out,"contact.html"),"utf8");
 const forms=html.match(/<form[^>]*data-clarity-mask[^>]*>/g),buttons=html.match(/<button[^>]*jl-send[^>]*>/g);
 assert.equal(forms?.length,2);assert.equal(buttons?.length,2);
 for(const form of forms)assert.match(form,/method="post"/);
 for(const button of buttons)assert.match(button,/disabled/);
 const browser=await chromium.launch(browserOptions);
 try{for(const w of [1280,390])await scenario(browser,w);await scenario(browser,1280,true)}
 finally{await browser.close()}
})().catch(e=>{console.error(e.message.slice(0,420),e.stack.split("\n").filter(s=>s.includes("check-sources")).join(" "));process.exitCode=1});
