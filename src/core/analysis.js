/**
 * Phân tích toàn bộ ván cờ, chấm điểm, độ chính xác, Elo ước lượng và báo cáo tổng quan.
 */
import { Chess } from "chess.js";
import { identifyOpening } from "./openings.js";
import * as T from "./tactics.js";
import { winPct, MATE_CP } from "./engine.js";
import { CLASSES, CLASS_ORDER, TAG_NAMES, PHASE_NAMES, explainMove, esc } from "./explain.js";

export function parsePgnGames(text) {
  const cleaned = (text || "").trim();
  if (!cleaned) return [];
  // Tách nhiều ván PGN dựa trên header [Event ...] hoặc 2 dòng trống trước header
  const chunks = cleaned.split(/\n(?=\[Event\s)/g).map((s) => s.trim()).filter(Boolean);
  const out = [];
  for (const chunk of chunks) {
    const b = new Chess();
    try {
      b.loadPgn(chunk);
      const hist = b.history({ verbose: true });
      if (hist.length > 0) {
        const headers = b.header();
        out.push({ pgn: chunk, headers, moves: hist, nMoves: hist.length });
      }
    } catch {
      // thử load như chuỗi nước đi thuần (không có header)
      try {
        const b2 = new Chess();
        b2.loadPgn(chunk.replace(/\[[^\]]*\]/g, "").trim());
        const hist = b2.history({ verbose: true });
        if (hist.length > 0) out.push({ pgn: b2.pgn(), headers: {}, moves: hist, nMoves: hist.length });
      } catch { /* bỏ qua ván lỗi */ }
    }
  }
  return out;
}

function moveAccuracy(wpLoss) {
  return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * wpLoss) - 3.1669));
}

function stdev(arr) {
  if (arr.length <= 1) return 0.5;
  const m = arr.reduce((a, b) => a + b, 0) / arr.length;
  return Math.sqrt(arr.reduce((a, b) => a + (b - m) ** 2, 0) / arr.length);
}

function gameAccuracy(wpsWhite, idxList) {
  if (!idxList.length) return null;
  const win = Math.max(2, Math.min(8, Math.floor(wpsWhite.length / 10)));
  let wsum = 0, accW = 0, hsum = 0;
  for (const [i, acc] of idxList) {
    const lo = Math.max(0, i - Math.floor(win / 2));
    const seg = wpsWhite.slice(lo, lo + win);
    const w = Math.max(0.5, Math.min(12, stdev(seg.length ? seg : [50])));
    accW += acc * w;
    wsum += w;
    hsum += 1 / Math.max(acc, 1);
  }
  return (accW / wsum + idxList.length / hsum) / 2;
}

function estimateElo(acpl, acc, nMoves) {
  if (acc === null) return null;
  const e1 = 3100 * Math.exp(-0.01 * acpl);
  const e2 = 400 + Math.max(0, acc - 40) ** 2 * 0.75;
  let e = 0.5 * e1 + 0.5 * e2;
  if (nMoves < 15) e = 0.6 * e + 0.4 * 1500;
  return Math.max(300, Math.min(3300, Math.round(e / 25) * 25));
}

function phaseOf(chess, ply) {
  const npc = T.nonPawnCount(chess);
  if (npc <= 6) return "endgame";
  if (ply < 24 && npc >= 11) return "opening";
  return "middlegame";
}

export function classifyMove(ctx) {
  const loss = ctx.wpLoss;
  if (ctx.nLegal === 1) return "forced";
  if (ctx.isBook && loss < 3) return "book";
  const isBest = ctx.isBest || loss < 0.3;
  if (isBest || loss < 1.0) {
    if (ctx.isBest && ctx.gap >= 15 && ctx.wpBefore < 97 && ctx.wpAfter > 25) return "great";
    return isBest ? "best" : "excellent";
  }
  if (loss < 2.5) return "excellent";
  if (loss < 5) return "good";
  let cls = loss < 10 ? "inaccuracy" : loss < 20 ? "mistake" : "blunder";
  if (cls !== "blunder" && ctx.prevBad && ctx.wpBest >= 65 && ctx.wpAfter < ctx.wpBest - 12) return "miss";
  if (cls === "blunder" && ctx.wpAfter >= 85) return "mistake";
  return cls;
}

