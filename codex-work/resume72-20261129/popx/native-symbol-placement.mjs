import { evaluateNativePose, nativeSymbolAnimationSpecs } from './native-animation.mjs';

const need = (value, code) => { if (!value) throw Error(code); };
const downBounds = bounds => {
  need(bounds && [bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite)
    && bounds.width > 0 && bounds.height > 0, 'POPX_NATIVE_ANCHOR_REQUIRED');
  return { x: bounds.x, y: -bounds.y - bounds.height, w: bounds.width, h: bounds.height };
};

/** Known-clip placement from the pinned public source's measured-anchor branch.
 * Scale stays fixed; live bottom registration is a translation, not a refit.
 * Missing anchors are refused rather than emulating an unobserved fallback.
 */
export function createNativeSymbolPlacements(rig, configuration) {
  need(configuration?.sourceSha256 === '29d0301e4fb135a5e0f36c6635fbdc900c7980eb5fbe36a5fad90ad590e5a2df'
    && configuration.symbolFill === 1.1 && configuration.tunedAtBoardWidth === 836
    && configuration.offsetX === -1 && configuration.offsetY === 6
    && Array.isArray(configuration.tweaks) && configuration.tweaks.length === 11, 'POPX_NATIVE_PLACEMENT_REFERENCE');
  const values = new Map();
  for (const [id, spec] of Object.entries(nativeSymbolAnimationSpecs)) {
    const tweak = configuration.tweaks.find(value => value.id === spec.nativeIndex);
    need(tweak && [tweak.offsetX, tweak.offsetY, tweak.scale].every(Number.isFinite) && tweak.scale > 0, 'POPX_NATIVE_SYMBOL_TUNING');
    const pop = evaluateNativePose(rig, { animation: spec.pop, timeSeconds: 0 });
    const bounce = evaluateNativePose(rig, { animation: spec.bounce, timeSeconds: 0 });
    const drop = evaluateNativePose(rig, { animation: spec.drop,
      timeSeconds: Math.max(0, rig.animations.get(spec.drop).duration - .001) });
    const reference = downBounds(pop.bounds), rest = { drop: downBounds(drop.bounds), bounce: downBounds(bounce.bounds) };
    values.set(id, {
      ...spec, id, explosion: spec.pop, settledPose: bounce, reference, rest,
      place({ phase, pose, centerX, centerY, box, boardWidth, settled = false }) {
        need([centerX, centerY, box, boardWidth].every(Number.isFinite) && box > 0 && boardWidth > 0, 'POPX_NATIVE_CELL_PLACEMENT');
        const scale = box * configuration.symbolFill * (spec.nativeIndex >= 9 ? 1.2 : 1) * tweak.scale / Math.max(reference.w, reference.h);
        const k = boardWidth / configuration.tunedAtBoardWidth;
        const anchor = phase === 'drop' || phase === 'bounce' ? rest[phase] : reference;
        let x = centerX + (configuration.offsetX + tweak.offsetX) * k - (anchor.x + anchor.w / 2) * scale;
        let y = centerY + (configuration.offsetY + tweak.offsetY) * k - (anchor.y + anchor.h / 2) * scale;
        if (!settled && (phase === 'drop' || phase === 'bounce')) {
          const live = downBounds(pose.bounds);
          y -= (live.y + live.h - anchor.y - anchor.h) * scale;
        }
        const transform = [scale, 0, 0, -scale, x, y];
        const primary = pose.commands.find(command => command.slot === spec.slot && command.attachment === spec.attachment);
        let labelX = centerX, labelY = centerY;
        if (primary) {
          const xs = primary.vertices.filter((_, index) => index % 2 === 0), ys = primary.vertices.filter((_, index) => index % 2 === 1);
          labelX = x + (Math.min(...xs) + Math.max(...xs)) / 2 * scale;
          labelY = y - (Math.min(...ys) + Math.max(...ys)) / 2 * scale;
        }
        return { transform, labelX, labelY, scale };
      },
    });
  }
  return values;
}
