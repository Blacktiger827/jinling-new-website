import {config,fail,json,first} from "./common.mjs";
import {records} from "./records.mjs";
import {event,pump} from "./mail.mjs";
import {maintenance} from "./maintenance.mjs";

export default {
 async fetch(req,e,ctx){
   try{
     config(e);
     const url=new URL(req.url);
     if(url.origin!=="https://inquiries.internal"||req.headers.get("X-Environment")!==e.MODE)return fail(403);
     if(url.pathname==="/health"&&req.method==="GET"){
       await first(e,"SELECT seq FROM iq LIMIT 1");
       return json({ok:true,mode:e.MODE});
     }
     return await records(e,req,ctx);
   }catch{return fail(503)}
 },
 async scheduled(controller,e){
   config(e);
   const now=controller.scheduledTime;
   await Promise.all([pump(e,null,now),maintenance(e,now)]);
 },
 async queue(batch,e){
   config(e);
   for(const msg of batch.messages){
     try{await event(e,msg.body);msg.ack()}catch{msg.retry()}
   }
 }
};
