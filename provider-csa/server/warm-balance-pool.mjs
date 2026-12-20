// Complete bounded connection handshakes before accepting a request burst.
export async function warmBalancePool(pool,{count=pool?.options?.max}={}){
 const max=pool?.options?.max;
 if(!Number.isSafeInteger(max)||max<1||max>32||!Number.isSafeInteger(count)||count<1||count>max)throw Error('BALANCE_POOL_CONFIGURATION');
 const results=await Promise.allSettled(Array.from({length:count},()=>pool.connect()));
 for(const result of results)if(result.status==='fulfilled')result.value.release();
 if(results.some(result=>result.status==='rejected'))throw Error('BALANCE_POOL_NOT_READY');
}
