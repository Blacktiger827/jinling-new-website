"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { BasicAnalytics } from "@/components/analytics/BasicAnalytics";
import { ClarityAnalytics } from "@/components/analytics/ClarityAnalytics";
import entries from "./entries.json";
import { hit,receiptHit,whatsApp } from "./events";
import { clearTracking,pref } from "./sources";
import { attribution, choices, config, email, fileOK, idLabel, list, maxBytes, readConsent,
  receiptFor, recordVisit, setPreference, submit, update, upload, type Config, type Inquiry } from "./preview";

const lookup: Record<string,string[]> = entries;
const intents=["Get a Quote","Samples","Technical Help"];
const uploadHint="Up to 3 files, 10 MB total. Excel (.xlsx), PDF, JPG or PNG.";
const fields=[
  ["name","Name","name"],["email","Email","email"],["country","Country / Region","country-name"],
  ["product","Product","off"],["company","Company Name","organization"],["whatsapp","WhatsApp","tel"]
] as const;
type Widget = {render:(node:HTMLElement,config:Record<string,unknown>)=>string; remove:(key:string)=>void;reset:(key:string)=>void};
declare global {interface Window {turnstile?:Widget}}
let settings:Promise<Config>|undefined;
function getSettings(){return settings??=config().catch(e=>{settings=undefined;throw e})}

