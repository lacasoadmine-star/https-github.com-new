import {installGameBack} from '/csa-assets-r3/play-navigation.mjs?v=unified-back-20261206-r8';
import {createGameHeartbeat} from '/csa-assets-r3/play-heartbeat.mjs?v=play-scalability-20261208-r1';
try{sessionStorage.removeItem('nextwin:pending-play:v1');}catch{}
const id = document.body.dataset.playId;
const exit = document.getElementById('exit');
const status = document.getElementById('connection');
const resume = document.getElementById('retry-play');
const frame = document.querySelector('iframe');

let pageActive = true;
let checking = false;
let closing = false;
let closed = false;
let inactive = false;
let providerReturned = false;

function requestSession(action, keepalive = false) {
  const headers = { 'content-type': 'application/json' };
  if (action === 'end') headers['x-play-exit'] = 'explicit';
  return fetch('/api/csa/play-session', {
    method: 'POST',
    keepalive,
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
    heartbeatClock.stop();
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

const heartbeatClock = createGameHeartbeat({check:heartbeat,isVisible:()=>pageActive&&!document.hidden,now:()=>performance.now(),setTimer:setTimeout,clearTimer:clearTimeout});
exit.addEventListener('click', leave);
// Page transitions and provider returns are not requests to close a wallet session.
// Background tabs may be suspended; check again as soon as they are restored.
for (const name of ['focus', 'online']) {
  window.addEventListener(name, () => heartbeatClock.wake());
}
window.addEventListener('pageshow',()=>{pageActive=true;heartbeatClock.wake();});
window.addEventListener('pagehide',()=>{pageActive=false;heartbeatClock.pause();});
document.addEventListener('visibilitychange', () => { if (document.hidden) heartbeatClock.pause(); else heartbeatClock.wake(); });
window.addEventListener('message', event => {
  if (closed || closing || event.origin !== location.origin || event.source !== frame.contentWindow ||
      !['nextwin.returned', 'nextwin.exit'].includes(event.data?.type) || event.data.id !== id) return;
  providerReturned = true;
  frame.inert = true;
  show('Select Resume game to reconnect.', true);
});
heartbeatClock.start();

installGameBack({id,frame,exit,requestEnd:()=>requestSession('end',true),onClose(){closed=true;closing=true;heartbeatClock.stop();frame.inert=true;frame.remove();}});
