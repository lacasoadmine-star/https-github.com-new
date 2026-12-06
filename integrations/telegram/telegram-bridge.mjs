// Internal bridge into the existing, unchanged Superwin support model.
// Called ONLY by the separate Telegram Worker over a Cloudflare service binding.
// It deliberately does not expose account balances, payments, or identity APIs.
const utf8 = new TextEncoder();
function equal(a,b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let x=0; for(let i=0;i<a.length;i++) x |= a.charCodeAt(i)^b.charCodeAt(i);
  return x===0;
}
export async function answerTelegram(request,env,modelAnswer) {
  if (!env.TELEGRAM_BRIDGE_SECRET ||
      !equal(request.headers.get('x-superwin-bridge-key')||'', env.TELEGRAM_BRIDGE_SECRET))
    return Response.json({error:'UNAUTHORIZED'},{status:401});
  if (!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))
    return Response.json({error:'JSON_REQUIRED'},{status:415});
  const body=await request.text();
  if(utf8.encode(body).length>2400) return Response.json({error:'TOO_LARGE'},{status:413});
  let data;try{data=JSON.parse(body)}catch{return Response.json({error:'BAD_JSON'},{status:400})}
  if(typeof data.question!=='string' || !data.question.trim() || data.question.length>750 ||
      !['so','en'].includes(data.language)) return Response.json({error:'INVALID_QUESTION'},{status:400});
  const question=data.question.replace(/\b\d{6,}\b/g,'[number]')
    .replace(/\b(?:sk_|sk-|chk_|Bearer\s+)[a-zA-Z0-9_-]+/gi,'[private]')
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,'[email]');
  try{
    const answer=await modelAnswer(env,data.language,question);
    const official=answer
      .replaceAll('https://nextwin.superwinn.net/?view=games','https://superwinn.net/?view=games')
      .replace(/\bNextwin(?:\.bet)?\b/gi,'Superwin')
      .replace(/\bSuperwin\.bet\b/gi,'superwinn.net');
    return Response.json({answer:official},{headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
  }catch{
    return Response.json({error:'AI_TEMPORARILY_UNAVAILABLE'},{status:503,headers:{'cache-control':'no-store'}});
  }
}