export function Challenge({sitekey,onToken,action="inquiry"}:{sitekey:string;action?:"inquiry"|"staff_login";onToken:(value:string)=>void}){
  const container=useRef<HTMLDivElement>(null);
  const [error,showError]=useState(false);
  const [cycle,retry]=useState(0);
  useEffect(()=>{
    let widget:string|undefined, cancelled=false;
    const node=container.current;
    const script=document.createElement("script");
    function render(){
      if(!cancelled && node && window.turnstile){
        widget=window.turnstile.render(node,{sitekey,action,appearance:"interaction-only",
          retry:"never","refresh-expired":"auto",callback:(token:string)=>{onToken(token);showError(false)},
          "expired-callback":()=>onToken(""),"error-callback":()=>{onToken("");showError(true)}});
      }
    }
    if(window.turnstile)render();
    else{
      script.src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.onload=render;script.onerror=()=>showError(true);document.head.appendChild(script);
    }
    return ()=>{cancelled=true;if(widget)window.turnstile?.remove(widget);script.remove()};
  },[sitekey,onToken,cycle,action]);
  useEffect(()=>{
    if(!error || cycle!==0)return;
    const timer=setTimeout(()=>{showError(false);retry(1)},2500);
    return ()=>clearTimeout(timer);
  },[error,cycle]);
  return <><div ref={container}/>{error&&action==="staff_login"?<p role="alert">安全验证未完成，请刷新后重试。</p>:error&&<p role="alert">We couldn’t complete the security check. <button type="button" className="jl-text" onClick={()=>{showError(false);retry(n=>n+1)}}>Try again</button> or email <a href={"mailto:"+email}>{email}</a>.</p>}</>;
}
function Form({path,inline=false,entry="Request",active=true}:{path:string;inline?:boolean;entry?:string;active?:boolean}){
  const slug=path.split("/").pop()||"";
  const [product="",prompt="Tell us about the material, dimensions and quantity you need."]=lookup[slug]||[];
  const support=path.startsWith("/solutions/capabilities/");
  const title=inline||entry==="Floating email"?"Send an Inquiry":support?
    (slug==="surface-finish-capability"?"Request Finishing Support":"Request Processing Support"):"Request a Quote";
  const [intent,setIntent]=useState(support?intents[2]:intents[0]);
  const [options,setOptions]=useState<Config & {isolationTest?:boolean}>();
  const [files,setFiles]=useState<File[]>([]);
  const [problem,setProblem]=useState("");
  const [fileError,setFileError]=useState("");
  const [progress,setProgress]=useState("");
  const [receipt,setReceipt]=useState<Inquiry>();
  const [token,setToken]=useState("");
  const [challenge,setChallenge]=useState(0);
  const [feedback,setFeedback]=useState("");
  const [done,setDone]=useState(false);
  const [copied,setCopied]=useState(false);
  const lock=useRef(false);
  const pending=useRef<Inquiry|null>(null);
  const form=useRef<HTMLFormElement>(null);
  const started=useRef(false),opened=useRef(false);
  function startInput(){
    if(!started.current&&readConsent()==="all"){
      started.current=true;
      if(inline&&!opened.current){hit("inquiry_form_open",entry);opened.current=true}
      hit("inquiry_form_start",entry);
    }
  }
  useEffect(()=>{
    if(!inline||!form.current)return;
    const observer=new IntersectionObserver(([e])=>{
      if(e.isIntersecting&&!opened.current&&readConsent()==="all"){
        hit("inquiry_form_open","Contact Us");opened.current=true;
      }
    });
    const node=form.current;
    const accepted=()=>{if(!opened.current&&readConsent()==="all"){hit("inquiry_form_open","Contact Us");opened.current=true}};
    node.addEventListener("jl-consented",accepted);
    observer.observe(node);
    return ()=>{observer.disconnect();node.removeEventListener("jl-consented",accepted)};
  },[inline]);
  const isolationTest=useRef(false);
  const message=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!active)return;
    const load=()=>getSettings().then(c=>setOptions(isolationTest.current?{...c,mailReady:false,isolationTest:true}:c)).catch(()=>setProblem("The form is temporarily unavailable. Your details are still here."));
    void load();
    function refresh(){settings=undefined;void load()}
    window.addEventListener("pageshow",refresh);
    return ()=>window.removeEventListener("pageshow",refresh);
  },[active]);
  useEffect(()=>{
    if(!inline)return;
    if(new URLSearchParams(location.search).get("preview")==="quarantine" &&
       /^(localhost|127\.0\.0\.1|[a-z0-9-]+\.jinling-new-website\.pages\.dev)$/.test(location.hostname)){
      isolationTest.current=true;
      const example={name:"Test Buyer",email:"quarantine@example.com",country:"Brazil",product:"Stainless Steel Coil",
        message:"[TEST] Quarantine check only.\nhttps://example.com/1\nhttps://example.com/2\nhttps://example.com/3\nhttps://example.com/4"};
      for(const [name,value] of Object.entries(example)){
        const input=form.current?.elements.namedItem(name);
        if((input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement)&&!input.value)input.value=value;
      }
    }
    const change=()=>{
      const hash=location.hash;
      if(hash==="#technical-review")setIntent(intents[2]);
      else if(["#sample-request","#documentation-samples"].includes(hash))setIntent(intents[1]);
      else if(hash==="#pricing-request")setIntent(intents[0]);
    };
    change();window.addEventListener("hashchange",change);
    return ()=>window.removeEventListener("hashchange",change);
  },[inline]);
  const mode=options?.mode;
  const busy=!!progress;
  const total=files.reduce((a,f)=>a+f.size,0);
  const held=receipt?.status==="Quarantined"||receipt?.status==="Spam";
  const missing=receipt?.files.some(f=>!f.received);
  async function addFiles(picked:File[]){
    if(lock.current)return;
    lock.current=true;setProgress("Checking files…");
    const next=[...files],errors:string[]=[];
    try{
      for(const f of picked){
        if(next.length>=3 || next.reduce((n,x)=>n+x.size,0)+f.size>maxBytes){errors.push("Limit reached. "+uploadHint);break}
        if(f.name.length>180||!f.size||!await fileOK(f)){errors.push("Choose a valid .xlsx, PDF, JPG or PNG file.");continue}
        if(!next.some(x=>x.name===f.name&&x.size===f.size))next.push(f);
      }
      pending.current=null;setFiles(next);setFileError(errors.join(" "));
    }catch{setFileError("This file could not be read. Choose it again.")}
    finally{lock.current=false;setProgress("")}
  }
  const awaitingMail=!receipt?.phase&&(receipt?.mail==="sending" || (receipt?.mail==="waiting" && !missing));
  useEffect(()=>{
    if(!receipt || !awaitingMail || mode!=="database")return;
    let cancelled=false;
    let timer:ReturnType<typeof setTimeout>;
    const id=receipt.id;
    async function refreshMail(tries:number){
      if(cancelled)return;
      try{
        const row=(await list("database")).find(r=>r.id===id);
        if(cancelled)return;
        if(row && row.mail!=="waiting" && row.mail!=="sending"){
          setReceipt(row);
          settings=undefined;
          void getSettings().then(setOptions).catch(()=>{});
          return;
        }
      }catch{ /* The inquiry is safe. Keep checking the notification separately. */ }
      if(cancelled)return;
      if(tries<13)timer=setTimeout(()=>void refreshMail(tries+1),2300);
      else setReceipt(r=>r?.id===id?{...r,mail:"check"}:r);
    }
    timer=setTimeout(()=>void refreshMail(0),900);
    return ()=>{cancelled=true;clearTimeout(timer)};
  },[receipt,awaitingMail,mode]);
  async function sendFiles(row:Inquiry,settings:Config){
    if((row.status==="Quarantined"&&!settings.phase)||row.status==="Spam"){setFiles([]);return;}
    const next={...row,files:row.files.map(f=>({...f}))};
    for(const [i,file] of files.entries()){
      if(next.files[i]?.received)continue;
      setProgress((settings.mode==="browser"?"Checking":"Uploading")+" file "+(i+1)+" of "+files.length+"…");
      for(let attempt=0;attempt<2;attempt++){
        try{
          if(attempt===1 && (await receiptFor(settings,row.id))?.files[i]?.received) {
            next.files[i].received=true;break;
          }
          await upload(settings.mode,row.id,i,file,settings.phase);next.files[i].received=true;break;
        }catch{if(!navigator.onLine)break;}
      }
    }
    setReceipt(next);
    if(next.files.every(f=>f.received))setFiles([]);else hit("inquiry_upload_error",entry,"upload");
  }
  async function accept(row:Inquiry,settings:Config){
    receiptHit(row,entry);
    pending.current=null;setProblem("");setReceipt(row);
    requestAnimationFrame(()=>{
      message.current?.focus({preventScroll:true});
      if(inline)message.current?.scrollIntoView({block:"center"});
      else {const d=message.current?.closest("dialog");if(d)d.scrollTop=0}
    });
    await sendFiles(row,settings);
  }
  async function checkReceipt(){
    if(lock.current||!pending.current||!options)return;
    lock.current=true;setProgress("Checking your submission…");
    try{
      const id=pending.current.id;
      const match=await receiptFor(options,id);
      if(match) await accept(match,options);
      else setProblem("We couldn’t confirm your submission. Please try again using the same details.");
    }catch{setProblem("Unable to check yet. Please reconnect and try again.")}
    finally{setProgress("");lock.current=false}
  }
  useEffect(()=>{
    function online(){if(pending.current)void checkReceipt()}
    window.addEventListener("online",online);
    return ()=>window.removeEventListener("online",online);
  });
  async function send(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(lock.current)return;
    if(!navigator.onLine){hit("inquiry_form_error",entry,"offline");setProblem("You’re offline. Your details are still here. Please reconnect and try again.");return}
    const data=new FormData(event.currentTarget);
    const v=(name:string)=>String(data.get(name)||"").trim();
    if(v("website"))return;
    if(!v("name")||!v("country")||!v("message")||!/^\S+@[^\s@]+\.[^\s@]+$/.test(v("email"))){
      hit("inquiry_form_error",entry,"validation");setProblem("Please check your name, email, country and message.");return;
    }
    lock.current=true;setProgress("Sending…");setProblem("");
    try{
      const opts=options||await getSettings();setOptions(opts);
      if(opts.locked){setProblem("Please unlock the test database in the review panel before submitting.");return}
      if(opts.sitekey&&!token){hit("inquiry_form_error",entry,"challenge");setProblem("Please complete the security check and try again.");return}
      recordVisit();
      if(!pending.current){
        pending.current={id:crypto.randomUUID(),date:new Date().toISOString(),name:v("name"),email:v("email"),
          country:v("country"),company:v("company"),whatsapp:v("whatsapp"),product:v("product"),message:v("message"),
          intent,entry:entry+" · "+path,files:files.map(({name,size})=>({name,size,received:false})),
          ...attribution(),feedback:"",status:"New"};
      }
      if(readConsent()!=="all")Object.assign(pending.current,attribution());
      const row=await submit(opts.mode,pending.current,token,opts.mailReady===true&&!isolationTest.current,opts.phase);
      await accept(row,opts);
    }catch{
      hit("inquiry_form_error",entry,"unconfirmed");setToken("");setChallenge(c=>c+1);
      setProblem("We couldn’t confirm your submission. Your details are still here. Check the status before trying again.");
    }finally{setProgress("");lock.current=false}
  }
  async function copy(){
    const data=new FormData(form.current!);
    try{await navigator.clipboard.writeText([...fields,["message","Message"]].map(([key,label])=>label+": "+(data.get(key)||"")).join("\n"));setCopied(true)}
    catch{setProblem("Please select your details and copy them manually.")}
  }
  async function respond(){
    if(!receipt||!mode||!feedback)return;
    try{await update(mode,receipt.id,{feedback},receipt.phase);hit("inquiry_feedback",entry);setDone(true);setProblem("")}
    catch{hit("inquiry_form_error",entry,"feedback");setProblem("Your inquiry is saved. Feedback couldn’t be saved. Please try again.")}
  }
  if(receipt && options)return <div tabIndex={-1} ref={message} className="jl-receipt">
    <span className="jl-tick">✓</span><h2>Test inquiry saved</h2>
    <p>{receipt.reference||idLabel(receipt.id)} · {mode==="browser"?"This tab only":"Test database"} · {receipt.phase?"Preview only. No email sent":receipt.mail==="accepted"?"Notification accepted by Cloudflare for "+email:
      receipt.mail==="check"||receipt.mail==="failed"?"Check notification status in the test dashboard. Do not resubmit.":
      awaitingMail?"Sending one test notification to "+email+"…":receipt.mail==="waiting"?"Waiting for all attachments. No email sent yet.":"No email sent"}</p>
    {receipt.files.map(f=><p key={f.name+f.size}>{f.name} · {f.received?(mode==="browser"?"Checked locally":"Uploaded"):"Not uploaded"}</p>)}
    {held&&<p>{receipt.phase?"Held for review. Any uploaded files remain isolated.":"Held for review. No attachments were uploaded and no email was sent."}</p>}
    {missing&&(!held||receipt.phase)&&!busy&&<><button className="jl-text" disabled={busy} onClick={async()=>{try{await sendFiles(receipt,options)}finally{setProgress("")}}}>Retry upload</button><p>For a live inquiry, email missing files to <a href={"mailto:"+email+"?subject="+encodeURIComponent(receipt.reference||idLabel(receipt.id))}>{email}</a> with your reference.</p></>}
    <p role="status">{progress}</p>
    {!done?<div className="jl-question">
      <h3>How did you first hear about Jinling?</h3><p>Optional · We’ll save your answer with this inquiry.</p>
      {choices.map(c=><label key={c}><input type="radio" name="source-answer" checked={feedback===c} onChange={()=>setFeedback(c)}/>{c}</label>)}
      <div className="jl-actions"><button type="button" className="jl-text" onClick={()=>{setFeedback("");setDone(true)}}>Skip</button><button className="jl-yellow" type="button" disabled={!feedback||busy} onClick={respond}>Submit Feedback</button></div>
    </div>:feedback?<p>Thank you for your feedback.</p>:null}
    {problem&&<p role="alert">{problem}</p>}
    <div className="jl-actions"><a href="/inquiry-preview" className="jl-text">Review test inquiry →</a>
    <button className="jl-text" disabled={busy} onClick={()=>{if(isolationTest.current){location.assign("/contact#pricing-request");return}started.current=false;opened.current=false;setReceipt(undefined);setDone(false);setFeedback("");setFiles([]);setFileError("");setProblem("");setToken("");setCopied(false)}}>New inquiry</button></div>
  </div>;
  return <form method="post" ref={form} data-clarity-mask="true" onSubmit={send} onInput={startInput} onInvalid={e=>{if(form.current?.querySelector(":invalid")===e.target)hit("inquiry_form_error",entry,"validation")}} onChange={()=>{if(!lock.current){pending.current=null;setCopied(false)}}}>
    {!inline&&<div className="jl-eyebrow">JINLING METALS</div>}<h2>{title}</h2>
    {options?.isolationTest&&<p className="jl-note" lang="zh-CN">隔离测试已填入虚构资料和 4 个示例链接。无需上传附件，点击 Send Inquiry 后可在「隔离审核」查看。</p>}
    {inline&&<div className="jl-tabs">{intents.map(t=><button key={t} type="button" disabled={busy} aria-pressed={t===intent} onClick={()=>{setIntent(t);pending.current=null}}>{t}</button>)}</div>}
    <div className="jl-fields">
    {fields.map(([key,label,auto],i)=><label key={key}><span>{label}{i<3?<b> *</b>:i>3?<small> (optional)</small>:null}</span>
      <input name={key} required={i<3} maxLength={key==="email"?254:150} autoComplete={auto} type={key==="email"?"email":key==="whatsapp"?"tel":"text"} readOnly={busy}
       defaultValue={key==="product"?product:""} placeholder={key==="product"?"e.g. Stainless steel coil":key==="whatsapp"?"+ country code":""}/></label>)}
    <label className="jl-wide"><span>Message<b> *</b></span><textarea name="message" required readOnly={busy} maxLength={5000} rows={3}
      placeholder={intent==="Samples"?"Which finish, grade and sample size would you like?":intent==="Technical Help"&&!support?"Tell us about your application and the issue you need help with.":prompt}/></label>
    </div>
    <input type="text" name="website" hidden tabIndex={-1} autoComplete="off" aria-hidden="true"/>
    <div className="jl-upload">
      <label><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M20 12 11 21a6 6 0 0 1-8-9l10-10a4 4 0 0 1 6 6L9 18a2 2 0 0 1-3-3l9-9"/></svg>Attach Files <small>(optional)</small>
        <input type="file" multiple disabled={busy} accept=".xlsx,.pdf,.jpg,.jpeg,.png" onChange={e=>{void addFiles(Array.from(e.target.files||[]));e.target.value=""}}/></label>
      <small>{uploadHint}</small>
      {files.map((f,i)=><div key={f.name+f.size}>{f.name} · {(f.size/1048576).toFixed(2)} MB <button type="button" disabled={busy} aria-label={"Remove "+f.name} onClick={()=>{setFiles(files.filter((_,j)=>j!==i));pending.current=null;setFileError("")}}>×</button></div>)}
      {!!total&&<small>{(total/1048576).toFixed(2)} / 10 MB</small>}
      {fileError&&<p role="alert">{fileError} Files that weren’t added will not be sent. You can email extra files to <a href={"mailto:"+email}>{email}</a>.</p>}
    </div>
    <noscript>Please enable JavaScript to submit this form or email {email}.</noscript>
    {options?.sitekey&&active&&<Challenge key={challenge} sitekey={options.sitekey} onToken={setToken}/>}
    {options?.locked?<p className="jl-error"><a className="jl-text" href="/inquiry-preview">连接云端测试库 / Unlock test workspace →</a></p>:
    <p className="jl-note">Preview · Use test data only. {mode==="browser"?"This tab only. Files checked locally.":options?.phase?"Cloud preview connected. Notifications are simulated. New records are shared with authorized admins for 24 hours.":options?.cloud?"Cloud D1 connected. Authorized preview admins can review new test submissions for 24 hours.":mode==="database"?"Isolated test storage.":""} {options?.mailReady?"One email test available. The next eligible inquiry with all files uploaded will be sent to "+email+". Use non-sensitive files only.":"No email sent."} <a href="/privacy-policy" target="_blank" rel="noreferrer">Privacy</a></p>}
    {problem&&<aside className="jl-error" role="alert">{problem}
      <div>{pending.current&&<button className="jl-text" type="button" onClick={checkReceipt}>Check status</button>}
      <button type="button" className="jl-text" onClick={copy}>{copied?"Copied":"Copy inquiry"}</button> <a className="jl-text" href={"mailto:"+email}>{email}</a></div></aside>}
    <button className="jl-yellow jl-send" type="submit" disabled={busy||options?.locked||(!options&&!problem)}>{progress||(problem?"Try Again":options?"Send Inquiry":"Loading form…")} <span aria-hidden="true">→</span></button>
  </form>;
}

