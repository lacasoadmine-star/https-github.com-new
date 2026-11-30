/**
 * Browser-side public media collector. Run only in a separate official DEMO
 * Playwright session. The input URLs must come from that game's saved
 * observed-public-urls.json, not name-derived route construction.
 *
 * It performs media GETs only, never presses controls or sends game actions.
 * No provider JavaScript source is returned or saved.
 */
export async function collectPublicAssets({page}, observation, {framePath, includeBytes = false} = {}) {
  if (!framePath || !observation.sourceKey || !observation.origin || !observation.pathMarker) {
    throw new Error('An observed dedicated frame and per-game provenance are required');
  }
  const frame = page.frames().find(f => {
    try {
      const u = new URL(f.url());
      return u.origin + u.pathname === framePath;
    } catch { return false; }
  });
  if (!frame) throw new Error('The observed official game frame is not open');
  return frame.evaluate(async ({observation, includeBytes}) => {
    const rows = [...new Map(observation.urls.map(x => [x.url, x])).values()];
    const permitted = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'mp3', 'ogg',
      'wav', 'm4a', 'woff', 'woff2', 'ttf', 'otf', 'atlas', 'skel', 'css']);
    const result = [];
    for (let i = 0; i < rows.length; i += 4) {
      await Promise.all(rows.slice(i, i + 4).map(async row => {
        const u = new URL(row.url);
        const suffix = u.pathname.split('.').at(-1).toLowerCase();
        if (u.protocol !== 'https:' || u.origin !== observation.origin ||
            !u.pathname.includes(observation.pathMarker) || !permitted.has(suffix) ||
            u.username || u.password || u.hash ||
            /[?&](?:token|session|auth|key|signature)=/i.test(u.search)) {
          throw new Error('URL is outside the recorded game media boundary');
        }
        try {
          const response = await fetch(u.href, {method: 'GET', credentials: 'omit'});
          if (!response.ok) {
            result.push({...row, status: response.status, collectorInitiated: true});
            return;
          }
          const bytes = new Uint8Array(await response.arrayBuffer());
          const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
          const sha256 = [...digest].map(n => n.toString(16).padStart(2, '0')).join('');
          const entry = {...row, status: response.status, bytes: bytes.length, sha256,
            type: response.headers.get('content-type'), fetchedAt: new Date().toISOString()};
          if (includeBytes) {
            let value = '';
            for (let j = 0; j < bytes.length; j += 16384) {
              value += String.fromCharCode(...bytes.subarray(j, j + 16384));
            }
            entry.base64 = btoa(value);
          }
          result.push(entry);
        } catch (error) {
          result.push({...row, error: String(error).slice(0, 200), collectorInitiated: true});
        }
      }));
    }
    return result.sort((a, b) => a.url.localeCompare(b.url));
  }, {observation, includeBytes});
}