export async function analyzeGame(pgn, engine, { depth = 13, maxTimeMs = 1200, multipv = 2 } = {}, onProgress, shouldStop) {
  const parsed = parsePgnGames(pgn)[0];
  if (!parsed) throw new Error("PGN không hợp lệ.");
  const b = new Chess();
  const fens = [b.fen()];
  const moves = [];
  for (const m of parsed.moves) {
    const mv = b.move(m);
    moves.push(mv);
    fens.push(b.fen());
  }
  const ucis = moves.map((m) => m.from + m.to + (m.promotion || ""));
  const op = identifyOpening(ucis);

  const pos = [];
  for (let i = 0; i < fens.length; i++) {
    if (shouldStop && shouldStop()) return null;
    if (onProgress) onProgress(i, fens.length);
    const cb = new Chess(fens[i]);
    if (cb.isGameOver()) {
      pos.push({ cp: cb.isCheckmate() ? -MATE_CP : 0, lines: [] });
      continue;
    }
    const lines = await engine.analyse(fens[i], { depth, maxTimeMs, multipv });
    const cp = lines.length ? lines[0].cp : 0;
    pos.push({ cp, lines });
  }
  if (onProgress) onProgress(fens.length, fens.length);

  const evalsWhite = pos.map((p, i) => (fens[i].split(" ")[1] === "w" ? p.cp : -p.cp));
  const wpsWhite = evalsWhite.map(winPct);

  const outMoves = [];
  const accLists = { w: [], b: [] };
  const cpl = { w: [], b: [] };
  let prevBad = false;

  for (let i = 0; i < moves.length; i++) {
    const cb = new Chess(fens[i]);
    const me = cb.turn();
    const m = moves[i];
    const uci = ucis[i];
    const lines = pos[i].lines;
    const bestLine = lines[0] || null;
    const bestUci = bestLine ? bestLine.pv[0] : null;
    const bestPv = bestLine ? bestLine.pv : [];
    const cpBest = bestLine ? bestLine.cp : pos[i].cp;
    let cpAfter = -pos[i + 1].cp;
    const matched = lines.find((l) => l.pv[0] === uci);
    if (matched) cpAfter = matched.cp;
    const isBest = bestUci === uci;
    if (isBest) cpAfter = cpBest;

    const wpBefore = winPct(cpBest);
    const wpAfter = winPct(cpAfter);
    const wpLoss = Math.max(0, wpBefore - wpAfter);
    const gap = lines.length > 1 ? winPct(lines[0].cp) - winPct(lines[1].cp) : 0;

    const cls = classifyMove({
      wpLoss, nLegal: cb.moves().length, isBook: i < op.book, isBest,
      wpAfter, wpBefore, gap, prevBad, wpBest: wpBefore,
    });
    const acc = moveAccuracy(wpLoss);
    accLists[me].push([i, acc]);
    const clamp = (x) => Math.max(-1000, Math.min(1000, x));
    cpl[me].push(Math.max(0, clamp(cpBest) - clamp(cpAfter)));
    const ph = phaseOf(cb, i);
    const replyPv = pos[i + 1].lines[0] ? pos[i + 1].lines[0].pv : [];
    const alts = lines.map((l) => ({ uci: l.pv[0], cp: l.cp, pv: l.pv.slice(0, 8) }));

    let bestSan = null;
    if (bestUci) {
      try {
        const bb = new Chess(fens[i]);
        bestSan = bb.move({ from: bestUci.slice(0, 2), to: bestUci.slice(2, 4), promotion: bestUci[4] || undefined }).san;
      } catch { /* ignore */ }
    }

    const ex = explainMove({
      fenBefore: fens[i], moveObj: m, cls, cpBefore: cpBest, cpAfter, cpBest,
      bestUci, bestPv, replyPv, wpBefore, wpAfter, wpLoss, phase: ph, alts, ply: i,
    });

    outMoves.push({
      ply: i, san: m.san, uci, color: me, fenBefore: fens[i], cls,
      wpLoss: Math.round(wpLoss * 100) / 100, accuracy: Math.round(acc * 10) / 10,
      cpBefore: cpBest, cpAfter, evalWhiteAfter: evalsWhite[i + 1],
      bestUci, bestSan, phase: ph, html: ex.html, tags: ex.tags,
    });
    prevBad = ["mistake", "blunder", "miss"].includes(cls);
  }

  function sideSummary(col) {
    const mv = outMoves.filter((x) => x.color === col);
    const counts = {};
    for (const k of CLASS_ORDER) counts[k] = 0;
    for (const x of mv) counts[x.cls]++;
    const acc = gameAccuracy(wpsWhite, accLists[col]);
    const acpl = cpl[col].length ? cpl[col].reduce((a, c) => a + c, 0) / cpl[col].length : 0;
    const phaseAcc = {};
    for (const ph of ["opening", "middlegame", "endgame"]) {
      const vals = mv.filter((x) => x.phase === ph).map((x) => x.accuracy);
      phaseAcc[ph] = vals.length ? Math.round((vals.reduce((a, c) => a + c, 0) / vals.length) * 10) / 10 : null;
    }
    const tags = {};
    for (const x of mv) {
      if (["inaccuracy", "mistake", "blunder", "miss"].includes(x.cls)) {
        for (const t of x.tags) tags[t] = (tags[t] || 0) + 1;
      }
    }
    return {
      accuracy: acc !== null ? Math.round(acc * 10) / 10 : null,
      acpl: Math.round(acpl * 10) / 10,
      counts,
      estElo: estimateElo(acpl, acc, mv.length),
      phaseAcc,
      tags,
      nMoves: mv.length,
    };
  }

  const keyMoments = outMoves.filter((x) => x.wpLoss >= 8).sort((a, b) => b.wpLoss - a.wpLoss).slice(0, 5).map((x) => x.ply);
  return {
    headers: parsed.headers,
    eco: op.eco || parsed.headers.ECO || "",
    opening: op.eco ? op.name : (parsed.headers.Opening || op.name),
    bookMoves: op.book,
    moves: outMoves,
    evalsWhite,
    white: sideSummary("w"),
    black: sideSummary("b"),
    keyMoments,
    depth,
    engine: engine.name,
  };
}

