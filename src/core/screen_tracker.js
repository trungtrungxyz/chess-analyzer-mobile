/**
 * Tái tạo ván cờ từ chuỗi ảnh bàn cờ 192x192 do Android MediaProjection ghi lại.
 * Sử dụng cùng nguyên lý với bản Desktop: đặc trưng viền Sobel + mặt nạ + độ sáng,
 * thang khoảng cách giữa các loại quân (inter-class dscale), và tìm nước hợp lệ 1-2 ply bằng chess.js.
 */
import { Chess } from "chess.js";

const LABELS = [".", "P", "N", "B", "R", "Q", "K", "p", "n", "b", "r", "q", "k"];
const LIDX = Object.fromEntries(LABELS.map((l, i) => [l, i]));
const FILES = "abcdefgh";

function loadImageData192(base64Jpeg) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = 192;
      c.height = 192;
      const ctx = c.getContext("2d");
      ctx.drawImage(img, 0, 0, 192, 192);
      resolve(ctx.getImageData(0, 0, 192, 192).data);
    };
    img.onerror = reject;
    img.src = "data:image/jpeg;base64," + base64Jpeg;
  });
}

function cellBg(data, x0, y0) {
  const pts = [
    [x0 + 2, y0 + 2], [x0 + 21, y0 + 2],
    [x0 + 2, y0 + 21], [x0 + 21, y0 + 21],
  ];
  const rs = [], gs = [], bs = [];
  for (const [x, y] of pts) {
    const k = (y * 192 + x) * 4;
    rs.push(data[k]); gs.push(data[k + 1]); bs.push(data[k + 2]);
  }
  rs.sort((a, b) => a - b); gs.sort((a, b) => a - b); bs.sort((a, b) => a - b);
  return [(rs[1] + rs[2]) / 2, (gs[1] + gs[2]) / 2, (bs[1] + bs[2]) / 2];
}

/** Trích xuất đặc trưng của 1 ô 24x24 (giảm mẫu 12x12 -> vector 432 chiều) */
function cellFeatures(data, j, i) {
  const x0 = i * 24, y0 = j * 24;
  const [br, bg, bb] = cellBg(data, x0, y0);
  const bgg = 0.299 * br + 0.587 * bg + 0.114 * bb;

  const gray = new Float32Array(24 * 24);
  const mag = new Float32Array(24 * 24);
  for (let y = 0; y < 24; y++) {
    for (let x = 0; x < 24; x++) {
      const k = ((y0 + y) * 192 + (x0 + x)) * 4;
      const r = data[k], g = data[k + 1], b = data[k + 2];
      gray[y * 24 + x] = 0.299 * r + 0.587 * g + 0.114 * b;
      mag[y * 24 + x] = Math.abs(r - br) + Math.abs(g - bg) + Math.abs(b - bb);
    }
  }

  let occCnt = 0, occTotal = 0, lumSum = 0;
  const mask = new Float32Array(24 * 24);
  const edge = new Float32Array(24 * 24);
  for (let y = 3; y < 21; y++) {
    for (let x = 3; x < 21; x++) {
      const idx = y * 24 + x;
      const gx = gray[idx + 1] - gray[idx - 1];
      const gy = gray[idx + 24] - gray[idx - 24];
      const e = Math.hypot(gx, gy);
      edge[idx] = e;
      const m = (mag[idx] > 38 || e > 26) ? 1 : 0;
      mask[idx] = m;
      occTotal++;
      if (m) { occCnt++; lumSum += gray[idx]; }
    }
  }
  const occ = occCnt / occTotal;
  const lum = occCnt ? lumSum / occCnt : bgg;

  // Giảm mẫu vùng tâm 18x18 -> 9x9 (81 * 3 = 243 chiều)
  const feat = new Float32Array(243);
  let ptr = 0;
  for (let by = 0; by < 9; by++) {
    for (let bx = 0; bx < 9; bx++) {
      let se = 0, sm = 0, sa = 0;
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const id = (3 + by * 2 + dy) * 24 + (3 + bx * 2 + dx);
          se += edge[id];
          sm += mask[id];
          sa += gray[id] * mask[id];
        }
      }
      feat[ptr] = Math.min(2, se / 4 / 90);
      feat[ptr + 81] = sm / 4;
      feat[ptr + 162] = (sa / 4 / 255) * 1.4;
      ptr++;
    }
  }
  return { feat, occ, lum };
}

function distL2(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    s += d * d;
  }
  return Math.sqrt(s);
}

