import { fail } from './shared-round-contract.mjs';
import { compileNativeAnimation, evaluateNativePose, createNativePoseRenderer } from './native-animation.mjs';
import { createNativeSymbolPlacements } from './native-symbol-placement.mjs';

/** Compile hash-verified native data. This module never fetches or runs provider JS. */
export function createPopXAnimationSet(media) {
  const definition = media?.manifest?.animationData;
  if (!definition) return null;
  if (definition.schema !== 'zplay/popx-native-animation-data/v1' || !Array.isArray(definition.rigs)) throw fail('POPX_ANIMATION_DATA_SCHEMA');
  const assets = new Map(media.manifest.assets.map(asset => [asset.name, asset]));
  const rigs = new Map();
  const read = name => {
    if (assets.get(name)?.kind !== 'data' || !media.bytes.has(name)) throw fail('POPX_ANIMATION_DATA_MISSING', { name });
    return new TextDecoder('utf-8', { fatal: true }).decode(media.bytes.get(name));
  };
  for (const item of definition.rigs) {
    if (!/^[a-zA-Z]+$/.test(item.id) || rigs.has(item.id) || !item.pages || !Object.keys(item.pages).length) throw fail('POPX_ANIMATION_RIG');
    for (const name of Object.values(item.pages)) if (assets.get(name)?.kind !== 'image' || !media.images.has(name)) throw fail('POPX_ANIMATION_TEXTURE_MISSING', { name });
    const rig = compileNativeAnimation({ id: item.id, skeleton: JSON.parse(read(item.skeleton)), atlas: read(item.atlas), pages: item.pages,
      importPolicy: 'observed-popx-20261129', profile: item.id });
    rigs.set(item.id, rig);
  }
  const symbolRig = rigs.get('symbols');
  if (!symbolRig) throw fail('POPX_SYMBOL_RIG_REQUIRED');
  const symbols = createNativeSymbolPlacements(symbolRig, definition.placement);
  const painter = createNativePoseRenderer({ images: media.images });
  const framePoses = new Map();
  return {
    rigs, painter,
    beginFrame() { framePoses.clear(); },
    symbol(symbolId, coinValue) {
      const id = symbolId === 'popx_multiplier_coin' ? (coinValue >= 500000 ? 'popx_multiplier_coin_high' : 'popx_multiplier_coin_low') : symbolId;
      const value = symbols.get(id); if (!value) throw fail('POPX_SYMBOL_ANIMATION_UNMAPPED', { symbolId }); return value;
    },
    supported(rigId, animation) { return rigs.get(rigId)?.coverage.clips.find(clip => clip.animation === animation)?.supported === true; },
    duration(rigId, animation) { return rigs.get(rigId)?.animations.get(animation)?.duration ?? null; },
    pose(rigId, animation, timeSeconds = 0, loop = false) {
      const rig = rigs.get(rigId); if (!rig) throw fail('POPX_ANIMATION_RIG_MISSING', { rigId });
      const key = JSON.stringify([rigId, animation, timeSeconds, loop]);
      if (!framePoses.has(key)) framePoses.set(key, evaluateNativePose(rig, { animation, timeSeconds, loop, requireComplete: true }));
      return framePoses.get(key);
    },
    diagnostics() { return { rigs: [...rigs].map(([id, rig]) => ({ id, animations: rig.coverage.clips.length,
      supported: rig.coverage.clips.filter(clip => clip.supported).length })), cachedPixels: painter.cachedPixels,
      painter: painter.diagnostics }; },
    dispose() { painter.clear(); framePoses.clear(); rigs.clear(); },
  };
}
