// Rebuild the web manifest icon set without changing the original mark.
// Run from the source checkout with sharp installed. The input is the
// current edge export, with no bindings or credentials.
const fs=require('node:fs');
const sharp=require('sharp');
(async()=>{
 const source=fs.readFileSync(process.argv[2]+'/worker.mjs','utf8');
 const base=Buffer.from(source.match(/var ICON = "([A-Za-z0-9+/=]+)";/)[1],'base64');
 const variants={};
 for(const w of [48,96,192,512]){
  const png=w===96?base:await sharp(base).resize(w,w,{fit:'contain'}).png({colours:16,dither:0.0001,compressionLevel:9}).toBuffer();
  const meta=await sharp(png).metadata();
  if(meta.format!=='png'||meta.width!==w||meta.height!==w)throw Error('Invalid icon');
  variants[w]=png.toString('base64');
 }
 fs.writeFileSync(process.argv[3],JSON.stringify(variants));
})().catch(e=>{console.error(e);process.exitCode=1});
