const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const recoverableCodes=new Set([
  'PLAY_CHECK_UNAVAILABLE','PLAY_SESSION_UNAVAILABLE','PLAY_SESSION_EXPIRED',
  'PLAYER_SESSION_UNAVAILABLE','WALLET_CONNECTION_PENDING',
  'PROVIDER_CONNECTION_UNAVAILABLE','PROVIDER_GATEWAY_UNAVAILABLE','LAUNCH_FAILED'
]);

export function retryPlayDocument({path,title,code,status,resume=false}) {
  if (!/^\/games\/csa_[a-z0-9_-]{1,64}$/.test(path) || !recoverableCodes.has(code) ||
      ![410,429,500,502,503,504].includes(status)) return null;
  console.warn({event:'csa_play_recoverable',code,status});
  const link=escape(path);
  const retry=resume
    ? '<a href="'+link+'" class="play-retry">Retry</a>'
    : '<form method="post" action="'+link+'"><input type="hidden" name="mode" value="real"><button class="play-retry" type="submit">Play · ETB</button></form>';
  const body='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>'+escape(title)+' · Superwinnbet</title><link rel="stylesheet" href="/csa-assets-r3/play-retry.css?v=1"></head><body><header><a href="/?view=games">← Games</a><strong>'+escape(title)+'</strong></header><main>'+retry+'</main></body></html>';
  return new Response(body,{status,headers:{'content-type':'text/html; charset=utf-8','cache-control':'private, no-store',
    'x-content-type-options':'nosniff','referrer-policy':'same-origin',
    'content-security-policy':"default-src 'none'; style-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'self'"}});
}
