const id = document.body.dataset.playId;
const exit = document.getElementById('exit');
const status = document.getElementById('connection');
let stopped = false;
let checking = false;

const payload = action => JSON.stringify({ action, id });

function stop() {
  stopped = true;
  clearInterval(timer);
}

function end() {
  if (stopped) return;
  stop();
  navigator.sendBeacon('/api/csa/play-session', new Blob([payload('end')], { type: 'application/json' }));
}

function leave() {
  end();
  location.replace('/?view=games');
}

async function heartbeat() {
  if (stopped || checking || document.hidden) return;
  checking = true;
  try {
    const response = await fetch('/api/csa/play-session', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: payload('heartbeat'),
      cache: 'no-store',
      signal: AbortSignal.timeout(7000),
    });
    const result = await response.json().catch(() => null);
    if (stopped) return;
    if (response.status === 401 || response.status === 410 ||
        (response.status === 403 && ['PLAYER_BLOCKED', 'PLAYER_PROVIDER_BLOCKED', 'ACTIVE_PLAYER_SESSION_REQUIRED'].includes(result?.error)) ||
        (response.ok && result?.active === false)) {
      stop();
      location.replace('/?view=games');
      return;
    }
    status.hidden = response.ok && result?.active === true;
  } catch {
    if (!stopped) status.hidden = false;
  } finally {
    checking = false;
  }
}

const timer = setInterval(heartbeat, 15000);
exit.addEventListener('click', event => { event.preventDefault(); leave(); });
window.addEventListener('pagehide', end);
window.addEventListener('pageshow', event => { if (event.persisted) leave(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) void heartbeat(); });
window.addEventListener('focus', heartbeat);
window.addEventListener('message', event => {
  if (event.origin === location.origin && event.source === document.querySelector('iframe')?.contentWindow &&
      event.data?.type === 'nextwin.exit' && event.data.id === id) leave();
});
void heartbeat();