function screenToSq(j, i, whiteBottom) {
  return whiteBottom ? (FILES[i] + (8 - j)) : (FILES[7 - i] + (j + 1));
}

function sqToScreen(sq, whiteBottom) {
  const f = sq.charCodeAt(0) - 97;
  const r = parseInt(sq[1], 10) - 1;
  return whiteBottom ? [7 - r, f] : [r, 7 - f];
}

function looksLikeStart(occGrid) {
  const empty = [], pieces = [];
  for (let j = 0; j < 8; j++) {
    for (let i = 0; i < 8; i++) {
      if (j >= 2 && j <= 5) empty.push(occGrid[j][i]);
      else pieces.push(occGrid[j][i]);
    }
  }
  empty.sort((a, b) => a - b);
  pieces.sort((a, b) => a - b);
  const eHi = empty[Math.floor(empty.length * 0.90)];
  const pLo = pieces[Math.floor(pieces.length * 0.10)];
  if (pLo <= eHi + 0.015) return false;
  const thr = (eHi + pLo) / 2;
  let match = 0;
  for (let j = 0; j < 8; j++) {
    for (let i = 0; i < 8; i++) {
      const want = j <= 1 || j >= 6;
      if ((occGrid[j][i] > thr) === want) match++;
    }
  }
  return match >= 60;
}

class MobileRecognizer {
  constructor() {
    this.templates = [];
    this.labels = [];
    this.occThr = 0.08;
    this.dscale = 3.0;
    this.ready = false;
  }

  calibrate(feats) {
    const empty = [], pieces = [];
    let lumBot = 0, lumTop = 0;
    for (let j = 0; j < 8; j++) {
      for (let i = 0; i < 8; i++) {
        if (j >= 2 && j <= 5) empty.push(feats[j][i].occ);
        else pieces.push(feats[j][i].occ);
        if (j >= 6) lumBot += feats[j][i].lum;
        if (j <= 1) lumTop += feats[j][i].lum;
      }
    }
    const eMax = Math.max(...empty), pMin = Math.min(...pieces);
    this.occThr = pMin > eMax ? (eMax + pMin) / 2 : 0.08;
    const whiteBottom = lumBot >= lumTop;

    const start = new Chess();
    this.templates = [];
    this.labels = [];
    for (const j of [0, 1, 6, 7]) {
      for (let i = 0; i < 8; i++) {
        const pc = start.get(screenToSq(j, i, whiteBottom));
        if (!pc) continue;
        const sym = pc.color === "w" ? pc.type.toUpperCase() : pc.type;
        this.templates.push(feats[j][i].feat);
        this.labels.push(sym);
      }
    }

    const inter = [];
    for (let k = 0; k < this.templates.length; k++) {
      let best = Infinity;
      for (let m = 0; m < this.templates.length; m++) {
        if (this.labels[m] !== this.labels[k]) {
          const d = distL2(this.templates[k], this.templates[m]);
          if (d < best) best = d;
        }
      }
      if (Number.isFinite(best)) inter.push(best);
    }
    inter.sort((a, b) => a - b);
    const med = inter.length ? inter[Math.floor(inter.length / 2)] : 5.0;
    this.dscale = Math.max(1.2, med * 0.45);
    this.ready = true;
    return whiteBottom;
  }

  costGrid(feats) {
    const C = Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => new Float32Array(13)));
    const occGrid = Array.from({ length: 8 }, () => new Float32Array(8));
    const thr = this.occThr;
    for (let j = 0; j < 8; j++) {
      for (let i = 0; i < 8; i++) {
        const { feat, occ } = feats[j][i];
        occGrid[j][i] = occ;
        const z = Math.max(-30, Math.min(30, (occ - thr) / Math.max(thr * 0.3, 0.015)));
        const pOcc = 1 / (1 + Math.exp(-z));
        C[j][i][0] = 8 * pOcc;
        const minByLab = new Float32Array(13).fill(4.5);
        for (let k = 0; k < this.templates.length; k++) {
          const li = LIDX[this.labels[k]];
          const d = distL2(this.templates[k], feat) / this.dscale;
          if (d < minByLab[li]) minByLab[li] = d;
        }
        for (let li = 1; li < 13; li++) {
          C[j][i][li] = 8 * (1 - pOcc) + Math.min(minByLab[li], 4.5);
        }
      }
    }
    return { C, occGrid };
  }
}

