const { Miniflare }=require(process.env.JL_MINIFLARE || "miniflare");
const fs=require("node:fs");
const path=require("node:path");
const base=path.resolve(__dirname,"..");
const isolated=process.argv.includes("--browser");
const port=isolated?8795:8796;
const mf=new Miniflare({
  host:"127.0.0.1",port,workers:[{name:"inquiry", modules:true,scriptPath:path.join(base,"site/public/_worker.js"),
  compatibilityDate:"2025-02-01",
  ...(isolated?{}:{d1Databases:["INQUIRY_TEST_DB"],r2Buckets:["INQUIRY_TEST_FILES"]}),
  serviceBindings:{ASSETS:async request=>{
    const url=new URL(request.url);
    const rel=decodeURIComponent(url.pathname);
    const root=path.join(base,"site/out");
    let file=path.resolve(root,"."+rel);
    if(file!==root&&!file.startsWith(root+path.sep))return new Response(null,{status:404});
    if(file!==root&&fs.existsSync(file+".html"))file+=".html";
    else if(fs.statSync(file,{throwIfNoEntry:false})?.isDirectory())file=path.join(file,"index.html");
    else if(!path.extname(file))file+=".html";
    if(!fs.existsSync(file))return new Response(null,{status:404});
    const types={".html":"text/html; charset=utf-8",".txt":"text/plain",".js":"text/javascript",".css":"text/css",".webp":"image/webp",".jpg":"image/jpeg",".png":"image/png",".svg":"image/svg+xml",".ico":"image/x-icon",".avif":"image/avif",".woff2":"font/woff2"};
    return new Response(fs.readFileSync(file),{headers:{"content-type":types[path.extname(file)]||"application/octet-stream","Cache-Control":"no-store"}});
  }}}]
});
(async()=>{
  await mf.ready;
  if(!isolated){
    const db=await mf.getD1Database("INQUIRY_TEST_DB");
    const queries=fs.readFileSync(path.join(__dirname,"schema.sql"),"utf8").replace(/^--.*$/gm,"").split(";").map(s=>s.trim()).filter(Boolean);
    for(const query of queries)await db.prepare(query).run();
  }
  console.log("Ready http://127.0.0.1:"+port+"/inquiry-preview");
})().catch(e=>{console.error(e);process.exit(1)});
