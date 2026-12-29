// Run against the local test DB or the unbound, browser-only branch preview.
// No real mailbox, no CAPTCHA automation, no staff or existing user records.
const {chromium}=require(process.env.JL_PLAYWRIGHT||"playwright");
const assert=require("node:assert/strict");
const base=process.argv[2] || 'http://127.0.0.1:8807';
const cloud=/^https:\/\/[a-f0-9]{8}\.jinling-new-website\.pages\.dev$/.test(base);
assert.ok(cloud || /^http:\/\/127\.0\.0\.1:\d+$/.test(base));
(async()=>{
 const b=await chromium.launch({channel:'chrome',headless:true,...(cloud&&process.env.JL_BROWSER_PROXY?{proxy:{server:process.env.JL_BROWSER_PROXY}}:{})});
 try {
  const p=await b.newPage({viewport:{width:1280,height:840}});
  p.setDefaultTimeout(cloud?18000:6000);
  const go=async path=>{await p.goto(base+path,{waitUntil:'domcontentloaded'});assert.equal(new URL(p.url()).origin,base)};
  const btn=name=>p.getByRole("button",{name,exact:true});
  const tab=async name=>{await btn(name).click();await p.locator(".jr-head h2",{hasText:name}).waitFor()};
  const form=p.locator(".jl-contact");
  const rows=p.locator(".jr-table tbody tr");
  const shot=async file=>{
    if(!process.env.JL_TMP)return;
    await p.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
    await p.waitForTimeout(400);
    await p.screenshot({path:process.env.JL_TMP+file+".png",fullPage:true});
  };
  const init=async ()=>{
    await go("/inquiry-preview");
    const c=await p.evaluate(()=>fetch('/api/inquiry-preview/config',{headers:{'X-Jinling-Preview':'1'}}).then(r=>r.json()));
    assert.ok(!c.cloud && !c.mailReady && !c.locked && !c.sitekey);
    if(cloud)assert.equal(c.mode,"browser");
  };
  const reviewReceipt=async()=>{await form.getByText('Review test inquiry →').click();await p.locator('.jr-table button').first().waitFor()};
  const assertCount=async (n,m)=>{
    const normal=btn('全部正常询盘'),valid=btn('已确认有效询盘');
    await normal.locator('span').filter({hasText:new RegExp('^'+n+'$')}).waitFor();
    assert.equal(await normal.locator('span').textContent(),String(n));
    assert.equal(await valid.locator('span').textContent(),String(m));
  };
  const update=async (row,status)=>{
    await row.locator("button").first().click();
    await p.getByLabel("修改处理状态").selectOption(status);
  };
  await init();
  await go('/contact#pricing-request');
  await btn('Essential only').click();
  for(const [key,value] of Object.entries({name:'Normal Buyer',email:'normal@example.com',country:'Brazil',message:'https://example.com/1 https://example.com/2 https://example.com/3'})){
    await form.locator('[name='+key+']').fill(value);
  }
  await form.locator("button[type=submit]").click();
  await form.getByText('Test inquiry saved').waitFor();
  await form.getByText('Google Search',{exact:true}).click();await btn('Submit Feedback').click();
  await form.getByText('Thank you for your feedback.').waitFor();
  await reviewReceipt();await tab("来源分析");
  assert.equal(await btn("全部正常询盘").getAttribute('aria-pressed'),'true');
  await assertCount(1,0);
  await btn('客户自报').click();await p.locator('.jr-bar').getByText('Google Search',{exact:true}).waitFor();
  await btn('已确认有效询盘').click();await p.getByText(/当前时段没有已确认/).waitFor();
  await btn('全部正常询盘').click();
  await shot("scope-desktop");
  await tab("隔离审核");assert.equal(await rows.count(),0);
  await p.getByText("填写隔离测试表单 →",{exact:true}).click();
  await form.getByText(/隔离测试已填入/).waitFor();
  assert.equal((await form.locator('textarea').inputValue()).match(/https:\/\//g).length,4);
  assert.equal(await form.locator('[name=email]').inputValue(),'quarantine@example.com');
  await form.locator('input[type=file]').setInputFiles({name:'demo.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\n% TEST\n%%EOF')});
  await form.getByText(/demo\.pdf/).waitFor();
  await form.locator('button[type=submit]').click();
  await form.getByText(/Held for review/).waitFor();
  assert.equal(await btn("Retry upload").count(),0);
  await reviewReceipt();await tab("隔离审核");
  assert.equal(await rows.count(),1);
  await rows.getByText("隔离中",{exact:true}).waitFor();
  await rows.locator("button").click();
  await p.getByText(/留言匹配了至少 4 个网址/).waitFor();
  assert.equal(await btn("下载核对").count(),0);
  await shot("quarantine-review");
  await p.getByLabel("修改处理状态").selectOption("Spam");await rows.getByText("垃圾",{exact:true}).waitFor();
  await tab("来源分析");await assertCount(1,0);
  await tab("隔离审核");await update(rows.first(),"New");
  await p.getByText(/已移出隔离审核/).waitFor();
  await p.getByText(/当前时段没有隔离/).waitFor();
  await tab("来源分析");await assertCount(2,0);
  await tab("询盘明细");
  const normal=rows.filter({hasText:'Normal Buyer'}),fixture=rows.filter({hasText:'Test Buyer'});
  await update(normal,'Valid');await normal.getByText('有效',{exact:true}).waitFor();
  await tab('来源分析');await assertCount(2,1);
  await btn('已确认有效询盘').click();await btn('客户自报').click();
  await p.locator('.jr-bar').getByText('Google Search',{exact:true}).waitFor();
  for(const label of ['首次来源','提交时来源','客户自报','AI 来源核对']){
    await btn(label).click();await p.getByText(label+' · 1 条',{exact:true}).waitFor();
  }
  await btn('全部正常询盘').click();await btn('客户自报').click();
  await p.setViewportSize({width:375,height:850});
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await shot("scope-mobile");
  await p.setViewportSize({width:1280,height:840});
  for(const status of ['Possible duplicate','Duplicate','Quarantined']){
    await tab("询盘明细");await update(fixture,status);
    await fixture.getByText(({Quarantined:"隔离中",Duplicate:"已重复","Possible duplicate":"疑似重复"})[status],{exact:true}).waitFor();
    await tab("来源分析");await assertCount(1,1);
  }
  console.log("PASS: "+(cloud?"Cloudflare browser-only":"local D1")+", source scopes, all four dimensions, 3 vs 4 links, blocked attachment, spam, restore, duplicate exclusions, desktop and phone");
 }finally{await b.close()}
})().catch(e=>{console.error(e.message.slice(0,550),e.stack.split('\n').filter(l=>l.includes('check-review')).join(' '));process.exitCode=1});
