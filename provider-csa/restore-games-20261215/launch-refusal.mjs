// CSA may include an explanatory string alongside its explicit rejection.
// Reject unrecognised keys, partial success data and third-party HTML.
// Keep the status, JSON MIME, error code, Retry-After and heartbeat guards.
export function withRefusalMessage(live) {
 const before="Object.keys(data).length===1&&!response.headers.has('retry-after')";
 const after="Object.keys(data).every(k=>k==='error'||(k==='message'&&typeof data.message==='string'))&&!response.headers.has('retry-after')";
 const api=live['api.mjs'];
 if(api.split(before).length!==2||!api.includes("observe&&response.status===502&&code==='LAUNCH_FAILED'"))
   throw Error('Unexpected session refusal check');
 return {...live,'api.mjs':api.replace(before,after)};
}
