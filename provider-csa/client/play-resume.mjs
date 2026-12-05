// Continue an intended game launch after an authenticated Player login; no wallet changes.
const returnTo = new URL(location.href).searchParams.get('return_to') || '';
if (returnTo === '/operations#local-game' || /^\/games\/csa_[a-z0-9_-]{1,64}\/?$/.test(returnTo)) {
  let finished = false, checking = false, prompted = false, loginPresent = false;
  let observer = null, startupTimer = null;
  const scheduled = new Set();
  const clean = () => {
    if (observer) observer.disconnect();
    if (startupTimer !== null) clearInterval(startupTimer);
    for (const timeout of scheduled) clearTimeout(timeout);
    scheduled.clear();
    document.removeEventListener('submit', afterLoginSubmit, true);
    window.removeEventListener('focus', afterFocus);
  };
  async function checkLogin() {
    if (finished || checking) return false;
    checking = true;
    try {
      const response = await fetch('/api/machine-session', {
        method: 'GET', credentials: 'same-origin', cache: 'no-store',
        headers: {accept: 'application/json'},
      });
      const session = response.ok ? await response.json() : null;
      if (session?.authenticated === true) {
        // A valid Agent/Owner login must not loop between lobby and Player Play.
        const profileResponse = await fetch('/api/me', {credentials: 'same-origin', cache: 'no-store', headers: {accept: 'application/json'}});
        const profile = profileResponse.ok ? await profileResponse.json() : null;
        if (profile?.role !== 'player' || profile.status && profile.status !== 'active') return false;
        finished = true;
        clean();
        location.replace(returnTo);
        return true;
      }
    } catch { /* Never launch on an unauthenticated/network failure. */ }
    finally { checking = false; }
    return false;
  }
  function showLogin() {
    if (finished || prompted) return;
    const button = document.querySelector('button.login-button');
    if (button) { prompted = true; button.click(); }
  }
  function afterLoginSubmit(event) {
    if (!event.target?.querySelector?.('input[type="password"]')) return;
    for (const delay of [500, 1400, 3000]) {
      const t = setTimeout(() => { scheduled.delete(t); void checkLogin(); }, delay);
      scheduled.add(t);
    }
  }
  function afterFocus() { if (!finished && prompted) void checkLogin(); }
  async function start() {
    if (await checkLogin()) return;
    const root = document.querySelector('.header-actions') || document.body;
    loginPresent = Boolean(document.querySelector('button.login-button'));
    observer = new MutationObserver(() => {
      if (finished) return;
      const present = Boolean(document.querySelector('button.login-button'));
      if (loginPresent && !present) void checkLogin();
      loginPresent = present;
      if (present && !prompted) showLogin();
    });
    observer.observe(root, {childList: true, subtree: true});
    document.addEventListener('submit', afterLoginSubmit, true);
    window.addEventListener('focus', afterFocus);
    let attempts = 0;
    startupTimer = setInterval(() => {
      if (finished || ++attempts >= 20) {
        clearInterval(startupTimer); startupTimer = null; return;
      }
      if (!prompted) showLogin();
    }, 250);
    const t = setTimeout(() => { scheduled.delete(t); showLogin(); }, 650);
    scheduled.add(t);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => void start(), {once: true});
  else void start();
}
