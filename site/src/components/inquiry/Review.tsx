"use client";
import { useEffect, useState } from "react";
import { config, downloadAttachment, unlock, idLabel, isAI, list, remove, statuses, update, type Inquiry, type Mode } from "./preview";
import entries from "./entries.json";
import { mailSubject, saveSample } from "./sample";
import "./review.css";

const tabs=["数据总览","询盘明细","来源分析","隔离审核","数据导出"];
const names=["待处理","有效","疑似重复","已重复","隔离中","垃圾"];
function statusLabel(s:string){return names[statuses.indexOf(s)]||s}
function mailStatus(r:Inquiry){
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
    ...rows.map(r=>[idLabel(r.id),dateText(r.date),statusLabel(r.status),r.product,r.name,r.email,r.country,r.company,r.whatsapp,r.message,r.intent,r.entry,...channels(r),r.feedback,evidence(r),r.first.page,r.consent,String(r.files.length)])];
  const safe=(s:string)=>'"'+(/^[\s]*[=+@-]/.test(s)?"'":"")+s.replaceAll('"','""')+'"';
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["\ufeff"+cells.map(x=>x.map(safe).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8;"}));
  a.download="Jinling-Test-Inquiries.csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
const productLink=(slug:string)=>"/"+(slug.startsWith("stainless-steel-")?slug.endsWith("-finish")?"surfaces":"products":"solutions/capabilities")+"/"+slug;
export function Review(){
  const [rows,setRows]=useState<Inquiry[]>([]);
  const [mode,setMode]=useState<Mode>();
  const [locked,setLocked]=useState(false);
  const [cloud,setCloud]=useState(false);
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
  async function refresh(){
    try{const c=await config();setMode(c.mode);setLocked(c.locked);setCloud(c.cloud);setMailReady(!!c.mailReady);setRows(await list(c.mode));setTime(Date.now());setError("")}
    catch{setError("暂时无法读取测试记录，请重试。")}
  }
  useEffect(()=>{const timer=setTimeout(refresh,0);window.addEventListener("focus",refresh);
    return ()=>{clearTimeout(timer);window.removeEventListener("focus",refresh)}},[]);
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
        if(!confirm("删除这笔测试询盘及关联测试附件？"))return;
        await remove(mode,r.id);setDetail("");
      }else {
        await update(mode,r.id,{status});
        if(tab===3 && !["Quarantined","Spam"].includes(status)){
          setDetail("");
          setReviewNotice(idLabel(r.id)+" 已移出隔离审核，当前状态为「"+statusLabel(status)+"」。可在询盘明细中查看。");
        }
      }
      await refresh();
    }catch{setError("操作未完成，请刷新后核对。")}
  }
  const period=rows.filter(r=>Date.parse(r.date)>time-days*86400000);
  const valid=period.filter(r=>r.status==="Valid");
  const held=period.filter(r=>["Quarantined","Spam"].includes(r.status));
  const normal=period.filter(r=>r.status==="New"||r.status==="Valid");
  const analyzed=confirmedOnly?valid:normal;
  const visible=(tab===3?held:period).filter(r=>(!filter||filter===r.status)&&
    [r.name,r.email,r.country,r.company,r.product,idLabel(r.id)].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
  const item=visible.find(r=>r.id===detail);
  const groups=new Map<string,number>();
  for(const row of analyzed){
    const key=[row.first.channel,row.current.channel,row.feedback||"未反馈",evidence(row)][source];
    groups.set(key,(groups.get(key)||0)+1);
  }
  const formLink="/contact#pricing-request";
  function changeTab(i:number){setReviewNotice("");setTab(i);setDetail("");setSearch("");setFilter("")}
  return <section className="jr" lang="zh-CN">
    <div className="jr-wrap">
    <header><div><small>JINLING  /  TEST WORKSPACE</small><h1>询盘测试中心</h1></div>
      <a href={formLink} className="jl-yellow">测试提交 →</a></header>
    {locked&&<form className="jr-start" onSubmit={connect}>
      <h3>连接金凌云端测试库</h3>
      <p>输入本机保存的临时测试码，再从本页打开表单。授权在本浏览器有效 24 小时。仅使用虚构资料和无敏感内容的测试文件。</p>
      <div className="jr-filters"><input name="access" type="password" autoComplete="off" placeholder="临时测试码" aria-label="临时测试码" maxLength={40} required/>
      <button className="jl-yellow" disabled={connecting}>{connecting?"正在连接…":"连接测试库"}</button></div>
      {error&&<p role="alert">{error}</p>}
    </form>}
    <div className="jr-note">{cloud?"云端 D1 测试库已连接 · 仅本浏览器授权会话可见。":locked?"请先连接测试库。":mode==="browser"?"浏览器演练 · 记录仅在当前标签页保存，附件只校验，不上传。":mode==="database"?"独立测试库 · 仅本次会话可见。":"连接测试环境中…"}
      {cloud&&mailReady?<><strong> 单次邮件联调已开启</strong> · 下一笔通过验证的正常询盘在附件全部上传后将自动通知 info@jinlingsteel.com。无附件或隔离的询盘不会发信。</>:cloud?" 当前没有可用的发信次数，已提交的通知状态请查看明细。":""}
      {" "}仅使用虚构资料及无敏感内容的附件，不计入正式报表。</div>
    <nav>{tabs.map((t,i)=><button key={t} aria-pressed={tab===i} onClick={()=>changeTab(i)}>{t}</button>)}</nav>
    <div className="jr-head"><h2>{tabs[tab]}</h2><div><select aria-label="查看时段" value={days} onChange={e=>setDays(+e.target.value)}>{[7,30,90].map(d=><option value={d} key={d}>近 {d} 天</option>)}</select><button onClick={refresh}>刷新</button></div></div>
    {error&&!locked&&<div role="alert">{error}</div>}
    {tab===0&&<>
      <div className="jr-metrics">{[["新增询盘",normal.length],["已确认有效",valid.length],["有效询盘中有 AI 依据",valid.filter(r=>aiRecord(r)||isAI(r.feedback)).length],["待审核隔离",held.filter(r=>r.status==="Quarantined").length]].map(([k,v])=><div key={k}><span>{k}</span><strong>{v}</strong></div>)}</div>
      <div className="jr-start"><h3>测试入口</h3><p>选一个页面，点击黄色 Request 按钮，核对自动带入的产品、填写需求并提交。保存后可回到这里核对记录和通知邮件样式。</p>
        <div className="jr-links"><a href={formLink}>Contact Us ↗</a>{Object.entries(entries).map(([k,[name]])=><a key={k} href={productLink(k)}>{name} ↗</a>)}</div></div>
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
      <div className="jr-test-note"><p>留言含 4 个或更多 HTTP 或 HTTPS 链接时会进入隔离，不发送邮件。点开编号可恢复为「待处理」或标为「垃圾」。</p>
        {!locked&&mode&&<a href="/contact?preview=quarantine#pricing-request">填写隔离测试表单 →</a>}
      </div>
      {reviewNotice&&<p role="status" className="jr-note">{reviewNotice}</p>}
    </>}
    <div className="jr-table"><table><thead><tr><th>测试编号</th><th>客户 / 国家</th><th>产品</th><th>首次来源</th><th>附件</th><th>状态</th></tr></thead>
    <tbody>{(tab===0?visible.slice(0,5):visible).map(r=><tr key={r.id}>
      <td><button className="jl-text" onClick={()=>{setDetail(r.id);requestAnimationFrame(()=>document.getElementById("inquiry-detail")?.scrollIntoView({block:"center"}))}}>{idLabel(r.id)}</button></td><td>{r.name} / {r.country}</td><td>{r.product||"—"}</td><td>{r.first.channel}</td><td>{r.files.filter(f=>f.received).length}/{r.files.length}</td><td>{statusLabel(r.status)}</td>
    </tr>)}</tbody></table></div>
    {!visible.length&&<p className="jr-empty">{tab===3&&!filter&&!search?"当前时段没有隔离或垃圾询盘。":"暂无符合条件的测试记录。"}</p>}
    {item&&<div className="jr-start" id="inquiry-detail"><h3>{idLabel(item.id)} · {dateText(item.date)}</h3>
      <div className="jr-filters"><select aria-label="修改处理状态" value={item.status} onChange={e=>change(item,e.target.value)}>{statuses.map(s=><option key={s} value={s}>{statusLabel(s)}</option>)}</select>
        <button onClick={()=>change(item,"delete")}>删除测试记录</button><button onClick={()=>setDetail("")}>收起</button></div>
      <small>邮件通知 · {mailStatus(item)}</small>
      {["Quarantined","Spam"].includes(item.status)&&<p className="jr-note">{(item.message.match(/https?:\/\//gi)||[]).length>=4?"留言匹配了至少 4 个网址。":"此记录已标为隔离或垃圾。"} 不计入来源分析，恢复状态不会补发通知。</p>}
      <h3>{mailSubject(item)}</h3>
      {mode==="database"&&!["Quarantined","Spam"].includes(item.status)&&<button type="button" className="jl-text" onClick={()=>saveSample(item).catch(()=>setError("邮件样稿生成失败，请核对附件是否可读。"))}>下载邮件样稿（含已收到的附件，不发信）</button>}
      <p style={{whiteSpace:"pre-wrap"}}>{item.message}</p>
      <p>{[item.name,item.email,item.company,item.whatsapp].filter(Boolean).join(" · ")}</p>
      <p>国家 / 地区 · {item.country}　产品 · {item.product||"未填写"}　附件 · {item.files.filter(f=>f.received).length}/{item.files.length}</p>
      {item.files.map((f,i)=><p key={f.name+f.size}>{f.name} · {f.size.toLocaleString()} B · {f.received?mode==="browser"?"已本地校验":"已保存到测试库":"未收到"}
        {f.received&&mode==="database"&&!["Spam","Quarantined"].includes(item.status)&&
          <button type="button" className="jl-text" onClick={()=>downloadAttachment(item.id,i,f.name).catch(()=>setError("无法读取测试附件，请刷新后重试。"))}>下载核对</button>}</p>)}
      <hr/><p>内部来源信息 · {item.entry} · {item.intent}</p>
      <p>Cookie 选择 {item.consent}　首次 {item.first.channel} {item.first.page}　提交时 {item.current.channel}　客户自报 {item.feedback||"未回答"}　{evidence(item)}</p></div>}</>}
    </div></section>;
}
