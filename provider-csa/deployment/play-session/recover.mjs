import { beginPlay } from '/csa-assets-r3/preferences.mjs?v=play-session-20261206-r3';

const retry = document.getElementById('retry-play');
const status = document.getElementById('connection');

retry.addEventListener('click', async () => {
  retry.disabled = true;
  try {
    await beginPlay(location.pathname);
  } catch (error) {
    status.textContent = error.message;
    retry.disabled = false;
  }
});
