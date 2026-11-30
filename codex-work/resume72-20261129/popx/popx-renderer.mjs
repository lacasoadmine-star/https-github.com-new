import { fail, same, validateSnapshot, modelIdentity } from './shared-round-contract.mjs';
import { drawNativeSprite } from './popx-media.mjs';
import { fitPopXBoard, fitPopXSymbol, cascadeMotion, multiplierText } from './popx-presentation.mjs';
import { createPopXAnimationSet } from './popx-animation-set.mjs';
import { nativeFooterIdle, planNativeCashoutWindow } from './native-animation.mjs';

export class PopXRenderer {
  constructor(canvas, { media, model, audio = null, clock = () => performance.now(), reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true, onError = () => {} } = {}) {
    this.canvas = canvas; this.context = canvas.getContext('2d'); this.media = media; this.model = modelIdentity(model);
    this.audio = audio; this.clock = clock; this.onError = onError; this.snapshot = null; this.motion = null; this.active = true; this.startedAt = 0; this.frame = 0; this.disposed = false;
    const layout = media?.manifest?.layout;
    if (!this.context || !layout?.design || !layout.grid || !layout.frame || !media.manifest.symbols) throw fail('POPX_NATIVE_LAYOUT_REQUIRED');
    this.layout = layout;
    this.reducedMotion = reducedMotion;
    this.animationSet = createPopXAnimationSet(media);
    this.nativeFrameCount = 0; this.nativeEventCount = 0; this.nativeLastClips = new Set();
    this.serverObservedAt = 0; this.nativeFault = null;
    if (this.animationSet) {
      const cells = media.manifest.animationData.cellReference;
      if (!cells || ![cells.referenceBoardWidth, cells.stepX, cells.stepY, cells.box].every(value => Number.isFinite(value) && value > 0)
        || ![cells.firstCenterX, cells.firstCenterY].every(Number.isFinite)) throw fail('POPX_NATIVE_CELL_REFERENCE');
      const ratio = this.layout.frame.w / cells.referenceBoardWidth;
      this.nativeCells = { x: this.layout.frame.x + cells.firstCenterX * ratio,
        y: this.layout.frame.y + cells.firstCenterY * ratio, stepX: cells.stepX * ratio,
        stepY: cells.stepY * ratio, box: cells.box * ratio };
      const idle = nativeFooterIdle(this.animationSet.rigs.get('footer'));
      const frame = idle.commands.find(command => command.slot === 'Frame');
      if (!frame) throw fail('POPX_NATIVE_FOOTER_FRAME');
      const xs = frame.vertices.filter((_, index) => index % 2 === 0), ys = frame.vertices.filter((_, index) => index % 2 === 1);
      this.nativeFooter = { idle, x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
    }
  }
  resize(width, height, pixelRatio = globalThis.devicePixelRatio || 1) {
    this.boardCache = null;
    this.width = width; this.height = height;
    this.pixelRatio = Math.min(3, Math.max(1, pixelRatio));
    this.canvas.width = Math.round(width * this.pixelRatio); this.canvas.height = Math.round(height * this.pixelRatio);
    this.canvas.style.width = width + 'px'; this.canvas.style.height = height + 'px';
    this.bounds = fitPopXBoard({ width, height, designWidth: this.layout.design.w, designHeight: this.layout.design.h, frameHeight: this.layout.frame.h, frameTop: this.layout.frame.y, portrait: width < 700 }); this.render();
  }
  setSnapshot(raw) {
    const next = validateSnapshot(raw, this.model), before = this.snapshot;
    const sameSession = !!before && next.account_scope === before.account_scope && next.sessionId === before.sessionId;
    if (sameSession && next.revision < before.revision) return;
    // Either side may legitimately have no active round (e.g. a new Player session).
    if (sameSession && before.round && next.round && before.round.round_id === next.round.round_id && next.round.version < before.round.version) return;
    // Never reuse a rendered board or animate a transition across Player sessions.
    if (before && !sameSession) this.boardCache = null;
    this.serverObservedAt = this.clock();
    if (sameSession && same(before.round, next.round)) { this.snapshot = next; this.render(); return; }
    this.motion = null;
    if (!this.reducedMotion && sameSession && next.round && before.round && next.round.version !== before.round.version) {
      try { this.motion = cascadeMotion(before.round, next.round); } catch (error) { this.onError(error); }
    }
    this.snapshot = next; this.startedAt = this.clock();
    this.nativeLastClips.clear(); this.nativeFault = null;
    if (this.animationSet && next.round) this.nativeEventCount++;
    if (this.motion && this.active) this.audio?.cue('cascade');
    this.render(); this.schedule();
  }
  sprite(name, box, alpha = 1) { drawNativeSprite(this.context, this.media, name, box.x, box.y, box.w, box.h, alpha); }
  symbol(symbolId, row, col, { alpha = 1, size = 1, coinValue = null, nativePhase = null, nativeTime = 0 } = {}) {
    const mapping = this.media.manifest.symbols[symbolId];
    if (!mapping || !mapping.provenance) throw fail('POPX_SYMBOL_ART_UNMAPPED', { symbolId });
    if (mapping.role === 'multiplier_coin' && (!Number.isSafeInteger(coinValue) || coinValue < 10000)) throw fail('POPX_COIN_VALUE_REQUIRED');
    if (mapping.role !== 'multiplier_coin' && coinValue !== null) throw fail('POPX_COIN_ROLE_MISMATCH');
    const spriteName = mapping.role === 'multiplier_coin' ? (coinValue >= 500000 ? mapping.highSprite : mapping.lowSprite) : mapping.sprite;
    const source = this.media.manifest.sprites[spriteName]?.sourceSize;
    if (!source) throw fail('POPX_SYMBOL_ART_UNMAPPED', { symbolId });
    const grid = this.layout.grid, cellWidth = grid.w / 6, cellHeight = grid.h / 5;
    const { width: w, height: h } = fitPopXSymbol({ cellWidth, cellHeight, sourceWidth: source.w, sourceHeight: source.h, roleScale: mapping.scale ?? 1, animationScale: size });
    let x = grid.x + (col + 0.5) * cellWidth, y = grid.y + (row + 0.5) * cellHeight + (this.layout.symbolNudgeCSS ?? 0) / this.bounds.scale;
    if (this.animationSet) {
      const phase = nativePhase ?? 'bounce';
      const symbol = this.animationSet.symbol(symbolId, coinValue), clip = symbol[phase];
      if (!clip || !this.animationSet.supported('symbols', clip)) throw fail('POPX_NATIVE_CLIP_REQUIRED', { clip });
      const pose = nativePhase ? this.animationSet.pose('symbols', clip, nativeTime) : symbol.settledPose;
      const cells = this.nativeCells;
      const placement = symbol.place({ phase, pose, centerX: cells.x + col * cells.stepX,
        centerY: cells.y + row * cells.stepY, box: cells.box, boardWidth: this.layout.frame.w, settled: !nativePhase });
      this.animationSet.painter.draw(this.context, pose, { transform: placement.transform, alpha });
      x = placement.labelX; y = placement.labelY;
      if (nativePhase) this.nativeLastClips.add(clip);
    } else this.sprite(spriteName, { x: x - w / 2, y: y - h / 2, w, h }, alpha);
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
  nativeWindow() {
    if (!this.animationSet || !this.snapshot?.round) return { mode: 'idle' };
    return planNativeCashoutWindow({ phase: this.snapshot.round.phase, cashout_window: this.snapshot.round.cashout_window,
      serverNowMs: this.snapshot.server_now + Math.floor(Math.max(0, this.clock() - this.serverObservedAt)) });
  }
  nativeTimings() {
    if (!this.animationSet || !this.motion) return null;
    const symbols = [...this.motion.moves, ...this.motion.spawned].map(item => this.animationSet.symbol(item.symbolId, item.coin_value));
    const fallMs = Math.max(...symbols.map(symbol => this.animationSet.duration('symbols', symbol.drop) * 1000), 0);
    const bounceMs = Math.max(...symbols.map(symbol => this.animationSet.duration('symbols', symbol.bounce) * 1000), 0);
    const explosionMs = Math.max(...this.motion.removed.map(item => this.animationSet.duration('symbols', this.animationSet.symbol(item.symbolId, item.coin_value).explosion) * 1000), 0);
    const popMs = this.layout.animation?.popMs ?? 140;
    return { popMs, fallMs, bounceMs, totalMs: Math.max(explosionMs, popMs + fallMs + bounceMs) };
  }
  drawNativeFooter() {
    const window = this.nativeWindow(), frame = this.layout.front.find(layer => layer.sprite === 'ui-Frame');
    const scale = frame.w / 384, x = frame.x + frame.w / 2, y = frame.y + frame.h / 2;
    let pose = this.nativeFooter.idle;
    if (!this.reducedMotion && window.mode === 'window') {
      const duration = window.closesAtMs - window.opensAtMs;
      const progress = Math.max(0, Math.min(1, 1 - window.remainingMs / duration));
      pose = this.animationSet.pose('footer', 'Loader_Frame', progress * this.animationSet.duration('footer', 'Loader_Frame'));
      this.nativeLastClips.add('Loader_Frame');
    }
    this.animationSet.painter.draw(this.context, pose, { transform: [scale, 0, 0, -scale, x - this.nativeFooter.x * scale, y + this.nativeFooter.y * scale] });
  }
  nativeDiagnostics() {
    return { active: this.active, frameCount: this.nativeFrameCount, events: this.nativeEventCount,
      lastClips: [...this.nativeLastClips], fault: this.nativeFault, window: this.nativeWindow().mode,
      motion: this.motion ? { moves: this.motion.moves.length, removed: this.motion.removed.length, spawned: this.motion.spawned.length } : null };
  }
  boardCacheKey(round) {
    return round?.board ? JSON.stringify([round.round_id, round.board, round.coin_values ?? null]) : null;
  }
  drawCachedBoard(round) {
    const cached = this.boardCache;
    if (!cached || cached.key !== this.boardCacheKey(round)) return false;
    const context = this.context;
    context.save(); context.setTransform(1, 0, 0, 1, 0, 0);
    context.drawImage(cached.canvas, cached.x, cached.y); context.restore();
    return true;
  }
  cacheSettledBoard(round) {
    if (!this.animationSet || this.nativeFault) return;
    const bounds = this.bounds, grid = this.layout.grid, ratio = this.pixelRatio;
    const x = Math.max(0, Math.floor((bounds.x + grid.x * bounds.scale) * ratio));
    const y = Math.max(0, Math.floor((bounds.y + grid.y * bounds.scale) * ratio));
    const right = Math.min(this.canvas.width, Math.ceil((bounds.x + (grid.x + grid.w) * bounds.scale) * ratio));
    const bottom = Math.min(this.canvas.height, Math.ceil((bounds.y + (grid.y + grid.h) * bounds.scale) * ratio));
    const width = right - x, height = bottom - y;
    if (width <= 0 || height <= 0 || width * height > 4 * 1024 * 1024) return;
    const canvas = this.canvas.ownerDocument.createElement('canvas'); canvas.width = width; canvas.height = height;
    canvas.getContext('2d').drawImage(this.canvas, x, y, width, height, 0, 0, width, height);
    this.boardCache = { key: this.boardCacheKey(round), canvas, x, y };
  }
  render() {
    if (this.disposed || !this.active || !this.bounds) return;
    this.nativeFrameCount++;
    this.animationSet?.beginFrame();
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
        const elapsed = this.clock() - this.startedAt, native = this.nativeTimings(), popMs = native?.popMs ?? layout.animation?.popMs ?? 140, fallMs = native?.fallMs ?? layout.animation?.fallMs ?? 300;
        if (this.motion && elapsed < (native?.totalMs ?? popMs + fallMs)) {
          const progress = Math.min(1, Math.max(0, (elapsed - popMs) / fallMs)), eased = 1 - (1 - progress) ** 3;
          if (native) {
            for (const item of this.motion.removed) {
              const clip = this.animationSet.symbol(item.symbolId, item.coin_value).explosion;
              if (elapsed < this.animationSet.duration('symbols', clip) * 1000) this.symbol(item.symbolId, item.row, item.col, { coinValue: item.coin_value, nativePhase: 'explosion', nativeTime: elapsed / 1000 });
            }
          } else if (elapsed < popMs) for (const item of this.motion.removed) this.symbol(item.symbolId, item.row, item.col, { alpha: Math.max(0, 1 - elapsed / popMs), size: 1 + elapsed / popMs * 0.18, coinValue: item.coin_value });
          const phase = elapsed < popMs + fallMs ? 'drop' : 'bounce', nativeTime = Math.max(0, elapsed - popMs - (phase === 'bounce' ? fallMs : 0)) / 1000;
          for (const move of this.motion.moves) this.symbol(move.symbolId, move.from.row + (move.to.row - move.from.row) * eased, move.from.col, { coinValue: move.coin_value, nativePhase: native ? phase : null, nativeTime });
          if (elapsed >= popMs) for (const item of this.motion.spawned) this.symbol(item.symbolId, item.to.row - (5 - item.to.row) * (1 - eased), item.to.col, { coinValue: item.coin_value, nativePhase: native ? phase : null, nativeTime });
        } else {
          this.motion = null;
          if (!this.animationSet || !this.drawCachedBoard(round)) {
            round.board.forEach((row, rowIndex) => row.forEach((symbol, colIndex) => this.symbol(symbol, rowIndex, colIndex, { coinValue: round.coin_values?.[rowIndex]?.[colIndex] ?? null })));
            this.cacheSettledBoard(round);
          }
        }
        } finally { context.restore(); }
      }
      if (this.animationSet) this.drawNativeFooter();
      else for (const layer of layout.front ?? []) this.layer(layer);
      if (round && layout.multiplier) {
        if (round.multiplier_bps === 0 && layout.noPop) this.sprite(layout.noPop.sprite, layout.noPop);
        else this.number(multiplierText(round.multiplier_bps), layout.multiplier);
        if (Number.isSafeInteger(round.stage_multiplier_bps) && round.stage_multiplier_bps > 0 && layout.stageMultiplier) this.number(multiplierText(round.stage_multiplier_bps), layout.stageMultiplier);
      }
    } catch (error) { this.nativeFault = error.code ?? error.message; this.motion = null; this.onError(error); }
    finally { context.restore(); }
  }
  schedule() {
    const window = this.nativeWindow();
    const windowPending = window.mode === 'window' || window.reason === 'WINDOW_NOT_OPEN';
    if (this.frame || !this.active || this.disposed || this.reducedMotion || this.nativeFault || (!this.motion && !windowPending)) return;
    this.frame = requestAnimationFrame(() => { this.frame = 0; this.render(); this.schedule(); });
  }
  pause() { this.active = false; if (this.frame) cancelAnimationFrame(this.frame); this.frame = 0; this.motion = null; this.audio?.setSuspended(true); }
  resume() { if (this.disposed) return; this.active = true; this.audio?.setSuspended(false); this.render(); this.schedule(); }
  dispose() { this.pause(); this.disposed = true; this.snapshot = null; this.boardCache = null; this.animationSet?.dispose(); }
}
