// Private service only. Do not bind this Worker or enable a recipient until
// mailbox verification and the corresponding preview mail test are approved.
import { EmailMessage } from "cloudflare:email";

const origin="https://feature-inquiry-preview.jinling-new-website.pages.dev";
const ttl=4*60*60*1000;
const cookieName="__Host-jl_admin";
const challengeName="__Host-jl_signin";
const cookie=(key,value,seconds)=>key+"="+value+"; Path=/; Max-Age="+seconds+"; Secure; HttpOnly; SameSite=Strict";
const reply=(body,status=200,headers={})=>Response.json(body,{status,headers:{"cache-control":"private, no-store","x-robots-tag":"noindex",...headers}});
const deny=()=>reply({error:"Unavailable"},403);
const random=()=>crypto.randomUUID()+crypto.randomUUID();
async function digest(value){
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,"0")).join("");
}
function secret(request,name){
  const token=(request.headers.get("cookie")||"").split(/;\s*/).find(s=>s.startsWith(name+"="))?.slice(name.length+1);
  return /^[a-f0-9-]{72}$/.test(token||"")?token:"";
}
function makeCode(){
  const u=new Uint32Array(1);
  do{crypto.getRandomValues(u)}while(u[0]>=4294000000);
  return String(u[0]%1000000).padStart(6,"0");
}
async function issue(env,email,nonce){
  const db=env.INQUIRY_TEST_DB,now=Date.now(),code=makeCode();
  const challenge=await digest(nonce), proof=await digest(nonce+":"+code);
  // One active challenge per mailbox. Atomic cooldown and hourly limit.
  const row=await db.prepare(
    "INSERT INTO preview_admin_codes(email,challenge,digest,issued,attempts,window_start,sends) "+
    "SELECT email,?,?,?,0,?,1 FROM preview_admins WHERE enabled=1 AND email=? "+
    "ON CONFLICT(email) DO UPDATE SET challenge=excluded.challenge,digest=excluded.digest,issued=excluded.issued,attempts=0,"+
    "window_start=CASE WHEN window_start<=? THEN excluded.issued ELSE window_start END,"+
    "sends=CASE WHEN window_start<=? THEN 1 ELSE sends+1 END "+
    "WHERE issued<=? AND (window_start<=? OR sends<5) RETURNING email")
    .bind(challenge,proof,now,now,email,now-3600000,now-3600000,now-60000,now-3600000).first();
  if(!row)return;
  try{
    const raw=["From: Jinling Preview <"+env.TEST_FROM+">","To: "+row.email,
      "Subject: Jinling preview sign-in code","Date: "+new Date().toUTCString(),
      "Message-ID: <"+crypto.randomUUID()+"@"+env.TEST_FROM.split("@")[1]+">",
      "MIME-Version: 1.0",'Content-Type: text/plain; charset="utf-8"',"",
      "Your Jinling preview sign-in code is "+code+".","It expires in 10 minutes. Do not share it.",
      "If you did not request this code, ignore this message."].join("\r\n");
    await env.STAFF_ONLY.send(new EmailMessage(env.TEST_FROM,row.email,raw));
  }catch{
    await db.prepare("UPDATE preview_admin_codes SET attempts=5 WHERE challenge=?").bind(challenge).run();
  }
}
export default {
  async fetch(request,env,ctx){
    const url=new URL(request.url),db=env.INQUIRY_TEST_DB;
    if(url.origin!==origin || !db || request.headers.get("X-Jinling-Preview")!=="1" ||
       (request.method!=="GET" && request.headers.get("origin")!==origin))return deny();
    const route=url.pathname.slice("/api/inquiry-preview/staff/".length);
    const token=secret(request,cookieName),now=Date.now();
    const enabled=!!(env.STAFF_ONLY && /^inquiry-test@[a-z0-9-]+\.workers\.dev$/.test(env.TEST_FROM) &&
      await db.prepare("SELECT 1 FROM preview_admins WHERE enabled=1 LIMIT 1").first());
    if(route==="session" && request.method==="GET"){
      const session=enabled && token && await db.prepare(
        "SELECT s.expires FROM preview_admin_sessions s JOIN preview_admins a USING(email) "+
        "WHERE a.enabled=1 AND s.digest=? AND s.expires>?").bind(await digest(token),now).first();
      return reply({enabled,authenticated:!!session,expires:session?.expires||0});
    }
    if(request.method!=="POST")return deny();
    if(route==="logout"){
      await request.text();
      if(token)await db.prepare("DELETE FROM preview_admin_sessions WHERE digest=?").bind(await digest(token)).run();
      return reply({ok:true},200,{"Set-Cookie":cookie(cookieName,"",0)});
    }
    if(!enabled)return deny();
    if(route==="request"){
      const {email}=await request.json();
      if(typeof email!=="string" || email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return deny();
      const nonce=random();
      // The response never indicates whether an address is registered.
      ctx.waitUntil(issue(env,email.toLowerCase(),nonce));
      return reply({ok:true},200,{"Set-Cookie":cookie(challengeName,nonce,600)});
    }
    if(route!=="verify")return deny();
    const nonce=secret(request,challengeName),{code}=await request.json();
    if(!nonce || typeof code!=="string" || !/^[0-9]{6}$/.test(code))return deny();
    const proof=await digest(nonce+":"+code);
    const row=await db.prepare(
      "UPDATE preview_admin_codes SET attempts=CASE WHEN digest=? THEN 5 ELSE attempts+1 END "+
      "WHERE challenge=? AND issued>? AND attempts<5 AND email IN (SELECT email FROM preview_admins WHERE enabled=1) "+
      "RETURNING email,digest=? AS accepted").bind(proof,await digest(nonce),now-600000,proof).first();
    if(!row?.accepted)return deny();
    const fresh=random();
    await db.batch([
      db.prepare("DELETE FROM preview_admin_sessions WHERE expires<=? OR digest=?").bind(now,await digest(token)),
      db.prepare("INSERT INTO preview_admin_sessions(digest,email,expires) VALUES(?,?,?)")
        .bind(await digest(fresh),row.email,now+ttl)
    ]);
    return reply({ok:true},200,{"Set-Cookie":cookie(cookieName,fresh,ttl/1000)});
  }
};
