import { HASH, fail, freeze } from './shared-round-contract.mjs';

/** Decode only pinned native media. Source URLs are provenance, not runtime code. */
export async function loadPopXMedia(manifest, { baseURL, fetcher = globalThis.fetch, imageFactory = () => new Image(), fontFactory = (family, bytes) => new FontFace(family, bytes), fontSet = globalThis.document?.fonts } = {}) {
  if (manifest?.schema !== 'zplay/popx-native-art/v1' || !Array.isArray(manifest.assets) || !manifest.assets.length || typeof baseURL !== 'string') throw fail('POPX_ART_MANIFEST_REQUIRED');
  const bytes = new Map(), images = new Map(), urls = new Map(), names = new Set();
  function dispose() { for (const url of urls.values()) URL.revokeObjectURL(url); urls.clear(); images.clear(); bytes.clear(); }
  try {
    for (const asset of manifest.assets) {
      if (!/^[A-Za-z0-9._-]+$/.test(asset.name ?? '') || names.has(asset.name) || !HASH.test(asset.sha256 ?? '') || !Number.isSafeInteger(asset.bytes) || asset.bytes < 1 || asset.bytes > 33554432 || !['image', 'audio', 'font', 'data'].includes(asset.kind)) throw fail('POPX_ART_PIN_INVALID');
      if (asset.kind === 'data' && !/\.(json|atlas)$/.test(asset.name)) throw fail('POPX_NATIVE_DATA_KIND');
      names.add(asset.name);
    }
    // Four concurrent public media reads; decode completion is the ready gate.
    let cursor = 0;
    async function worker() {
      while (cursor < manifest.assets.length) {
        const asset = manifest.assets[cursor++], url = new URL(asset.file ?? asset.name, baseURL);
        const origin = new URL(baseURL).origin;
        if (url.origin !== origin || url.username || url.password || url.hash) throw fail('POPX_ART_PATH_INVALID');
        const response = await fetcher(url.href, { credentials: 'same-origin', cache: 'force-cache', redirect: 'error' });
        if (!response.ok || response.redirected) throw fail('POPX_ART_HTTP', { asset: asset.name });
        const content = await response.arrayBuffer();
        if (content.byteLength !== asset.bytes) throw fail('POPX_ART_SIZE', { asset: asset.name });
        const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', content)), value => value.toString(16).padStart(2, '0')).join('');
        if (hash !== asset.sha256) throw fail('POPX_ART_HASH', { asset: asset.name });
        bytes.set(asset.name, content);
        if (asset.kind === 'image') {
          const objectURL = URL.createObjectURL(new Blob([content], { type: asset.contentType ?? 'image/png' })); urls.set(asset.name, objectURL);
          const image = imageFactory(); image.src = objectURL;
          if (typeof image.decode !== 'function') throw fail('POPX_IMAGE_DECODE_REQUIRED');
          await image.decode();
          if (!image.naturalWidth || !image.naturalHeight || asset.width && image.naturalWidth !== asset.width || asset.height && image.naturalHeight !== asset.height) throw fail('POPX_ART_DIMENSIONS', { asset: asset.name });
          images.set(asset.name, image);
        } else if (asset.kind === 'font') {
          if (typeof asset.family !== 'string' || !asset.family || !fontSet?.add) throw fail('POPX_FONT_MANIFEST');
          const font = fontFactory(asset.family, content); if (asset.fontWeight) font.weight = asset.fontWeight; await font.load(); fontSet.add(font);
        }
      }
    }
    const results = await Promise.allSettled(Array.from({ length: Math.min(4, manifest.assets.length) }, worker));
    const failed = results.find(result => result.status === 'rejected'); if (failed) throw failed.reason;
    return Object.freeze({ manifest: freeze(structuredClone(manifest)), bytes, images, imageURL: name => urls.get(name) ?? null, dispose });
  } catch (error) { dispose(); throw error; }
}

/** Preserve TexturePacker trimming; cropped pixels keep their original canvas. */
export function drawNativeSprite(context, media, name, x, y, width, height, alpha = 1) {
  const sprite = media.manifest.sprites?.[name];
  if (!sprite || ![0, 90].includes(sprite.rotation ?? 0)) throw fail('POPX_NATIVE_SPRITE_UNMAPPED', { sprite: name });
  const image = media.images.get(sprite.asset);
  if (!image) throw fail('POPX_NATIVE_SPRITE_IMAGE', { sprite: name });
  const frame = sprite.frame ?? { x: 0, y: 0, w: image.naturalWidth, h: image.naturalHeight };
  const source = sprite.sourceSize ?? { w: frame.w, h: frame.h };
  const trimmed = sprite.spriteSourceSize ?? { x: 0, y: 0, w: frame.w, h: frame.h };
  if (![frame.x, frame.y, frame.w, frame.h, source.w, source.h, trimmed.x, trimmed.y, trimmed.w, trimmed.h].every(Number.isFinite) || source.w <= 0 || source.h <= 0 || frame.w <= 0 || frame.h <= 0 || frame.x < 0 || frame.y < 0 || frame.x + frame.w > image.naturalWidth || frame.y + frame.h > image.naturalHeight) throw fail('POPX_NATIVE_SPRITE_BOUNDS');
  context.save(); context.globalAlpha *= alpha;
  const dx = x + trimmed.x / source.w * width, dy = y + trimmed.y / source.h * height, dw = trimmed.w / source.w * width, dh = trimmed.h / source.h * height;
  if (sprite.rotation === 90) { context.translate(dx, dy + dh); context.rotate(-Math.PI / 2); context.drawImage(image, frame.x, frame.y, frame.w, frame.h, 0, 0, dh, dw); }
  else context.drawImage(image, frame.x, frame.y, frame.w, frame.h, dx, dy, dw, dh);
  context.restore();
}
