// Shared internet must not make distinct accounts consume one tiny Login bucket.
// The independent account-wide password-attempt limit is retained and normalized.
export function authRateSubject(value,phone){
 const raw=String(value||'').trim().toLowerCase().slice(0,40);
 if(/^[+0-9 ()-]+$/.test(raw)){
  const normalized=phone(/^[79]\d{8}$/.test(raw)?'0'+raw:raw);
  if(/^251[79]\d{8}$/.test(normalized))return normalized;
 }
 return raw;
}
export function repairNativeAuthRate(source){
 const before='let f=i.headers.get("cf-connecting-ip")||i.headers.get("x-real-ip")||"unknown";if(await Yt(t,a+":"+re(f)+":"+Math.floor(Date.now()/9e5),a==="login"?20:5)',after='let f=i.headers.get("cf-connecting-ip")||i.headers.get("x-real-ip")||"unknown",swAuthSubject=swAuthRateSubject(c.username,P);if(await Yt(t,a+":"+re(f+"\\0"+swAuthSubject)+":"+Math.floor(Date.now()/9e5),a==="login"?20:5)';
 const account='re(String(c.username||"").toLowerCase().slice(0,40))';
 if(source.split(before).length!==2||source.split(account).length!==2||source.includes('function swAuthRateSubject('))throw Error('NATIVE_AUTH_RATE_SOURCE_DRIFT');
 return authRateSubject.toString().replace('authRateSubject(','swAuthRateSubject(')+'\n'+source.replace(before,after).replace(account,'re(swAuthSubject)');
}
