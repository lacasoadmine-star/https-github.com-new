import { fail, same, validateSnapshot, modelIdentity } from './shared-round-contract.mjs';
import { drawNativeSprite } from './popx-media.mjs';
import { fitPopXBoard, fitPopXSymbol, cascadeMotion, multiplierText } from './popx-presentation.mjs';

export class PopXRenderer {
  constructor(canvas, { media, model, audio = null, clock = () => performance.now(), reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true, onError = () => {} } = {}) {
    this.canvas = canvas; this.context = canvas.getContext('2d'); this.media = media; this.model = modelIdentity(model);
    this.audio = audio; this.clock = clock; this.onError = onError; this.snapshot = null; this.motion = null; this.active = true; this.startedAt = 0; this.frame = 0; this.disposed = false;
    const layout = media?.manifest?.layout;
    if (!this.context || !layout?.design || !layout.grid || !layout.frame || !media.manifest.symbols) throw fail('POPX_NATIVE_LAYOUT_REQUIRED');
    this.layout = layout;
    this.reducedMotion = reducedMotion;
  }
  resize(width, height, pixelRatio = globalThis.devicePixelRatio || 1) {
    this.width = width; this.height = height;
    this.pixelRatio = Math.min(3, Math.max(1, pixelRatio));
    this.canvas.width = Math.round(width * this.pixelRatio); this.canvas.height = Math.round(height * this.pixelRatio);
    this.canvas.style.width = width + 'px'; this.canvas.style.height = height + 'px';
    this.bounds = fitPopXBoard({ width, height, designWidth: this.layout.design.w, designHeight: this.layout.design.h, frameHeight: this.layout.frame.h, frameTop: this.layout.frame.y, portrait: width < 700 }); this.render();
  }
  setSnapshot(raw) {
    const next = validateSnapshot(raw, this.model), before = this.snapshot;
    if (before && next.account_scope === before.account_scope && next.revision < before.revision) return;
    if (before && next.account_scope === before.account_scope && same(before.round, next.round)) { this.snapshot = next; this.render(); return; }
    this.motion = null;
    if (!this.reducedMotion && before && next.round && before.round && next.round.version !== before.round.version) {
      try { this.motion = cascadeMotion(before.round, next.round); } catch (error) { this.onError(error); }
    }
    this.snapshot = next; this.startedAt = this.clock();
    if (this.motion && this.active) this.audio?.cue('cascade');
    this.render(); this.schedule();
  }
  sprite(name, box, alpha = 1) { drawNativeSprite(this.context, this.media, name, box.x, box.y, box.w, box.h, alpha); }
  symbol(symbolId, row, col, { alpha = 1, size = 1, coinValue = null } = {}) {
    const mapping = this.media.manifest.symbols[symbolId];
    if (!mapping || !mapping.provenance) throw fail('POPX_SYMBOL_ART_UNMAPPED', { symbolId });
    if (mapping.role === 'multiplier_coin' && (!Number.isSafeInteger(coinValue) || coinValue < 10000)) throw fail('POPX_COIN_VALUE_REQUIRED');
    if (mapping.role !== 'multiplier_coin' && coinValue !== null) throw fail('POPX_COIN_ROLE_MISMATCH');
    const spriteName = mapping.role === 'multiplier_coin' ? (coinValue >= 500000 ? mapping.highSprite : mapping.lowSprite) : mapping.sprite;
    const source = this.media.manifest.sprites[spriteName]?.sourceSize;
    if (!source) throw fail('POPX_SYMBOL_ART_UNMAPPED', { symbolId });
    const grid = this.layout.grid, cellWidth = grid.w / 6, cellHeight = grid.h / 5;
    const { width: w, height: h } = fitPopXSymbol({ cellWidth, cellHeight, sourceWidth: source.w, sourceHeight: source.h, roleScale: mapping.scale ?? 1, animationScale: size });
    const x = grid.x + (col + 0.5) * cellWidth, y = grid.y + (row + 0.5) * cellHeight + (this.layout.symbolNudgeCSS ?? 0) / this.bounds.scale;
    this.sprite(spriteName, { x: x - w / 2, y: y - h / 2, w, h }, alpha);
    if (mapping.role === 'multiplier_coin') this.number((coinValue / 10000).toFixed(coinValue % 10000 === 0 ? 0 : 2) + 'x', { x, y, height: cellHeight * 0.27, maxWidth: cellWidth * 0.8 }, alpha);
  }
  number(value, box, alpha = 1) {
    const glyphs = this.layout.numberGlyphs;
    if (!glyphs || ![...value].every(char => glyphs[char])) return;
    const widths = [...value].map(char => { const size = this.media.manifest.sprites[glyphs[char]].sourceSize; return size.w / size.h * box.height; });
    const scale = Math.min(1, (box.maxWidth ?? Infinity) / widths.reduce((a, b) => a + b, 0));
    let left = box.x - widths.reduce((a, b) => a + b, 0) * scale / 2;
    [...value].forEach((char, index) => { this.sprite(glyphs[char], { x: left, y: box.y - box.height * scale / 2, w: widths[index] * scale, h: box.height * scale }, alpha); left += widths[index] * scale; });
  }
  layer(layer) {
    if (layer.sprite) this.sprite(layer.sprite, layer);
  }
  render() {
    if (this.disposed || !this.bounds) return;
    const context = this.context, bounds = this.bounds, round = this.snapshot?.round;
    context.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0); context.clearRect(0, 0, this.width, this.height);
    context.save(); context.translate(bounds.x, bounds.y); context.scale(bounds.scale, bounds.scale);
    try {
      const layout = this.layout;
      for (const layer of layout.back ?? []) this.layer(layer);
      this.sprite(layout.frame.sprite, layout.frame);
      if (round?.board) {
        context.save(); context.beginPath(); context.rect(layout.grid.x, layout.grid.y, layout.grid.w, layout.grid.h); context.clip();
        try {
        const elapsed = this.clock() - this.startedAt, popMs = layout.animation?.popMs ?? 140, fallMs = layout.animation?.fallMs ?? 300;
        if (this.motion && elapsed < popMs + fallMs) {
          const progress = Math.min(1, Math.max(0, (elapsed - popMs) / fallMs)), eased = 1 - (1 - progress) ** 3;
          if (elapsed < popMs) for (const item of this.motion.removed) this.symbol(item.symbolId, item.row, item.col, { alpha: Math.max(0, 1 - elapsed / popMs), size: 1 + elapsed / popMs * 0.18, coinValue: item.coin_value });
          for (const move of this.motion.moves) this.symbol(move.symbolId, move.from.row + (move.to.row - move.from.row) * eased, move.from.col, { coinValue: move.coin_value });
          if (elapsed >= popMs) for (const item of this.motion.spawned) this.symbol(item.symbolId, item.to.row - (5 - item.to.row) * (1 - eased), item.to.col, { coinValue: item.coin_value });
        } else {
          this.motion = null;
          round.board.forEach((row, rowIndex) => row.forEach((symbol, colIndex) => this.symbol(symbol, rowIndex, colIndex, { coinValue: round.coin_values?.[rowIndex]?.[colIndex] ?? null })));
        }
        } finally { context.restore(); }
      }
      for (const layer of layout.front ?? []) this.layer(layer);
      if (round && layout.multiplier) {
        if (round.multiplier_bps === 0 && layout.noPop) this.sprite(layout.noPop.sprite, layout.noPop);
        else this.number(multiplierText(round.multiplier_bps), layout.multiplier);
        if (Number.isSafeInteger(round.stage_multiplier_bps) && round.stage_multiplier_bps > 0 && layout.stageMultiplier) this.number(multiplierText(round.stage_multiplier_bps), layout.stageMultiplier);
      }
    } catch (error) { this.onError(error); }
    finally { context.restore(); }
  }
  schedule() {
    if (this.frame || !this.active || this.disposed || this.reducedMotion || !this.motion) return;
    this.frame = requestAnimationFrame(() => { this.frame = 0; this.render(); this.schedule(); });
  }
  pause() { this.active = false; if (this.frame) cancelAnimationFrame(this.frame); this.frame = 0; this.motion = null; this.audio?.setSuspended(true); }
  resume() { if (this.disposed) return; this.active = true; this.audio?.setSuspended(false); this.render(); this.schedule(); }
  dispose() { this.pause(); this.disposed = true; this.snapshot = null; }
}
