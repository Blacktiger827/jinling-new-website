"use client";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Challenge } from "./InquiryForm";
import { phaseChange, combined, staffSession, staffSignIn, staffList, staffChange, type AdminSession } from "./preview";
import { config, downloadAttachment, unlock, idLabel, isAI, list, remove, statuses, update, type Inquiry, type Mode } from "./preview";
import entries from "./entries.json";
import { mailSubject, saveSample } from "./sample";
import "./review.css";

const tabs=["数据总览","询盘明细","来源分析","隔离审核","数据导出"];
const names=["待处理","有效","疑似重复","已重复","隔离中","垃圾"];
function statusLabel(s:string){return names[statuses.indexOf(s)]||s}
const reference=(r:Inquiry)=>r.reference||idLabel(r.id);
function mailStatus(r:Inquiry){
  if(r.phase){
    if(r.reason==="file-error")return "部分附件待核对，请查阅通知记录";
    if(r.mail==="simulation")return r.kind==="update"?"附件更新已模拟，未实际发信":r.kind==="release"?"恢复后已模拟文字通知，原附件仍隔离":r.kind==="resend"?"补发已模拟，未实际发信":"已模拟通知，未实际发信";
    if(r.mail==="held")return "已隔离，未发信";
    if(r.mail==="cancelled")return "已停止通知";
    if(r.mail==="pending"||r.mail==="preparing")return "等待发送或附件上传";
    if(r.mail==="delivered")return "收件服务器已接收";
    if(r.mail==="deferred")return "收件服务延迟，等待投递结果";
    if(r.mail==="retrying")return "等待自动重试";
  }
  if(r.mail==="accepted")return "Cloudflare 已接收发信请求，请到 info 邮箱核对";
  if(r.mail==="sending")return "通知发送中，请稍后刷新";
  if(r.mail==="waiting")return r.files.every(f=>f.received)?"附件已齐，等待发信结果":"等待附件传完，尚未发信";
  if(r.mail==="failed")return "邮件准备失败，询盘已保存";
  if(r.mail==="check")return "发信结果待核实，请勿重复提交";
  return "仅保存记录，未发信";
}
const sourceViews=["首次来源","提交时来源","客户自报","AI 来源核对"];
const scopes=["全部正常询盘","已确认有效询盘"];
const channels=(r:Inquiry)=>[r.first.channel,r.current.channel];
const aiRecord=(r:Inquiry)=>channels(r).some(isAI);
const evidence=(r:Inquiry)=>aiRecord(r)?isAI(r.feedback)?"系统与自报均提到 AI":"系统识别 AI":isAI(r.feedback)?"仅自报 AI":"无明确 AI 依据";
const dateText=(date:string)=>new Date(date).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai",hour12:false});
function csv(rows:Inquiry[]){
  const cells=[["测试编号","北京时间","状态","产品","姓名","邮箱","国家","公司","WhatsApp","需求","意图","入口","首次来源","提交时来源","客户自报","AI 依据","首访页","同意选项","附件数"],
    ...rows.map(r=>[reference(r),dateText(r.date),statusLabel(r.status),r.product,r.name,r.email,r.country,r.company,r.whatsapp,r.message,r.intent,r.entry,...channels(r),r.feedback,evidence(r),r.first.page,r.consent,String(r.files.length)])];
  if(rows.some(r=>r.phase)){
    cells[0].push("通知状态","处理确认","本次着陆页");
    rows.forEach((r,i)=>cells[i+1].push(mailStatus(r),r.checked?"已核对":"待核对",r.current.page));
  }
  const safe=(s:string)=>'"'+(/^[\s]*[=+@-]/.test(s)?"'":"")+s.replaceAll('"','""')+'"';
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["\ufeff"+cells.map(x=>x.map(safe).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8;"}));
  a.download="Jinling-Test-Inquiries.csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
const productLink=(slug:string)=>"/"+(slug.startsWith("stainless-steel-")?slug.endsWith("-finish")?"surfaces":"products":"solutions/capabilities")+"/"+slug;
function StaffPortal(){
  const [session,setSession]=useState<AdminSession>();
  const [error,setError]=useState("");
  const [token,setToken]=useState("");
  const [busy,setBusy]=useState(false);
  const [verify,setVerify]=useState(false);
  const [challenge,setChallenge]=useState(0);
  useEffect(()=>{
    let active=true;
    function check(){staffSession().then(s=>{if(active){setSession(s);setError("")}}).catch(()=>{
      if(active){setSession(undefined);setError("暂时无法连接管理员服务，请刷新重试。")}
    })}
    const handle=setTimeout(check,0);
    const timer=session?.expires?setInterval(check,60000):undefined;
    const expire=session?.expires?setTimeout(check,Math.max(1000,session.expires-Date.now()+500)):undefined;
    const onShow=(e:PageTransitionEvent)=>{if(e.persisted)check()};
    window.addEventListener("pageshow",onShow);
    window.addEventListener("focus",check);
    return ()=>{active=false;clearTimeout(handle);clearInterval(timer);clearTimeout(expire);window.removeEventListener("focus",check);window.removeEventListener("pageshow",onShow)};
  },[session?.expires]);
  async function signIn(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy)return;
    const form=new FormData(event.currentTarget);
    setBusy(true);setError("");
    try{
      if(verify){
        await staffSignIn("verify",{code:String(form.get("code")||"").trim()});
        location.reload();
      }else{
        await staffSignIn("request",{email:String(form.get("email")||"").trim(),token});
        setVerify(true);
      }
    }catch{
      setError(verify?"验证码不正确或已过期，请核对后重试。":"暂时无法申请验证码，请稍后重试。");
    }finally{setBusy(false);setToken("");setChallenge(n=>n+1)}
  }
  async function logout(){
    try{await staffSignIn("logout");location.replace("/inquiry-preview?staff=1")}
    catch{setError("退出未完成，请重试。")}
  }
  if(session?.authenticated)return <Dashboard staff phase={session.phase} logout={logout} signOutError={error}/>;
  return <section className="jr" lang="zh-CN"><div className="jr-wrap jr-staff">
    <header><div><small>JINLING　/　PREVIEW</small><h1>询盘管理后台</h1></div></header>
    <div className="jr-start">
      <h2>管理员登录</h2>
      {!session&&!error&&<p>正在检查登录状态…</p>}
      {session&&!session.enabled&&<div className="jr-note" role="status">预览账号已预留，邮箱验证完成后才能登录。当前不会发送验证码。</div>}
      {session?.enabled&&<form key={String(verify)} onSubmit={signIn}>
        {verify?<><p>如果邮箱已获授权，请在 10 分钟内输入本次收到的验证码。请勿转发验证码。</p>
          <label>邮箱验证码<input autoComplete="one-time-code" name="code" inputMode="numeric" pattern="[0-9]{6}" required maxLength={6}/></label>
        </>:<><p>请用获授权的企业邮箱登录。临时测试码仅用于表单演练。</p>
          <label>企业邮箱<input autoComplete="email" name="email" type="email" required maxLength={254}/></label>
          <Challenge key={challenge} sitekey={session.sitekey} action="staff_login" onToken={setToken}/></>}
        <button className="jl-yellow" disabled={busy||(!verify&&!token)}>{busy?"请稍候…":verify?"登录":"发送验证码"}</button>
        {verify&&<button type="button" className="jl-text" disabled={busy} onClick={()=>{setVerify(false);setError("")}}>返回填写邮箱</button>}
      </form>}
      {error&&<p role="alert">{error}</p>}
      <a className="jl-text" href="/inquiry-preview">返回询盘测试中心</a>
    </div>
    <p>仅供内部预览。管理员可查看近 24 小时的共享测试询盘、审核隔离记录和导出数据。</p>
  </div></section>;
}

export function Review(){
  const params=useSearchParams();
  return params.get("staff")==="1"?<StaffPortal/>:<Dashboard/>;
}
function Dashboard({staff=false,phase=false,logout,signOutError}:{staff?:boolean;phase?:boolean;logout?:()=>void;signOutError?:string}){
  const [rows,setRows]=useState<Inquiry[]>([]);
  const [mode,setMode]=useState<Mode>();
  const [locked,setLocked]=useState(false);
  const [cloud,setCloud]=useState(false);
  const [shared,setShared]=useState(false);
  const [mailReady,setMailReady]=useState(false);
  const [connecting,setConnecting]=useState(false);
  const [tab,setTab]=useState(0);
  const [search,setSearch]=useState("");
  const [days,setDays]=useState(30);
  const [time,setTime]=useState(0);
  const [error,setError]=useState("");
  const [detail,setDetail]=useState("");
  const [source,setSource]=useState(0);
  const [confirmedOnly,setConfirmedOnly]=useState(false);
  const [reviewNotice,setReviewNotice]=useState("");
  const [filter,setFilter]=useState("");
  const refresh=useCallback(async ()=>{
    try{
      if(staff){
        const results=await staffList(phase);
        setMode("database");setRows(results);setTime(Date.now());setError("");return;
      }
      const c=await config();setMode(c.mode);setLocked(c.locked);setCloud(c.cloud);setShared(!!c.phase);setMailReady(!!c.mailReady);setRows(c.phase?await combined(false,true):await list(c.mode));setTime(Date.now());setError("")}
    catch{if(staff)setRows([]);setError("暂时无法读取测试记录，请重试。")}
  },[staff,phase]);
  useEffect(()=>{const timer=setTimeout(refresh,0);window.addEventListener("focus",refresh);
    return ()=>{clearTimeout(timer);window.removeEventListener("focus",refresh)}},[refresh]);
  async function connect(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(connecting)return;
    const key=String(new FormData(e.currentTarget).get("access")||"");
    setConnecting(true);
    try{
      await unlock(key);
      if(!(await config()).cloud) throw Error("Session unavailable");
      location.reload();
    }catch{setError("未连接，请核对测试码及浏览器 Cookie 设置。");setConnecting(false)}
  }
  async function change(r:Inquiry,status:string){
    if(!mode)return;
    try{
      if(status==="delete"){
        if(staff)return;
        if(!confirm("删除这笔测试询盘及关联测试附件？"))return;
        await remove(mode,r.id);setDetail("");
      }else {
        if(staff&&r.phase)await phaseChange(r,{status});
        else if(staff)await staffChange(r.id,status);
        else await update(mode,r.id,{status});
        if(tab===3 && !["Quarantined","Spam"].includes(status)){
          setDetail("");
          setReviewNotice(reference(r)+" 已移出隔离审核，当前状态为「"+statusLabel(status)+"」。可在询盘明细中查看。");
        }
      }
      await refresh();
    }catch{setError("操作未完成，请刷新后核对。")}
  }
  async function manage(r:Inquiry,action:string){
    if(!staff||!r.phase)return;
    if(action==="trash"&&!confirm("将这笔测试记录移入回收站？预览记录最多保存 24 小时。"))return;
    if(action==="resend"&&!confirm("沿用该询盘编号模拟补发通知？不会实际发送邮件。"))return;
    try{
      await phaseChange(r,{action});await refresh();
      if(action==="trash"||action==="restore")setDetail("");
    }catch{setError("操作未完成，记录可能已更新，请刷新核对。")}
  }
  const trash=rows.filter(r=>r.trashed);
  const period=rows.filter(r=>!r.trashed&&Date.parse(r.date)>time-days*86400000);
  const valid=period.filter(r=>r.status==="Valid");
  const held=period.filter(r=>["Quarantined","Spam"].includes(r.status));
  const normal=period.filter(r=>r.status==="New"||r.status==="Valid");
  const analyzed=confirmedOnly?valid:normal;
  const visible=(tab===5?trash:tab===3?held:period).filter(r=>(!filter||filter===r.status)&&
    [r.name,r.email,r.country,r.company,r.product,reference(r)].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
  const item=visible.find(r=>r.id===detail);
  const groups=new Map<string,number>();
  for(const row of analyzed){
    const key=[row.first.channel,row.current.channel,row.feedback||"未反馈",evidence(row)][source];
    groups.set(key,(groups.get(key)||0)+1);
  }
  const formLink="/contact#pricing-request";
  const sections=staff&&phase?[...tabs,"回收站"]:tabs;
  function changeTab(i:number){setReviewNotice("");setTab(i);setDetail("");setSearch("");setFilter("")}
  return <section className="jr" lang="zh-CN">
    <div className="jr-wrap">
    {staff?<><header><div><small>JINLING　/　ADMIN PREVIEW</small><h1>询盘管理后台</h1></div><button type="button" className="jl-yellow" onClick={logout}>退出登录</button></header>
      <div className="jr-note">管理员 · 共享预览 · 仅显示近 24 小时的测试记录，通知仅模拟，不实际发信。</div>
      {signOutError&&<p role="alert">{signOutError}</p>}</>:<>
    <header><div><small>JINLING  /  TEST WORKSPACE</small><h1>询盘测试中心</h1></div>
      <a href={formLink} className="jl-yellow">测试提交 →</a></header>
    {locked&&<form className="jr-start" onSubmit={connect}>
      <h3>连接金凌云端测试库</h3>
      <p>输入本机保存的临时测试码，再从本页打开表单。授权在本浏览器有效 24 小时。仅使用虚构资料和无敏感内容的测试文件。</p>
      <div className="jr-filters"><input name="access" type="password" autoComplete="off" placeholder="临时测试码" aria-label="临时测试码" maxLength={40} required/>
      <button className="jl-yellow" disabled={connecting}>{connecting?"正在连接…":"连接测试库"}</button></div>
      {error&&<p role="alert">{error}</p>}
    </form>}
    <div className="jr-note">{cloud?"云端 D1 测试库已连接 · 这里仅显示本次会话。获授权的管理员可查阅近 24 小时的新测试记录。":locked?"请先连接测试库。":mode==="browser"?"浏览器演练 · 记录仅在当前标签页保存，附件只校验，不上传。":mode==="database"?"独立测试库 · 仅本次会话可见。":"连接测试环境中…"}
      {shared?" 新询盘通知仅做模拟，审核和恢复请使用管理员入口。":cloud&&mailReady?<><strong> 单次邮件联调已开启</strong> · 下一笔通过验证的正常询盘在附件全部上传后将自动通知 info@jinlingsteel.com。无附件或隔离的询盘不会发信。</>:cloud?" 当前没有可用的发信次数，已提交的通知状态请查看明细。":""}
      {" "}仅使用虚构资料及无敏感内容的附件，不计入正式报表。</div></>}
    <nav>{sections.map((t,i)=><button key={t} aria-pressed={tab===i} onClick={()=>changeTab(i)}>{t}</button>)}</nav>
    <div className="jr-head"><h2>{sections[tab]}</h2><div>{!staff&&<select aria-label="查看时段" value={days} onChange={e=>setDays(+e.target.value)}>{[7,30,90].map(d=><option value={d} key={d}>近 {d} 天</option>)}</select>}<button onClick={refresh}>刷新</button></div></div>
    {error&&!locked&&<div role="alert">{error}</div>}
    {tab===0&&<>
      <div className="jr-metrics">{[["新增询盘",normal.length],["已确认有效",valid.length],["有效询盘中有 AI 依据",valid.filter(r=>aiRecord(r)||isAI(r.feedback)).length],["待审核隔离",held.filter(r=>r.status==="Quarantined").length]].map(([k,v])=><div key={k}><span>{k}</span><strong>{v}</strong></div>)}</div>
      {!staff&&<div className="jr-start"><h3>测试入口</h3><p>选一个页面，点击黄色 Request 按钮，核对自动带入的产品、填写需求并提交。保存后可回到这里核对记录和通知邮件样式。</p>
        <div className="jr-links"><a href={formLink}>Contact Us ↗</a>{Object.entries(entries).map(([k,[name]])=><a key={k} href={productLink(k)}>{name} ↗</a>)}</div></div>}
      <h3>最近提交</h3></>}
    {tab===2?<div className="jr-start jr-analysis">
      <div className="jr-scope" role="group" aria-label="筛选询盘">
        {scopes.map((label,i)=><button type="button" key={label} aria-pressed={confirmedOnly===(i===1)} onClick={()=>setConfirmedOnly(i===1)}>
          {label}<span aria-hidden="true">{i===1?valid.length:normal.length}</span>
        </button>)}
      </div>
      <p>{confirmedOnly?"只统计在「询盘明细」中标为「有效」的询盘。":"统计待处理和有效询盘。疑似重复、已重复、隔离中及垃圾询盘均不计入。"}</p>
      <div className="jr-filters" role="group" aria-label="来源维度">{sourceViews.map((x,i)=><button key={x} onClick={()=>setSource(i)} aria-pressed={source===i}>{x}</button>)}</div>
      <div aria-live="polite">
        <h3>{sourceViews[source]} · {analyzed.length} 条</h3>
        {[...groups].sort((a,b)=>b[1]-a[1]).map(([key,value])=><div className="jr-bar" key={key}><span>{key}</span><div><i style={{width:100*value/analyzed.length+"%"}}/></div><strong>{value}</strong></div>)}
        {!analyzed.length&&<p>{confirmedOnly?"当前时段没有已确认有效的询盘。可在「询盘明细」中点开编号，将处理状态改为「有效」。":"当前时段没有待处理或有效的询盘。"}</p>}
      </div>
      <p className="jr-source-help">{["首次可记录的访问来源。直接打开链接或缺少来源信息时，显示 Direct / Unknown。","提交询盘时的访问来源，可能与首次来源不同。Google 自然搜索也可能包含 AI 搜索点击。","来自提交成功后的自愿回答，与系统记录分开统计。","对照系统记录和客户自报。没有明确 AI 依据时，仍可能有 AI 搜索参与。"][source]}</p>
    </div>:<>
    {tab!==0&&<div className="jr-filters"><input type="search" placeholder="搜索编号、姓名、邮箱、产品或国家" value={search} onChange={e=>setSearch(e.target.value)} aria-label="搜索询盘"/>
      <select value={filter} onChange={e=>setFilter(e.target.value)} aria-label="询盘状态"><option value="">全部状态</option>{statuses.filter(s=>tab!==3||["Quarantined","Spam"].includes(s)).map(s=><option key={s} value={s}>{statusLabel(s)}</option>)}</select>
      {tab===4&&<button className="jl-yellow" disabled={!visible.length} onClick={()=>csv(visible)}>导出 {visible.length} 条 CSV</button>}</div>}
    {tab===3&&<>
      <div className="jr-test-note"><p>留言含 4 个或更多 HTTP 或 HTTPS 链接时会进入隔离，不发送邮件。{shared?"请使用管理员入口核对和恢复。":"点开编号可恢复为「待处理」或标为「垃圾」。"}</p>
        {!staff&&!locked&&mode&&<a href="/contact?preview=quarantine#pricing-request">填写隔离测试表单 →</a>}
      </div>
      {reviewNotice&&<p role="status" className="jr-note">{reviewNotice}</p>}
    </>}
    <div className="jr-table"><table><thead><tr><th>测试编号</th><th>客户 / 国家</th><th>产品</th><th>首次来源</th><th>附件</th><th>状态</th>{phase&&<th>邮件通知</th>}</tr></thead>
    <tbody>{(tab===0?visible.slice(0,5):visible).map(r=><tr key={r.id}>
      <td><button className="jl-text" onClick={()=>{setDetail(r.id);requestAnimationFrame(()=>document.getElementById("inquiry-detail")?.scrollIntoView({block:"center"}))}}>{reference(r)}</button></td><td>{r.name} / {r.country}</td><td>{r.product||"—"}</td><td>{r.first.channel}</td><td>{r.files.filter(f=>f.received).length}/{r.files.length}</td><td>{statusLabel(r.status)}</td>{phase&&<td>{mailStatus(r)}</td>}
    </tr>)}</tbody></table></div>
    {!visible.length&&<p className="jr-empty">{tab===3&&!filter&&!search?"当前时段没有隔离或垃圾询盘。":"暂无符合条件的测试记录。"}</p>}
    {item&&<div className="jr-start" id="inquiry-detail"><h3>{reference(item)} · {dateText(item.date)}</h3>
      <div className="jr-filters">{!item.trashed&&(!item.phase||staff)&&<select aria-label="修改处理状态" value={item.status} onChange={e=>change(item,e.target.value)}>{statuses.map(s=><option key={s} value={s}>{statusLabel(s)}</option>)}</select>}
        {item.phase&&staff&&(item.trashed?<button onClick={()=>manage(item,"restore")}>恢复记录</button>:<>
          {!item.checked&&<button onClick={()=>manage(item,"review")}>标记已核对</button>}
          {["failed","check","cancelled","simulation"].includes(item.mail||"")&&!["Quarantined","Spam","Duplicate"].includes(item.status)&&<button onClick={()=>manage(item,"resend")}>模拟补发</button>}
          <button onClick={()=>manage(item,"trash")}>移入回收站</button></>)}
        {!item.phase&&!staff&&<button onClick={()=>change(item,"delete")}>删除测试记录</button>}<button onClick={()=>setDetail("")}>收起</button></div>
      <small>邮件通知 · {mailStatus(item)}{item.phase&&staff&&("　"+(item.checked?"已核对":"待核对")+(item.reviewDue?" · 到期需复核":""))}</small>
      {["Quarantined","Spam"].includes(item.status)&&<p className="jr-note">{(item.message.match(/https?:\/\//gi)||[]).length>=4?"留言匹配了至少 4 个网址。":"此记录已标为隔离或垃圾。"} 不计入来源分析。{item.phase?"恢复时仅模拟文字通知，隔离文件不会转发。":"恢复状态不会补发通知。"}</p>}
      <h3>{mailSubject(item)}</h3>
      {!staff&&!item.files.some(f=>f.expired||f.held)&&mode==="database"&&!["Quarantined","Spam"].includes(item.status)&&<button type="button" className="jl-text" onClick={()=>saveSample(item).catch(()=>setError("邮件样稿生成失败，请核对附件是否可读。"))}>下载邮件样稿（含已收到的附件，不发信）</button>}
      <p style={{whiteSpace:"pre-wrap"}}>{item.message}</p>
      <p>{[item.name,item.email,item.company,item.whatsapp].filter(Boolean).join(" · ")}</p>
      <p>国家 / 地区 · {item.country}　产品 · {item.product||"未填写"}　附件 · {item.files.filter(f=>f.received).length}/{item.files.length}</p>
      {item.files.map((f,i)=><p key={f.name+f.size}>{f.name} · {f.size.toLocaleString()} B · {f.expired?"已清理":f.held?"已隔离":f.received?mode==="browser"?"已本地校验":"已保存到测试库":"未收到"}
        {f.received&&!f.expired&&!f.held&&!item.trashed&&mode==="database"&&!["Spam","Quarantined"].includes(item.status)&&
          <button type="button" className="jl-text" onClick={()=>downloadAttachment(item.id,i,f.name,staff,item.phase).catch(()=>setError("无法读取测试附件，请刷新后重试。"))}>下载核对</button>}</p>)}
      <hr/><p>内部来源信息 · {item.entry} · {item.intent}</p>
      <p>Cookie 选择 {item.consent}　首次 {item.first.channel} {item.first.page}　提交时 {item.current.channel}　客户自报 {item.feedback||"未回答"}　{evidence(item)}</p></div>}</>}
    </div></section>;
}
