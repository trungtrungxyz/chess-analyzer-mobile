/**
 * Phát hiện đặc điểm chiến thuật (quân treo, đòn đôi, chiếu hết, vật chất, PV swing).
 */
import { Chess } from "chess.js";

export const VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
export const PNAME = { p: "Tốt", n: "Mã", b: "Tượng", r: "Xe", q: "Hậu", k: "Vua" };
export const COLOR_NAME = { w: "Trắng", b: "Đen" };

export function material(chess, color) {
  let tot = 0;
  for (const row of chess.board()) {
    for (const sq of row) {
      if (sq && sq.color === color && sq.type !== "k") tot += VALUES[sq.type];
    }
  }
  return tot;
}

export function materialDiff(chess, color) {
  return material(chess, color) - material(chess, color === "w" ? "b" : "w");
}

export function nonPawnCount(chess) {
  let n = 0;
  for (const row of chess.board()) {
    for (const sq of row) {
      if (sq && sq.type !== "p" && sq.type !== "k") n++;
    }
  }
  return n;
}

export function flipTurnFen(fen) {
  const parts = fen.split(" ");
  parts[1] = parts[1] === "w" ? "b" : "w";
  parts[3] = "-";
  return parts.join(" ");
}

export function hangingPieces(chess, color, minVal = 1) {
  const opp = color === "w" ? "b" : "w";
  const b = chess.turn() === opp ? new Chess(chess.fen()) : (() => {
    try { return new Chess(flipTurnFen(chess.fen())); } catch { return null; }
  })();
  if (!b) return [];
  const moves = b.moves({ verbose: true });
  const out = [];
  const seen = new Set();
  for (const m of moves) {
    if (!m.captured || seen.has(m.to)) continue;
    const val = VALUES[m.captured] || 0;
    if (val < minVal) continue;
    seen.add(m.to);
    // Ước lượng trao đổi đơn giản: nếu quân ăn nhỏ hơn quân bị ăn, hoặc ô không được bảo vệ
    const atkVal = VALUES[m.piece] || 0;
    const b2 = new Chess(b.fen());
    b2.move(m);
    const recaptures = b2.moves({ verbose: true }).filter((x) => x.to === m.to);
    const gain = recaptures.length === 0 ? val : Math.max(0, val - atkVal);
    if (gain > 0) out.push({ sq: m.to, type: m.captured, gain });
  }
  return out;
}

export function forkTargets(chessAfter, square) {
  const p = chessAfter.get(square);
  if (!p) return [];
  const myVal = VALUES[p.type];
  const opp = p.color === "w" ? "b" : "w";
  let b;
  try {
    b = chessAfter.turn() === p.color ? new Chess(chessAfter.fen()) : new Chess(flipTurnFen(chessAfter.fen()));
  } catch {
    return [];
  }
  const targets = [];
  const seen = new Set();
  for (const m of b.moves({ square, verbose: true })) {
    if (m.captured && !seen.has(m.to)) {
      seen.add(m.to);
      const tv = VALUES[m.captured];
      if (tv > myVal || m.captured === "k") targets.push({ sq: m.to, type: m.captured });
    }
  }
  // Nếu đang chiếu Vua thì Vua cũng là một mục tiêu
  if (chessAfter.inCheck()) {
    for (const row of chessAfter.board()) {
      for (const cell of row) {
        if (cell && cell.color === opp && cell.type === "k") {
          if (!seen.has(cell.square)) targets.push({ sq: cell.square, type: "k" });
        }
      }
    }
  }
  return targets.length >= 2 ? targets : [];
}

export function mateInOneMoves(chess) {
  const out = [];
  for (const m of chess.moves({ verbose: true })) {
    const b = new Chess(chess.fen());
    b.move(m);
    if (b.isCheckmate()) out.push(m);
  }
  return out;
}

export function pvMaterialSwing(fen, pvUcis, color, plies = 8) {
  const b = new Chess(fen);
  const start = materialDiff(b, color);
  for (const uci of (pvUcis || []).slice(0, plies)) {
    try {
      b.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined });
    } catch {
      break;
    }
  }
  return materialDiff(b, color) - start;
}

export function isPassedPawn(chess, sq, color) {
  const f = sq.charCodeAt(0) - 97;
  const r = parseInt(sq[1], 10);
  const opp = color === "w" ? "b" : "w";
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== opp || cell.type !== "p") continue;
      const cf = cell.square.charCodeAt(0) - 97;
      const cr = parseInt(cell.square[1], 10);
      if (Math.abs(cf - f) <= 1 && (color === "w" ? cr > r : cr < r)) return false;
    }
  }
  return true;
}
