import {installGameBack} from '/csa-assets-r3/play-navigation-v2.mjs?v=play-document-20261209-r1';
import {createGameHeartbeat} from '/csa-assets-r3/play-heartbeat-v3.mjs?v=session-20261210-checked';
try{sessionStorage.removeItem('nextwin:pending-play:v1');}catch{}
const id = document.body.dataset.playId;
const exit = document.getElementById('exit');
const status = document.getElementById('connection');
const resume = document.getElementById('retry-play');
const frame = document.querySelector('iframe');
// A document load marks the browser handoff. The studio controls game readiness.
frame?.addEventListener?.('load', () => performance.mark?.('studio-document-loaded'), {once:true});

let pageActive = true;
let closing = false;
let closed = false;
let inactive = false;
let providerReturned = false;
let presencePending = false;
let nextPresenceAt = 0;

async function renewPresence(keepalive = false) {
  if (closed || closing || inactive || providerReturned || presencePending ||
      (!keepalive && performance.now() < nextPresenceAt)) return;
  presencePending = true;
  nextPresenceAt = performance.now() + 10000;
  try {
    const response = await fetch('/_player/presence', {
      method: 'POST', credentials: 'same-origin', cache: 'no-store', keepalive,
      headers: { 'content-type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(4000),
    });
    if (response.ok) nextPresenceAt = performance.now() + 45000;
  } catch {
    // The next scheduled check can retry while the current game stays in place.
  } finally {
    presencePending = false;
  }
}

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

async function heartbeat() {
  if (closed || closing || inactive || providerReturned) return;
  void renewPresence();
  try {
    const response = await requestSession('heartbeat');
    const result = await response.json().catch(() => null);
    if (closed || closing || inactive || providerReturned) return;
    if (response.status === 401 || response.status === 410 ||
        (response.status === 403 && ['PLAYER_BLOCKED', 'PLAYER_PROVIDER_BLOCKED', 'ACTIVE_PLAYER_SESSION_REQUIRED'].includes(result?.error)) ||
        (response.ok && result?.active === false)) {
      inactive = true;
      heartbeatClock.stop();
      frame.remove();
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
    // The heartbeat scheduler retries the same grant. A temporary network
    // error must neither cover the game nor be mistaken for a final denial.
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
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    heartbeatClock.pause();
    void renewPresence(true);
  } else {
    heartbeatClock.wake();
  }
});
window.addEventListener('message', event => {
  if (closed || closing || inactive || providerReturned || event.origin !== location.origin || event.source !== frame.contentWindow ||
      !['nextwin.returned', 'nextwin.exit'].includes(event.data?.type) || event.data.id !== id) return;
  providerReturned = true;
  heartbeatClock.stop();
  frame.remove();
  show('Select Resume game to reconnect.', true);
});
heartbeatClock.start({verified:document.body.dataset.sessionChecked==='true'});

installGameBack({id,frame,exit,requestEnd:()=>requestSession('end',true),onClose(){closed=true;closing=true;heartbeatClock.stop();frame.inert=true;frame.remove();}});
