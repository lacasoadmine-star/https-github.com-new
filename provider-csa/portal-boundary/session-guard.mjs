// A narrow portal identity boundary. The original service owns login,
// sessions, persistence and every game/payment request.
export function portalIdentityAllowed(value, portal) {
  const user = value?.user && typeof value.user === 'object' ? value.user : value;
  return Boolean(user?.id && (!user.status || user.status === 'active') &&
    (portal === 'player' ? user.role === 'player' :
      portal === 'agent' && ['owner', 'agent', 'cashier', 'admin'].includes(user.role)));
}

function cookies(response) {
  return response.headers.getSetCookie?.() ||
    (response.headers.has('set-cookie') ? [response.headers.get('set-cookie')] : []);
}

export function hostOnlySessionCookie(value) {
  if (!/^sw_session=/i.test(value)) return value;
  // Keep expiry and explicit logout. Never share a session with sibling hosts.
  const parts = value.split(';').filter((part, index) => index === 0 ||
    !/^\s*(?:domain|path|secure|httponly|samesite)(?:\s*=|\s*$)/i.test(part));
  return parts.join(';') + '; Path=/; Secure; HttpOnly; SameSite=Lax';
}

function privateResponse(response, { reject = false, portal } = {}) {
  if (reject) return Response.json({error: portal === 'player' ?
    'PLAYER_LOGIN_REQUIRED' : 'AGENT_LOGIN_REQUIRED'},
    {status: 401, headers: {'cache-control':'private, no-store',
      'x-content-type-options':'nosniff', 'x-superwin-portal':portal}});
  const headers = new Headers(response.headers);
  const all = cookies(response);
  headers.delete('set-cookie');
  for (const value of all) headers.append('set-cookie', hostOnlySessionCookie(value));
  headers.set('cache-control', 'private, no-store');
  headers.set('x-content-type-options', 'nosniff');
  headers.set('x-superwin-portal', portal);
  return new Response(response.body, {status:response.status, statusText:response.statusText, headers});
}

export function installPortalBoundary(previous, {portal} = {}) {
  if (!previous?.fetch || !['player','agent'].includes(portal)) throw Error('PORTAL_BOUNDARY_CONFIGURATION');
  return {...previous, async fetch(request, env, ctx) {
    const url = new URL(request.url), path = url.pathname;
    if (!['/api/login','/api/register','/api/me','/api/logout'].includes(path)) return previous.fetch(request, env, ctx);
    if (['/api/login','/api/register','/api/logout'].includes(path) && request.method === 'POST' &&
        request.headers.get('origin') !== url.origin) {
      return Response.json({error:'ORIGIN_NOT_ALLOWED'}, {status:403, headers:{'cache-control':'no-store'}});
    }
    const response = await previous.fetch(request, env, ctx);
    if (!response.ok || path === '/api/logout') return privateResponse(response,{portal});
    if (path === '/api/me') {
      const identity = await response.clone().json().catch(()=>null);
      return privateResponse(response,{portal,reject:!portalIdentityAllowed(identity,portal)});
    }
    if (['/api/login','/api/register'].includes(path) && request.method === 'POST') {
      // Always confirm the new cookie against the original server. A success
      // envelope or a client-supplied role is never an authorization signal.
      const issued = cookies(response);
      const session = issued.find(value=>/^sw_session=[a-f0-9]{64}(?:;|$)/i.test(value));
      // Native Player sign-up returns a creation receipt, then its retained
      // client performs a separate password login. A receipt creates no
      // session: requiring one here strands an already-created account and
      // repeated Register taps eventually hit the original rate limiter.
      const creationReceipt = portal === 'player' && path === '/api/register' &&
        response.status === 201 && !issued.some(value=>/^(?:sw_session|__Host-zplay_presence)=/i.test(value));
      if (creationReceipt) return privateResponse(response,{portal});
      if (!session) return privateResponse(response,{portal,reject:true});
      const headers = new Headers(request.headers);
      for (const name of ['content-type','content-length','content-encoding','x-guard-content-length']) headers.delete(name);
      // Player authentication also issues a signed companion cookie. Validate
      // the complete newly issued cookie set, exactly as the browser will send
      // it. Forwarding sw_session alone incorrectly rejects a valid login.
      headers.set('cookie',issued.map(value=>value.split(';')[0]).join('; '));
      headers.set('accept','application/json');
      let identity;
      try {
        const check = await previous.fetch(new Request(url.origin+'/api/me',{headers}),env,ctx);
        if (check.ok) identity = await check.json();
      } catch { /* Fail closed without publishing the unconfirmed cookie. */ }
      return privateResponse(response,{portal,reject:!portalIdentityAllowed(identity,portal)});
    }
    return privateResponse(response,{portal});
  }};
}
