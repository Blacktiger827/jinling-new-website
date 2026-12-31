"use client";
import {useRef,useState} from "react";
import {choices,addManual,isAI,type Inquiry} from "./preview";
import {pageType,previewEvents} from "./events";
const known=(s:string)=>!!s&&!["Direct / Unknown","Not tracked","Not sure","Other","Other campaign","Other referral"].includes(s);
const channels=(r:Inquiry)=>[r.first.channel,r.current.channel];
export const aiRecord=(r:Inquiry)=>channels(r).some(isAI);
export const evidence=(r:Inquiry)=>aiRecord(r)?isAI(r.feedback)?"系统与自报均提到 AI":"系统识别 AI":isAI(r.feedback)?"仅自报 AI":"无明确 AI 依据";
export const identified=(r:Inquiry)=>channels(r).some(known)||known(r.feedback);
export function missingReason(r:Inquiry){
  if(r.via&&!r.waRef)return "线下补录，无访问记录";
  if(r.consent==="essential")return "仅必要 Cookie";
  if(r.consent!=="all")return "未选择追踪";
  if(r.diagnostic==="storage")return "浏览器存储不可用";
  if(channels(r).includes("Not tracked"))return "访问记录缺失";
  if(!channels(r).some(known))return "直接访问或具体来源不明";
  return "已识别访问来源";
}
export function compare(r:Inquiry){
  const first=r.first.channel;
  if(!known(r.feedback))return "无明确自报";
  if(!known(first))return "仅有客户说明";
  if(first.startsWith("Google Organic")&&r.feedback.startsWith("Google AI"))return "可能来自 Google AI，系统无法细分";
  if(first.startsWith("Google")&&r.feedback.startsWith("Google"))return "均提到 Google";
  if(isAI(first)&&isAI(r.feedback)){
    if(r.feedback.startsWith("Gemini,")&&!first.startsWith("Google AI")&&!first.startsWith("ChatGPT"))return "均提到 AI";
    return first.startsWith(r.feedback)?"均提到 AI":"AI 平台不同，待核对";
  }
  return "与首次来源不同，待核对";
}
export const via=(r:Inquiry)=>r.via||"站内表单";
const signal=(s?:string)=>({referrer:"引荐域名",utm:"UTM 标记",ad:"广告标记",googsrc:"Google AI 英国标记",none:"无来源标记"}[s||""]||"—");
export const sourceColumns=(r:Inquiry)=>[via(r),r.waRef||"",signal(r.first.signal),r.first.referrer||"",signal(r.current.signal),r.current.referrer||"",
  missingReason(r),compare(r),identified(r)?"是":"否",pageType(r.first.page),r.clickedAt||""];
