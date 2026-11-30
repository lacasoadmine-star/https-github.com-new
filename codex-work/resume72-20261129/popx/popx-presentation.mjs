import { fail, freeze, copy, minor } from './shared-round-contract.mjs';

export function fitPopXBoard({ width, height, designWidth, designHeight, frameHeight = 860, frameTop = designHeight - frameHeight, portrait = width < 700 }) {
  if (![width, height, designWidth, designHeight, frameHeight].every(value => Number.isFinite(value) && value > 0) || !Number.isFinite(frameTop) || frameTop < 0 || height <= (portrait ? 8 : 32)) throw fail('POPX_BOARD_LAYOUT');
  // Current native board: 106vw on phones. On desktop the centered margin box
  // includes .16 * boardWidth above the board, inside 8px stage padding; its
  // height constraint leaves a further16px. Decorations use separate headroom.
  const ratio = frameHeight / designWidth;
  const w = portrait ? width * 1.06 : Math.min(width, (height - 32) / (ratio + .16), 760);
  const scale = w / designWidth, boardHeight = frameHeight * scale, marginTop = portrait ? 0 : w * .16;
  const frameY = portrait ? 8 + (height - 8 - boardHeight) / 2 : 8 + (height - 16 - boardHeight - marginTop) / 2 + marginTop;
  return freeze({ x: (width - w) / 2, y: frameY - frameTop * scale, width: w, height: designHeight * scale, scale });
}
/** Current public PNG fallback fit, including transparent-image compensation. */
export function fitPopXSymbol({ cellWidth, cellHeight, sourceWidth, sourceHeight, roleScale = 1, animationScale = 1 }) {
  if (![cellWidth, cellHeight, sourceWidth, sourceHeight, roleScale, animationScale].every(value => Number.isFinite(value) && value > 0)) throw fail('POPX_SYMBOL_LAYOUT');
  const pad = Math.min(cellWidth, cellHeight) * .04;
  const box = Math.min(cellWidth * (1 - 2 * .06) - 2 * pad, cellHeight - 2 * pad);
  const scale = box / Math.max(sourceWidth, sourceHeight) * 1.35 * roleScale * animationScale;
  return freeze({ width: sourceWidth * scale, height: sourceHeight * scale, scale });
}
const validCell = value => value && Number.isInteger(value.row) && value.row >= 0 && value.row < 5 && Number.isInteger(value.col) && value.col >= 0 && value.col < 6;
const key = value => value.row * 6 + value.col;

/** Validate the existing evaluator's movement facts before animating them.
 * No matches, symbol choices, multiplier awards or RNG are computed here. */
export function cascadeMotion(previous, next) {
  if (!previous?.board || !next?.board || previous.round_id !== next.round_id) return null;
  const event = next.transition;
  if (!event) return null;
  if (event.kind !== 'cascade' || event.from_version !== previous.version || event.to_version !== next.version || !Array.isArray(event.removedPositions) || !Array.isArray(event.survivorMoves) || !event.removedPositions.length) throw fail('POPX_CASCADE_EVENT');
  const removed = new Set(), from = new Set(), to = new Set();
  for (const cell of event.removedPositions) {
    if (!validCell(cell) || removed.has(key(cell))) throw fail('POPX_CASCADE_REMOVAL');
    removed.add(key(cell));
  }
  const moves = [];
  for (const move of event.survivorMoves) {
    if (!validCell(move.from) || !validCell(move.to) || move.from.col !== move.to.col || move.to.row < move.from.row || removed.has(key(move.from)) || from.has(key(move.from)) || to.has(key(move.to)) || previous.board[move.from.row][move.from.col] !== move.symbolId || next.board[move.to.row][move.to.col] !== move.symbolId) throw fail('POPX_CASCADE_MOVE');
    const beforeValue = previous.coin_values?.[move.from.row]?.[move.from.col] ?? null, nextValue = next.coin_values?.[move.to.row]?.[move.to.col] ?? null;
    if (beforeValue !== nextValue) throw fail('POPX_CASCADE_COIN_CHANGED');
    from.add(key(move.from)); to.add(key(move.to)); moves.push({ ...copy(move), coin_value: nextValue });
  }
  if (from.size + removed.size !== 30) throw fail('POPX_CASCADE_INCOMPLETE');
  // Survivors must keep their original order and pack down within each column.
  for (let col = 0; col < 6; col++) {
    const column = moves.filter(move => move.from.col === col).sort((a, b) => a.from.row - b.from.row);
    if (column.some((move, index) => move.to.row !== 5 - column.length + index)) throw fail('POPX_CASCADE_GRAVITY');
  }
  const spawned = [];
  for (let row = 0; row < 5; row++) for (let col = 0; col < 6; col++) if (!to.has(row * 6 + col)) spawned.push({ symbolId: next.board[row][col], coin_value: next.coin_values?.[row]?.[col] ?? null, to: { row, col } });
  return freeze({ removed: event.removedPositions.map(cell => ({ ...cell, symbolId: previous.board[cell.row][cell.col], coin_value: previous.coin_values?.[cell.row]?.[cell.col] ?? null })), moves, spawned });
}

export const multiplierText = bps => bps === 0 ? 'No Pop!' : `${(bps / 10000).toFixed(2)}x`;
/** Local AUTO cost preview only. A choice never reserves or spends this amount. */
export function autoplayCost(stake, rounds) {
  if (rounds === null) return '--';
  if (![10, 25, 50].includes(rounds)) throw fail('POPX_AUTOPLAY_SETTINGS');
  const amount = minor(stake) * BigInt(rounds);
  return `${amount / 100n}.${String(amount % 100n).padStart(2, '0')}`;
}
export function ticketButton(panel, currency = 'ETB') {
  if (panel.status === 'sending') return { label: 'Confirming…', amount: null, action: null, disabled: true };
  if (panel.pending) return { label: 'Check request', amount: null, action: 'recover', disabled: !panel.controls.recover };
  if (['queued', 'active'].includes(panel.ticket?.status) && !panel.ticket.allowed_actions.includes(panel.ticket.status === 'queued' ? 'cancel' : 'cashout')) return { label: 'Bet Accepted', amount: `${currency} ${panel.ticket.stake}`, action: null, disabled: true };
  if (panel.ticket?.status === 'queued') return { label: 'Cancel', amount: `${currency} ${panel.ticket.stake}`, action: 'cancel', disabled: !panel.controls.cancel };
  if (panel.ticket?.status === 'active') return { label: 'Cash out', amount: panel.ticket.cashout_amount === null ? null : `${currency} ${panel.ticket.cashout_amount}`, action: 'cashout', disabled: !panel.controls.cashout };
  return { label: 'Bet', amount: panel.draft ? `${currency} ${panel.draft.stake}` : null, action: 'place', disabled: !panel.controls.bet };
}
