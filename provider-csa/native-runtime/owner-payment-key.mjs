// The existing deployment key stays authoritative until an authenticated Owner
// explicitly saves a replacement in the existing encrypted settings store.
export async function readOwnerPaymentKey(db,env,decrypt){
 const stored=(await db.query("SELECT value FROM settings WHERE name='payments'")).rows[0]?.value;
 if(stored?.owner_managed_key!==true||!stored.key)return env;
 return{...env,CHECK_ET_API_KEY:decrypt(stored.key,env)};
}
export function repairOwnerPaymentKey(source){
 const changes=[
  ['e=await swBtPaymentConfig(t,e);if(e.SW_PAYMENT_CONFIG_SOURCE==="environment"){','e=await swBtPaymentConfig(t,e);if(e.SW_PAYMENT_CONFIG_SOURCE==="environment"){e=await swReadOwnerPaymentKey(t,e,Qe);'],
  ['if(e.SW_PAYMENT_CONFIG_SOURCE==="environment")throw Object.assign(Error("Payment configuration is managed by the server. Contact the owner to update its environment secrets."),{status:409});',''],
  ['let o={account:s,name:String(r.name||"").slice(0,100),key:a?Kr(a,e):n?.key||null};','let o={account:s,name:String(r.name||"").slice(0,100),key:a?Kr(a,e):n?.key||null,owner_managed_key:a?true:n?.owner_managed_key===true};'],
  ['managed:e.SW_PAYMENT_CONFIG_SOURCE==="environment"','managed:e.SW_PAYMENT_CONFIG_SOURCE==="environment",owner_key_management:true']
 ];
 let result=source;for(const[before,after]of changes){if(result.split(before).length!==2)throw Error('OWNER_PAYMENT_KEY_SOURCE_DRIFT');result=result.replace(before,after);}
 return readOwnerPaymentKey.toString().replace('readOwnerPaymentKey(','swReadOwnerPaymentKey(')+'\n'+result;
}