export const sourceHeaders=["接收渠道","WhatsApp 参考号","首次识别依据","首次引荐分类","本次识别依据","本次引荐分类","系统来源状态","来源核对","综合可识别","首访内容类型","WhatsApp 点击时间 UTC"];
export function SourceReport({normal,valid,confirmedOnly,onScope,exportRows}:{normal:Inquiry[];valid:Inquiry[];confirmedOnly:boolean;onScope:(b:boolean)=>void;exportRows:(r:Inquiry[])=>void}){
  const [dimension,setDimension]=useState(0),[kind,setKind]=useState(""),[channel,setChannel]=useState(""),[selected,setSelected]=useState("");
  const match=(r:Inquiry)=>(!kind||pageType(r.first.page)===kind)&&(!channel||via(r)===channel);
  const base=normal.filter(match),yes=valid.filter(match),rows=confirmedOnly?yes:base;
  const metric=(n:number,total=rows.length)=>total?Math.round(n*100/total)+"%":"—";
  const dimensionNames=["首次来源","提交时来源","客户自报","AI 来源核对","首次 → 提交","首访页面","询盘入口","来源完整度"];
  const key=(r:Inquiry)=>[r.first.channel,r.current.channel,r.feedback||"未反馈",evidence(r),r.first.channel+" → "+r.current.channel,r.first.page||"未记录",r.entry,missingReason(r)][dimension];
  const groups=new Map<string,number>();
  for(const r of rows)groups.set(key(r),(groups.get(key(r))||0)+1);
  const subset=selected?rows.filter(r=>key(r)===selected):rows;
  const ai=rows.filter(r=>aiRecord(r)||isAI(r.feedback)).length;
  const uncertain=rows.filter(r=>compare(r).includes("待核对")).length;
  const errors=rows.filter(r=>r.consent==="all"&&channels(r).includes("Not tracked")).length;
  return <div className="jr-start jr-analysis">
    <div className="jr-scope" role="group" aria-label="筛选询盘">
      {["全部正常询盘","已确认有效询盘"].map((name,i)=><button key={name} onClick={()=>{onScope(!!i);setSelected("")}} aria-pressed={confirmedOnly===!!i}>{name}<span aria-hidden="true">{i?yes.length:base.length}</span></button>)}
    </div>
    <p>{confirmedOnly?"仅统计标为有效的询盘。":"统计待处理及有效询盘，排除疑似重复、已重复、隔离、垃圾和回收站记录。"}</p>
    <div className="jr-selects">
      <label>接收渠道<select value={channel} onChange={e=>{setChannel(e.target.value);setSelected("")}}><option value="">全部渠道</option>
        <option>站内表单</option><option value="Email">直接邮件</option><option>WhatsApp</option></select></label>
      <label>首访内容<select value={kind} onChange={e=>{setKind(e.target.value);setSelected("")}}><option value="">全部内容</option>
        {["Blog","市场报告","产品相关","解决方案","首页","Contact Us","其他页面","未记录"].map(k=><option key={k}>{k}</option>)}</select></label>
    </div>
    <div className="jr-metrics jr-breakdown">{[["已确认有效 / 正常",yes.length+" / "+base.length],["有效率",metric(yes.length,base.length)],["有 AI 依据",ai+" / "+rows.length],["综合来源识别率",metric(rows.filter(identified).length)]].map(([label,n])=><div key={label}>{label}<strong>{n}</strong></div>)}</div>
    <p>综合识别率按首次、本次或客户自报中至少一项有明确来源的询盘计算，每笔只计一次。日期和筛选条件相同的有效率以全部正常询盘为分母。</p>
    {!!(uncertain||errors)&&<p className="jr-test-note">来源待核对 {uncertain} 条 · 已同意但记录缺失 {errors} 条。请对照明细，不自动改写来源。</p>}
    <div className="jr-filters" role="group" aria-label="来源维度">{dimensionNames.map((x,i)=><button key={x} onClick={()=>{setDimension(i);setSelected("")}} aria-pressed={dimension===i}>{x}</button>)}</div>
    <div aria-live="polite">
      <h3>{dimensionNames[dimension]} · {rows.length} 条</h3>
      {[...groups].sort((a,b)=>b[1]-a[1]).map(([label,n])=><button type="button" className="jr-bar" key={label} aria-pressed={selected===label} onClick={()=>setSelected(selected===label?"":label)}>
        <span>{label}</span><span className="jr-track"><i style={{width:100*n/rows.length+"%"}}/></span><strong>{n}</strong></button>)}
      {!rows.length&&<p>{confirmedOnly?"当前时段没有已确认有效的询盘。":"当前时段没有待处理或有效的询盘。"}</p>}
    </div>
    <p className="jr-source-help">Google Organic 可能包含 AI 搜索。Google AI (UK) 仅代表带有英国专用标记的访问。UTM 来自链接标记。Direct / Unknown 不算 AI。客户自报单独保留。</p>
    {!!rows.length&&<div className="jr-head"><span>点击上方来源查看对应询盘</span><button disabled={!subset.length} onClick={()=>exportRows(subset)}>导出当前分析（{subset.length} 条）</button></div>}
    {selected&&<div className="jr-drill">{subset.map(r=><div key={r.id}><strong>{r.reference||r.id.slice(0,8)} · {via(r)} · {r.product||"未填产品"}</strong>
      <p>{r.first.channel} → {r.current.channel} · 自报 {r.feedback||"未回答"} · {compare(r)}<br/>{r.first.page||"未记录首访页"} → {r.entry}</p></div>)}</div>}
  </div>;
}
export function ManualEntry({refresh}:{refresh:()=>Promise<void>}){
  const [medium,setMedium]=useState("Email"),[note,setNote]=useState(""),[busy,setBusy]=useState(false);
  const id=useRef("");
  async function save(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();if(busy)return;
    const f=e.currentTarget;
    if(!id.current)id.current=crypto.randomUUID();
    setBusy(true);
    try{
      await addManual({...Object.fromEntries(new FormData(f)),id:id.current});
      f.reset();id.current="";setNote("已保存为待处理。未发送邮件。");await refresh();
    }catch{setNote("未能确认保存。请先刷新核对记录和参考号，已经关联的号码不能再次使用。")}
    finally{setBusy(false)}
  }
  return <details className="jr-start"><summary>补录已收到的邮件或 WhatsApp 询盘</summary>
    <p>仅供演练。用虚构资料填写，客户没有明确说明来源时保留未知。点击 WhatsApp 本身不计询盘。</p>
    <form method="post" onSubmit={save} onChange={()=>{setNote("");id.current=""}}><fieldset disabled={busy} className="jr-selects">
      <label>接收渠道<select name="via" value={medium} onChange={e=>setMedium(e.target.value)}><option value="Email">直接邮件</option><option>WhatsApp</option></select></label>
      {medium==="WhatsApp"&&<label>消息参考号（可选）<input name="waRef" placeholder="JL-WA-…" pattern="JL-WA-[A-Fa-f0-9]{12}" maxLength={18}/></label>}
      <label>国家或地区<input name="country" maxLength={150}/></label><label>产品<input name="product" maxLength={150}/></label>
      <label>客户代称<input name="name" maxLength={150}/></label>
      <label>客户自报<select name="feedback"><option value="">未说明</option>{choices.map(s=><option key={s}>{s}</option>)}</select></label>
      <label>需求摘要 *<input name="message" required maxLength={500}/></label><button className="jl-yellow" type="submit">保存补录</button>
    </fieldset></form><p role="status">{note}</p></details>;
}
export function EventPreview(){
  const [hits]=useState(()=>previewEvents());
  return <details className="jr-start"><summary>GA4 事件演练 · 本标签页 {hits.length} 条</summary>
    <p>仅显示同意后在这个标签页产生的最近 50 条模拟事件。预览不会写入正式 GA4。点击不代表询盘，generate_lead 表示新的正常表单已保存。</p>
    {[...hits].reverse().map(({name,at,params},i)=><div className="jr-event" key={i}>{new Date(at).toLocaleTimeString("zh-CN")} · <b>{name}</b> · {params.entry_type} · {params.visit_source_group} {params.error_type}</div>)}</details>;
}