export function ContactPanel({phone,tel,address,maps}:{phone:string;tel:string;address:string;maps:string}){
  return <section className="jl-contact" id="pricing-request">
    {["technical-review","sample-request","documentation-samples"].map(id=><span key={id} id={id} className="jl-anchor"/>)}
    <div className="jl-layout"><div className="jl-paper"><Form path="/contact" inline entry="Contact Us"/></div>
    <div className="jl-address"><div>
      <svg viewBox="0 0 24 24"><path d="M5 3h4l2 5-3 2a13 13 0 0 0 6 6l2-3 5 2v4c0 2-2 2-3 2A19 19 0 0 1 3 6c0-2 0-3 2-3Z"/></svg>
      <h3>Call Us</h3><a href={tel}>{phone}</a></div>
    <div><svg viewBox="0 0 24 24"><path d="M20 10c0 5-8 12-8 12s-8-7-8-12a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.7"/></svg>
      <h3>Visit Us</h3><p>{address}</p><a href={maps} target="_blank" rel="noreferrer">Open Google Maps ↗</a></div></div>
    </div>
  </section>;
}
export function InquiryTools(){
  const path=usePathname();
  const dialog=useRef<HTMLDialogElement>(null);
  const [entry,setEntry]=useState("");
  const [notice,setNotice]=useState(false);
  const [consent,setConsent]=useState("");
  const [contact,setContact]=useState<Config>();
  const [tip,setTip]=useState(false);
  useEffect(()=>{
    const d=dialog.current;
    const form=document.querySelector(".jl-contact .jl-paper");
    const view=new IntersectionObserver(([entry])=>{
      document.body.toggleAttribute("data-contact-visible",entry.isIntersecting);
    });
    if(form)view.observe(form);
    const timer=setTimeout(()=>{
      setConsent(readConsent());setNotice(!readConsent()||location.hash==="#cookie-settings");
      if(path!=="/inquiry-preview")recordVisit();
      getSettings().then(setContact).catch(()=>{});
    },0);
    function click(e:MouseEvent){
      if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button!==0)return;
      const a=e.target instanceof Element?e.target.closest("a"):null;
      if(!a)return;
      if(a.getAttribute("href")==="#cookie-settings"){e.preventDefault();setNotice(true);return}
      if(a.protocol==="mailto:")hit("email_click","Email");
      if(!a.hasAttribute("data-inquiry-request"))return;
      hit("request_button_click","Request");hit("inquiry_form_open","Request");
      e.preventDefault();e.stopPropagation();setEntry(a.textContent?.trim()||"Request");d?.showModal();if(d)d.scrollTop=0;
    }
    document.addEventListener("click",click,true);
    return ()=>{view.disconnect();document.body.removeAttribute("data-contact-visible");clearTimeout(timer);document.removeEventListener("click",click,true);d?.close()};
  },[path]);
  useEffect(()=>{
    function sync(event:StorageEvent){
      if(event.key!==pref&&event.key!==null)return;
      const value=readConsent();
      setConsent(value);setNotice(!value);
      if(value==="all")recordVisit();
      else{
        clearTracking();
        if(window.jinlingAnalyticsInitialized||window.jinlingClarityInitialized)location.reload();
      }
    }
    window.addEventListener("storage",sync);
    return ()=>window.removeEventListener("storage",sync);
  },[]);
  function choose(all:boolean){
    const reload=consent==="all"&&!all&&location.hostname==="www.jinlingmetals.com";
    setPreference(all);setConsent(readConsent());setNotice(false);
    if(all&&document.body.hasAttribute("data-contact-visible"))document.querySelector(".jl-contact form")?.dispatchEvent(new Event("jl-consented"));
    if(location.hash==="#cookie-settings")history.replaceState(null,"",path);
    if(reload)location.reload();
  }
  if(path==="/inquiry-preview")return null;
  return <>
    {consent==="all"&&<><BasicAnalytics/><ClarityAnalytics/></>}
    <div className="jl-float">
      {tip&&<div role="status">WhatsApp number pending. Use the envelope to test the inquiry form.<button onClick={()=>setTip(false)} aria-label="Close message">×</button></div>}
      <button type="button" aria-label="WhatsApp" className="jl-wa" onClick={()=>contact?.whatsapp?whatsApp(contact.whatsapp,contact):setTip(!tip)}>
        <svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true"><path fillRule="evenodd" d="M16 2a13.6 13.6 0 0 0-11.8 20.4L2.3 30l7.8-2a13.6 13.6 0 1 0 5.9-26Zm0 2.4a11.2 11.2 0 1 1-5.7 20.9l-4.7 1.2L6.8 22A11.2 11.2 0 0 1 16 4.4Z"/><path d="M11.3 9.1c-.5 0-1 .3-1.4.8-2.2 2.5-.6 5.4 1.5 8 2.6 3.1 6 4.9 8.4 4.6 1.5-.2 3.1-1.5 3.1-3.3 0-.5-2.9-1.9-3.6-2.1-.5-.1-.8 0-1.1.4l-1.3 1.4c-2-.7-4-2.6-4.8-4.2l1.1-1.4c.3-.4.3-.7.1-1.2l-1.1-2.6c-.2-.4-.5-.4-.9-.4Z"/></svg>
      </button>
      <button type="button" aria-label="Send an inquiry" aria-haspopup="dialog" onClick={()=>{hit("floating_inquiry_click","Floating email");hit("inquiry_form_open","Floating email");setTip(false);setEntry("Floating email");dialog.current?.showModal();if(dialog.current)dialog.current.scrollTop=0}}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="2" y="4.5" width="20" height="15" rx="2"/><path d="m3 6 9 7 9-7"/></svg>
      </button>
    </div>
    <dialog ref={dialog} className="jl-modal" aria-label="Jinling inquiry" onClose={()=>setEntry("")} onClick={e=>{if(e.target===dialog.current)dialog.current.close()}}>
      <div className="jl-paper"><button className="jl-close" onClick={()=>dialog.current?.close()} aria-label="Close inquiry">×</button>
      <Form key={path} path={path} entry={entry} active={!!entry}/></div>
    </dialog>
    {notice&&<aside className="jl-cookie" aria-label="Cookie preferences"><p>We use cookies to understand how our website is used. <a href="/privacy-policy">Privacy Policy</a></p>
     <div><button onClick={()=>choose(false)}>Essential only</button><button onClick={()=>choose(true)}>Accept all</button></div></aside>}
  </>;
}
