const id = document.body.dataset.playId;
const exit = document.getElementById('exit');
const status = document.getElementById('connection');
const resume = document.getElementById('retry-play');
const frame = document.querySelector('iframe');

let checking = false;
let closing = false;
let closed = false;
let inactive = false;
let providerReturned = false;

function requestSession(action) {
  const headers = { 'content-type': 'application/json' };
  if (action === 'end') headers['x-play-exit'] = 'explicit';
  return fetch('/api/csa/play-session', {
    method: 'POST',
    credentials: 'same-origin',
    headers,
    body: JSON.stringify({ action, id }),
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
}

function show(message, canResume = false) {
  status.textContent = message;
  status.hidden = false;
  resume.hidden = !canResume;
}

async function leave(event) {
  event.preventDefault();
  if (closing || closed) return;
  closing = true;
  exit.setAttribute('aria-busy', 'true');
  try {
    const response = await requestSession('end');
    if (!response.ok && ![401, 403, 410].includes(response.status)) throw Error('PLAY_EXIT_UNAVAILABLE');
    closed = true;
    clearInterval(timer);
    location.replace(exit.href);
  } catch {
    show('The game could not close. Select Exit game to try again.', inactive || providerReturned);
  } finally {
    closing = false;
    exit.removeAttribute('aria-busy');
  }
}

async function heartbeat(force = false) {
  if (closed || closing || checking || (inactive && !force)) return;
  checking = true;
  try {
    const response = await requestSession('heartbeat');
    const result = await response.json().catch(() => null);
    if (closed || closing) return;
    if (response.status === 401 || response.status === 410 ||
        (response.status === 403 && ['PLAYER_BLOCKED', 'PLAYER_PROVIDER_BLOCKED', 'ACTIVE_PLAYER_SESSION_REQUIRED'].includes(result?.error)) ||
        (response.ok && result?.active === false)) {
      inactive = true;
      frame.inert = true;
      show(response.status === 401 ? 'Sign in to resume your game.' : 'Select Resume game to reconnect.', true);
      return;
    }
    if (!response.ok || result?.active !== true) throw Error('PLAY_CHECK_UNAVAILABLE');
    inactive = false;
    frame.inert = providerReturned;
    if (!providerReturned) {
      status.hidden = true;
      resume.hidden = true;
    }
  } catch {
    if (!closed && !closing && !inactive && !providerReturned) show('Reconnecting to the game…');
  } finally {
    checking = false;
  }
}

const timer = setInterval(heartbeat, 15000);
exit.addEventListener('click', leave);
// Page transitions and provider returns are not requests to close a wallet session.
// Background tabs may be suspended; check again as soon as they are restored.
for (const name of ['pageshow', 'focus', 'online']) {
  window.addEventListener(name, () => void heartbeat(true));
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) void heartbeat(true); });
window.addEventListener('message', event => {
  if (closed || closing || event.origin !== location.origin || event.source !== frame.contentWindow ||
      !['nextwin.returned', 'nextwin.exit'].includes(event.data?.type) || event.data.id !== id) return;
  providerReturned = true;
  frame.inert = true;
  show('Select Resume game to reconnect.', true);
});
void heartbeat();
