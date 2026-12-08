const ORIGINS=new Set(['https://superwinn.net','https://www.superwinn.net','https://play.superwinn.net']);
const limits=new Map();
const headers=origin=>({'cache-control':'no-store','x-content-type-options':'nosniff',...(ORIGINS.has(origin)?{'access-control-allow-origin':origin,vary:'Origin'}:{})});
export async function websiteAnswer(request,env,askAI){
 const origin=request.headers.get('origin')||'',base=headers(origin);
 if(!ORIGINS.has(origin))return Response.json({error:'UNAVAILABLE'},{status:403,headers:base});
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{...base,'access-control-allow-methods':'POST','access-control-allow-headers':'content-type','access-control-max-age':'600'}});
 if(request.method!=='POST'||!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))return new Response(null,{status:405,headers:base});
 const ip=request.headers.get('cf-connecting-ip');if(!ip)return Response.json({error:'UNAVAILABLE'},{status:403,headers:base});
 const now=Date.now();for(const [key,bucket]of limits)if(now-bucket.at>60000)limits.delete(key);
 const bucket=limits.get(ip)||{at:now,count:0};
 if(bucket.count>=8||!limits.has(ip)&&limits.size>=5000)return Response.json({error:'PLEASE_WAIT'},{status:429,headers:{...base,'retry-after':'60'}});
 bucket.count++;limits.set(ip,bucket);
 let input;try{
  const reader=request.body?.getReader();if(!reader)throw Error();let raw='',size=0;const decoder=new TextDecoder();
  while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>2048){await reader.cancel();return new Response(null,{status:413,headers:base});}raw+=decoder.decode(value,{stream:true});}
  input=JSON.parse(raw+decoder.decode());
 }catch{return new Response(null,{status:400,headers:base});}
 if(typeof input.question!=='string'||!input.question.trim()||input.question.length>600||!['en','so'].includes(input.language))return new Response(null,{status:400,headers:base});
 try{const answer=await askAI(env,input.question,input.language);if(!answer)throw Error();return Response.json({answer},{headers:base});}
 catch{return Response.json({error:'SUPPORT_TEMPORARILY_UNAVAILABLE'},{status:503,headers:base});}
}