export function gameReportHtml(res, myColor = null) {
  const h = res.headers || {};
  const W = res.white, B = res.black;
  const f = (x) => (x === null || x === undefined ? "—" : `${x.toFixed(1)}%`);
  const rows = CLASS_ORDER.map((k) => {
    const [lab, sym, col] = CLASSES[k];
    return `<tr><td style="color:${col}"><b>${esc(sym)}</b> ${esc(lab)}</td><td>${W.counts[k]}</td><td>${B.counts[k]}</td></tr>`;
  }).join("");
  const phRows = ["opening", "middlegame", "endgame"].map((ph) =>
    `<tr><td>${PHASE_NAMES[ph]}</td><td>${f(W.phaseAcc[ph])}</td><td>${f(B.phaseAcc[ph])}</td></tr>`
  ).join("");

  const out = [
    `<h3>📋 Báo cáo ván đấu</h3>`,
    `<p><b>${esc(h.White || "?")}</b> (Trắng) vs <b>${esc(h.Black || "?")}</b> (Đen) – Kết quả: <b>${esc(h.Result || "*")}</b><br>` +
    `Khai cuộc: <b>${esc(res.eco)} ${esc(res.opening)}</b> (${res.bookMoves} nước sách)<br>` +
    `Engine: ${esc(res.engine)}, độ sâu ${res.depth}</p>`,
    `<table class="stat-tbl"><tr><th></th><th>Trắng</th><th>Đen</th></tr>` +
    `<tr><td><b>Độ chính xác</b></td><td><b>${f(W.accuracy)}</b></td><td><b>${f(B.accuracy)}</b></td></tr>` +
    `<tr><td>Elo ước lượng</td><td>${W.estElo || "—"}</td><td>${B.estElo || "—"}</td></tr>` +
    `<tr><td>ACPL</td><td>${W.acpl}</td><td>${B.acpl}</td></tr>${phRows}${rows}</table>`,
  ];

  if (res.keyMoments && res.keyMoments.length) {
    out.push("<h4>⚡ Khoảnh khắc then chốt</h4><ul>");
    for (const ply of res.keyMoments) {
      const mv = res.moves[ply];
      const [lab, sym, col] = CLASSES[mv.cls];
      out.push(`<li><a href="#" data-ply="${ply}">Nước ${Math.floor(ply / 2) + 1}${mv.color === "w" ? "." : "..."} ${esc(mv.san)}</a> ` +
        `<span style="color:${col}">${esc(sym)} ${esc(lab)}</span> – mất ${mv.wpLoss.toFixed(0)}%. Tốt nhất: ${esc(mv.bestSan || "")}</li>`);
    }
    out.push("</ul>");
  }
  return out.join("");
}