function boardCostOn(chess, C, whiteBottom, squares) {
  let tot = 0;
  for (const sq of squares) {
    const [j, i] = sqToScreen(sq, whiteBottom);
    const p = chess.get(sq);
    const li = p ? LIDX[p.color === "w" ? p.type.toUpperCase() : p.type] : 0;
    tot += C[j][i][li];
  }
  return tot;
}

function changedSquares(b1, b2) {
  const out = [];
  for (let r = 1; r <= 8; r++) {
    for (let f = 0; f < 8; f++) {
      const sq = FILES[f] + r;
      const p1 = b1.get(sq), p2 = b2.get(sq);
      if ((p1?.type !== p2?.type) || (p1?.color !== p2?.color)) out.push(sq);
    }
  }
  return out;
}

function occMismatchCount(chess, occGrid, thr, whiteBottom) {
  let bad = 0;
  for (let r = 1; r <= 8; r++) {
    for (let f = 0; f < 8; f++) {
      const sq = FILES[f] + r;
      const [j, i] = sqToScreen(sq, whiteBottom);
      if (Boolean(chess.get(sq)) !== (occGrid[j][i] > thr)) bad++;
    }
  }
  return bad;
}

function bestTransition(chess, C, occGrid, thr, whiteBottom) {
  if (occMismatchCount(chess, occGrid, thr, whiteBottom) > 10) return { moves: [], gain: 0 };
  let best = { moves: [], gain: 0 };
  const leg1 = chess.moves({ verbose: true });
  for (const m1 of leg1) {
    const b1 = new Chess(chess.fen());
    b1.move(m1);
    const ch1 = changedSquares(chess, b1);
    const nc1 = boardCostOn(b1, C, whiteBottom, ch1);
    const oc1 = boardCostOn(chess, C, whiteBottom, ch1);
    const d1 = nc1 - oc1;
    if (d1 < best.gain && nc1 / Math.max(1, ch1.length) < 3.4) {
      best = { moves: [m1], gain: d1 };
    }
    if (!b1.isGameOver()) {
      for (const m2 of b1.moves({ verbose: true })) {
        const b2 = new Chess(b1.fen());
        b2.move(m2);
        const ch2 = changedSquares(chess, b2);
        const nc2 = boardCostOn(b2, C, whiteBottom, ch2);
        const oc2 = boardCostOn(chess, C, whiteBottom, ch2);
        const d2 = nc2 - oc2;
        if (d2 < best.gain - 1.5 && nc2 / Math.max(1, ch2.length) < 3.4) {
          best = { moves: [m1, m2], gain: d2 };
        }
      }
    }
  }
  return best;
}

/**
 * Tái tạo danh sách ván cờ từ các khung hình 192x192 đã chụp trên Android.
 */
export async function reconstructGamesFromFrames(base64Frames, defaultResult = "*") {
  const rec = new MobileRecognizer();
  const games = [];
  let board = new Chess();
  let active = false;
  let whiteBottom = true;
  let moves = [];

  const flushGame = (res) => {
    if (active && moves.length >= 2) {
      const g = new Chess();
      for (const m of moves) g.move(m);
      const result = g.isCheckmate() ? (g.turn() === "w" ? "0-1" : "1-0") : (g.isDraw() ? "1/2-1/2" : res);
      games.push({ pgn: g.pgn(), nMoves: moves.length, whiteBottom, result });
    }
    active = false;
    moves = [];
    board = new Chess();
  };

  for (const b64 of base64Frames) {
    const data = await loadImageData192(b64);
    const feats = Array.from({ length: 8 }, (_, j) => Array.from({ length: 8 }, (__, i) => cellFeatures(data, j, i)));
    const occGrid = feats.map((row) => row.map((c) => c.occ));

    if (looksLikeStart(occGrid) && (!active || moves.length >= 2)) {
      if (active) flushGame("*");
      whiteBottom = rec.calibrate(feats);
      board = new Chess();
      moves = [];
      active = true;
      continue;
    }
    if (!active || !rec.ready) continue;

    const { C, occGrid: og } = rec.costGrid(feats);
    const { moves: found, gain } = bestTransition(board, C, og, rec.occThr, whiteBottom);
    if (found.length && gain < -5.0) {
      for (const m of found) {
        board.move(m);
        moves.push(m);
      }
      if (board.isGameOver()) {
        const res = board.isCheckmate() ? (board.turn() === "w" ? "0-1" : "1-0") : "1/2-1/2";
        flushGame(res);
      }
    }
  }
  if (active) flushGame(defaultResult);
  return games;
}
