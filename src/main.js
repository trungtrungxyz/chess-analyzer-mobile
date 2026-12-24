import "./styles.css";
import { Chess } from "chess.js";
import { StockfishWorker, winPct, fmtScore } from "./core/engine.js";
import { parsePgnGames, analyzeGame, gameReportHtml, classifyMove } from "./core/analysis.js";
import { CLASSES, explainMove, sanLine, esc } from "./core/explain.js";
import {
  loadSettings, saveSettings, loadGames, addGame, getGame, updateGame,
  deleteGame, refreshMyColors, fetchLichess, fetchChessCom,
} from "./core/storage.js";
import { computeStats, statsToHtml } from "./core/stats.js";
import { ChessBoardUI } from "./ui/board.js";
import { drawEvalGraph, drawTrendChart } from "./ui/charts.js";

const $ = (id) => document.getElementById(id);

const engine = new StockfishWorker();
let analyzing = false;
let currentGameId = null;
let mainFens = [new Chess().fen()];
let mainMoves = [];
let curPly = 0;
let analysisRes = null;
let inVariation = false;
let varFens = [];
let varMoves = [];
let explainSeq = 0;

// ------------------------------------------------------------------ Board UI
const boardUI = new ChessBoardUI($("board-canvas"), onUserMove);
window.addEventListener("resize", () => {
  boardUI.resize();
  redrawEvalGraph();
  if ($("page-stats").classList.contains("active")) refreshStats();
});

// ------------------------------------------------------------------ Navigation Tabs
function switchTab(name) {
  document.querySelectorAll(".page").forEach((p) => p.classList.remove("active"));
  document.querySelectorAll(".nav-btn").forEach((b) => b.classList.remove("active"));
  $(`page-${name}`).classList.add("active");
  document.querySelector(`.nav-btn[data-tab="${name}"]`).classList.add("active");
  if (name === "review") {
    boardUI.resize();
    redrawEvalGraph();
  } else if (name === "library") {
    refreshLibrary();
  } else if (name === "stats") {
    refreshStats();
  }
}

document.querySelectorAll(".nav-btn").forEach((b) => {
  b.addEventListener("click", () => switchTab(b.dataset.tab));
});

// ------------------------------------------------------------------ EvalBar & Graph
function setEvalBar(cpWhite, mate = null) {
  const wp = winPct(cpWhite);
  const fill = $("eval-fill");
  const txt = $("eval-txt");
  fill.style.height = (boardUI.flipped ? 100 - wp : wp) + "%";
  txt.textContent = fmtScore(cpWhite, mate).replace("+", "");
  const whiteAdv = cpWhite >= 0;
  const atBottom = whiteAdv !== boardUI.flipped;
  txt.classList.toggle("top", !atBottom);
}

function redrawEvalGraph() {
  if (!analysisRes) {
    drawEvalGraph($("eval-graph"), [], {}, 0);
    return;
  }
  const marks = {};
  for (const m of analysisRes.moves) {
    if (["brilliant", "great", "mistake", "miss", "blunder"].includes(m.cls)) {
      marks[m.ply + 1] = CLASSES[m.cls][2];
    }
  }
  drawEvalGraph($("eval-graph"), analysisRes.evalsWhite, marks, curPly);
}

$("eval-graph").addEventListener("pointerdown", (e) => {
  if (!analysisRes || analysisRes.evalsWhite.length < 2) return;
  const r = e.currentTarget.getBoundingClientRect();
  const n = analysisRes.evalsWhite.length - 1;
  const i = Math.round(((e.clientX - r.left - 4) / Math.max(1, r.width - 8)) * n);
  gotoPly(Math.max(0, Math.min(n, i)));
});

// ------------------------------------------------------------------ Load & Navigate Game
function loadGame(id) {
  const g = getGame(id);
  if (!g) return;
  const parsed = parsePgnGames(g.pgn)[0];
  if (!parsed) return;
  currentGameId = id;
  analysisRes = g.analysis || null;
  inVariation = false;
  $("btn-back-main").style.display = "none";

  const b = new Chess();
  mainFens = [b.fen()];
  mainMoves = [];
  for (const m of parsed.moves) {
    const mv = b.move(m);
    mainMoves.push(mv);
    mainFens.push(b.fen());
  }

  boardUI.flipped = g.my_color === "b";
  $("top-title").textContent = `${g.white} vs ${g.black} (${g.result})`;
  renderMoveStrip();
  gotoPly(0);
  switchTab("review");
}

function renderMoveStrip() {
  const box = $("move-strip");
  const anMoves = analysisRes ? analysisRes.moves : [];
  box.innerHTML = mainMoves.map((m, i) => {
    const num = i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ` : "";
    let sym = "", col = "";
    if (i < anMoves.length) {
      const c = CLASSES[anMoves[i].cls];
      sym = " " + c[1];
      col = ` style="border-bottom:2px solid ${c[2]}"`;
    }
    return `<div class="move-chip" data-ply="${i + 1}"${col}>${num}${esc(m.san)}${sym}</div>`;
  }).join("");
  box.querySelectorAll(".move-chip").forEach((el) => {
    el.addEventListener("click", () => gotoPly(parseInt(el.dataset.ply, 10)));
  });
}

function gotoPly(ply) {
  inVariation = false;
  $("btn-back-main").style.display = "none";
  ply = Math.max(0, Math.min(mainMoves.length, ply));
  curPly = ply;
  const fen = mainFens[ply];
  const lastM = ply > 0 ? mainMoves[ply - 1] : null;
  const arrows = [];
  let badge = null;

  if (analysisRes && ply > 0) {
    const mv = analysisRes.moves[ply - 1];
    const [, sym, col] = CLASSES[mv.cls];
    badge = { sq: lastM.to, text: sym, color: col };
    if (mv.bestUci && mv.bestUci !== mv.uci && ["inaccuracy", "mistake", "miss", "blunder"].includes(mv.cls)) {
      arrows.push({ from: mv.bestUci.slice(0, 2), to: mv.bestUci.slice(2, 4), color: "rgba(46,204,113,0.82)" });
    }
  }

  boardUI.setPosition(fen, { lastMove: lastM, arrows, badge });
  redrawEvalGraph();

  if (analysisRes && ply < analysisRes.evalsWhite.length) setEvalBar(analysisRes.evalsWhite[ply]);
  else setEvalBar(0);

  document.querySelectorAll(".move-chip").forEach((el) => {
    const active = parseInt(el.dataset.ply, 10) === ply;
    el.classList.toggle("active", active);
    if (active) el.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  });

  if (ply === 0) {
    if (analysisRes) {
      const g = getGame(currentGameId);
      $("explain-box").innerHTML = gameReportHtml(analysisRes, g ? g.my_color : null);
      bindExplainLinks();
    } else {
      $("explain-box").innerHTML = `<p>Ván này chưa được phân tích.<br>Nhấn <b>⚡ Phân tích</b> ở góc trên để Stockfish chấm điểm từng nước và giải thích bằng Tiếng Việt.</p>`;
    }
  } else if (analysisRes) {
    $("explain-box").innerHTML = analysisRes.moves[ply - 1].html;
  } else {
    $("explain-box").innerHTML = `<p>Nước ${ply}: <b>${esc(lastM.san)}</b> (chưa phân tích).</p>`;
  }

  if ($("chk-live-sf").checked) startLiveOn(fen);
}

function bindExplainLinks() {
  $("explain-box").querySelectorAll("a[data-ply]").forEach((a) => {
    a.addEventListener("click", (e) => {
      e.preventDefault();
      gotoPly(parseInt(a.dataset.ply, 10) + 1);
    });
  });
}

// ------------------------------------------------------------------ Variation (Thử biến tự do)
async function onUserMove(moveObj) {
  if (!inVariation) {
    inVariation = true;
    varFens = [mainFens[curPly]];
    varMoves = [];
    $("btn-back-main").style.display = "inline-block";
  }
  const fenBefore = varFens[varFens.length - 1];
  const b = new Chess(fenBefore);
  const mv = b.move(moveObj);
  const fenAfter = b.fen();
  varFens.push(fenAfter);
  varMoves.push(mv);
  boardUI.setPosition(fenAfter, { lastMove: mv });
  if ($("chk-live-sf").checked) startLiveOn(fenAfter);

  const mySeq = ++explainSeq;
  $("explain-box").innerHTML = `<p>⏳ Đang phân tích nước thử <b>${esc(mv.san)}</b> bằng Stockfish...</p>`;
  try {
    const st = loadSettings();
    const lines = await engine.analyse(fenBefore, { depth: Math.min(13, st.depth), maxTimeMs: 900, multipv: st.multipv });
    if (mySeq !== explainSeq || !inVariation) return;
    let cpAfter = 0, replyPv = [];
    if (b.isGameOver()) {
      cpAfter = b.isCheckmate() ? 10000 : 0;
    } else {
      const rLines = await engine.analyse(fenAfter, { depth: Math.min(13, st.depth), maxTimeMs: 900, multipv: 1 });
      if (mySeq !== explainSeq || !inVariation) return;
      cpAfter = rLines.length ? -rLines[0].cp : 0;
      replyPv = rLines.length ? rLines[0].pv : [];
    }
    const bestUci = lines.length ? lines[0].pv[0] : null;
    const cpBest = lines.length ? lines[0].cp : cpAfter;
    const uci = mv.from + mv.to + (mv.promotion || "");
    const matched = lines.find((l) => l.pv[0] === uci);
    if (matched) cpAfter = matched.cp;
    if (bestUci === uci) cpAfter = cpBest;
    const wb = winPct(cpBest), wa = winPct(cpAfter), loss = Math.max(0, wb - wa);
    const gap = lines.length > 1 ? winPct(lines[0].cp) - winPct(lines[1].cp) : 0;
    const cls = classifyMove({
      wpLoss: loss, nLegal: new Chess(fenBefore).moves().length, isBook: false,
      isBest: bestUci === uci, wpAfter: wa, wpBefore: wb, gap, prevBad: false, wpBest: wb,
    });
    const ex = explainMove({
      fenBefore, moveObj: mv, cls, cpBefore: cpBest, cpAfter, cpBest, bestUci,
      bestPv: lines.length ? lines[0].pv : [], replyPv, wpBefore: wb, wpAfter: wa, wpLoss: loss,
      phase: "middlegame", alts: lines.map((l) => ({ uci: l.pv[0], cp: l.cp, pv: l.pv.slice(0, 8) })),
      ply: curPly + varMoves.length - 1,
    });
    $("explain-box").innerHTML = ex.html;
    const sgn = fenBefore.split(" ")[1] === "w" ? 1 : -1;
    setEvalBar(sgn * cpAfter);
  } catch (err) {
    $("explain-box").innerHTML = `<p>Lỗi Stockfish: ${esc(err.message)}</p>`;
  }
}

// ------------------------------------------------------------------ Live Stockfish
function startLiveOn(fen) {
  if (analyzing) return;
  const st = loadSettings();
  $("sf-lines").textContent = "⏳ Stockfish đang tính toán...";
  engine.startLive(fen, st.multipv, (data) => {
    if (!$("chk-live-sf").checked) return;
    const curFen = inVariation ? varFens[varFens.length - 1] : mainFens[curPly];
    if (data.fen !== curFen || !data.lines.length) return;
    setEvalBar(data.lines[0].cpWhite, data.lines[0].mateWhite);
    const colors = ["rgba(46,204,113,0.85)", "rgba(52,152,219,0.65)", "rgba(241,196,15,0.55)"];
    const arrows = [];
    const out = [`Độ sâu ${data.depth} | ${Math.round((data.nps || 0) / 1000)} kN/s`];
    data.lines.forEach((l, idx) => {
      if (idx < colors.length && l.pv[0]) {
        arrows.push({ from: l.pv[0].slice(0, 2), to: l.pv[0].slice(2, 4), color: colors[idx] });
      }
      out.push(`${idx + 1}. [${fmtScore(l.cpWhite, l.mateWhite)}] ${sanLine(curFen, l.pv, 6)}`);
    });
    $("sf-lines").textContent = out.join("\n");
    boardUI.setArrows(arrows);
  });
}

$("chk-live-sf").addEventListener("change", (e) => {
  if (e.target.checked) {
    const fen = inVariation ? varFens[varFens.length - 1] : mainFens[curPly];
    startLiveOn(fen);
  } else {
    engine.stopLive();
    $("sf-lines").textContent = "Stockfish trực tiếp đang tắt.";
    boardUI.setArrows([]);
  }
});

// ------------------------------------------------------------------ Full Game Analysis
async function runAnalysis(gameId) {
  if (analyzing) return;
  const g = getGame(gameId);
  if (!g) return;
  analyzing = true;
  $("chk-live-sf").checked = false;
  engine.stopLive();
  const banner = $("an-banner");
  banner.classList.add("show");
  banner.textContent = "⏳ Đang khởi động Stockfish trên điện thoại...";

  try {
    const st = loadSettings();
    const res = await analyzeGame(
      g.pgn,
      engine,
      { depth: st.depth, maxTimeMs: st.maxTimeMs, multipv: st.multipv },
      (i, n) => { banner.textContent = `⏳ Đang phân tích: vị trí ${i}/${n}...`; }
    );
    if (res) {
      updateGame(gameId, {
        analysis: res,
        acc_w: res.white.accuracy,
        acc_b: res.black.accuracy,
        opening: res.opening || g.opening,
        eco: res.eco || g.eco,
      });
      if (currentGameId === gameId) {
        analysisRes = res;
        renderMoveStrip();
        gotoPly(curPly);
      }
      refreshLibrary();
      refreshStats();
    }
  } catch (err) {
    alert("Lỗi phân tích: " + err.message);
  } finally {
    analyzing = false;
    banner.classList.remove("show");
  }
}

$("btn-top-analyze").addEventListener("click", () => {
  if (!currentGameId) {
    alert("Hãy chọn hoặc nhập một ván cờ trong tab Thư viện trước.");
    switchTab("library");
    return;
  }
  runAnalysis(currentGameId);
});

$("btn-first").addEventListener("click", () => gotoPly(0));
$("btn-prev").addEventListener("click", () => {
  if (inVariation) {
    if (varMoves.length > 1) {
      varMoves.pop();
      varFens.pop();
      boardUI.setPosition(varFens[varFens.length - 1], { lastMove: varMoves[varMoves.length - 1] });
    } else gotoPly(curPly);
  } else gotoPly(curPly - 1);
});
$("btn-next").addEventListener("click", () => !inVariation && gotoPly(curPly + 1));
$("btn-last").addEventListener("click", () => gotoPly(mainMoves.length));
$("btn-flip").addEventListener("click", () => {
  boardUI.flip();
  if (analysisRes && curPly < analysisRes.evalsWhite.length) setEvalBar(analysisRes.evalsWhite[curPly]);
});
$("btn-back-main").addEventListener("click", () => gotoPly(curPly));
$("btn-show-report").addEventListener("click", () => gotoPly(0));

// ------------------------------------------------------------------ Library & Import
function refreshLibrary() {
  const list = loadGames();
  const box = $("lib-list");
  if (!list.length) {
    box.innerHTML = `<div class="card"><p>Chưa có ván đấu nào. Nhấn <b>⬇ Lichess</b>, <b>⬇ Chess.com</b> hoặc <b>📋 Dán PGN</b> ở trên để nhập ván của bạn!</p></div>`;
    return;
  }
  box.innerHTML = list.map((g) => {
    const aw = g.acc_w !== null ? `${g.acc_w.toFixed(0)}%` : "—";
    const ab = g.acc_b !== null ? `${g.acc_b.toFixed(0)}%` : "—";
    const mc = g.my_color === "w" ? "Bạn: Trắng" : g.my_color === "b" ? "Bạn: Đen" : "Chưa đặt màu";
    return `<div class="game-item" data-id="${g.id}">
      <div class="game-head">
        <span>${esc(g.white)} vs ${esc(g.black)}</span>
        <span class="pill ${g.analysis ? "ok" : ""}">${g.analysis ? `${aw} / ${ab}` : "Chưa chấm"}</span>
      </div>
      <div class="game-sub">${esc(g.date)} • KQ: <b>${esc(g.result)}</b> • ${esc(g.opening || "Chưa rõ khai cuộc")} • ${mc}</div>
      <div class="game-actions">
        <button class="btn sm primary" data-act="open">Xem</button>
        <button class="btn sm blue" data-act="analyze">⚡ Chấm</button>
        <button class="btn sm" data-act="color">🎨 Màu</button>
        <button class="btn sm danger" data-act="del">🗑</button>
      </div>
    </div>`;
  }).join("");

  box.querySelectorAll(".game-item").forEach((el) => {
    const id = parseInt(el.dataset.id, 10);
    el.addEventListener("click", (e) => {
      const btn = e.target.closest("button");
      const act = btn ? btn.dataset.act : "open";
      if (act === "open") loadGame(id);
      else if (act === "analyze") { loadGame(id); runAnalysis(id); }
      else if (act === "color") {
        const g = getGame(id);
        const next = g.my_color === "w" ? "b" : g.my_color === "b" ? null : "w";
        updateGame(id, { my_color: next });
        refreshLibrary();
        refreshStats();
      } else if (act === "del") {
        if (confirm("Xóa ván này?")) {
          deleteGame(id);
          refreshLibrary();
          refreshStats();
        }
      }
    });
  });
}

async function importOnline(site) {
  const st = loadSettings();
  const defUser = (st.usernames || [])[0] || "";
  const user = prompt(`Nhập tên tài khoản ${site === "lichess" ? "Lichess" : "Chess.com"}:`, defUser);
  if (!user || !user.trim()) return;
  try {
    const pgn = site === "lichess" ? await fetchLichess(user, 15) : await fetchChessCom(user, 15);
    const games = parsePgnGames(pgn);
    let lastId = null;
    for (const g of games) {
      lastId = addGame({ pgn: g.pgn, headers: g.headers, nMoves: g.nMoves, source: site });
    }
    refreshLibrary();
    refreshStats();
    alert(`Đã nhập ${games.length} ván từ ${site}.`);
    if (lastId && games.length === 1) loadGame(lastId);
  } catch (err) {
    alert("Lỗi tải ván: " + err.message);
  }
}

$("btn-imp-lichess").addEventListener("click", () => importOnline("lichess"));
$("btn-imp-chesscom").addEventListener("click", () => importOnline("chesscom"));
$("btn-imp-pgn").addEventListener("click", () => {
  $("pgn-input").value = "";
  $("modal-pgn").classList.add("show");
});
$("btn-pgn-cancel").addEventListener("click", () => $("modal-pgn").classList.remove("show"));
$("btn-pgn-ok").addEventListener("click", () => {
  const games = parsePgnGames($("pgn-input").value);
  $("modal-pgn").classList.remove("show");
  if (!games.length) { alert("Không đọc được PGN hợp lệ."); return; }
  let lastId = null;
  for (const g of games) {
    lastId = addGame({ pgn: g.pgn, headers: g.headers, nMoves: g.nMoves, source: "pgn" });
  }
  refreshLibrary();
  refreshStats();
  if (lastId) loadGame(lastId);
});

$("btn-new-free").addEventListener("click", () => {
  currentGameId = null;
  analysisRes = null;
  mainFens = [new Chess().fen()];
  mainMoves = [];
  curPly = 0;
  $("top-title").textContent = "♟️ Bàn cờ phân tích tự do";
  renderMoveStrip();
  gotoPly(0);
  switchTab("review");
});

$("btn-an-all").addEventListener("click", async () => {
  const pending = loadGames().filter((g) => !g.analysis);
  if (!pending.length) { alert("Tất cả ván đã được phân tích!"); return; }
  for (const g of pending) {
    loadGame(g.id);
    await runAnalysis(g.id);
  }
});

// ------------------------------------------------------------------ Stats & Settings
function refreshStats() {
  const S = computeStats(loadGames());
  drawTrendChart($("trend-chart"), S.trend);
  $("stats-box").innerHTML = statsToHtml(S);
}

function loadSettingsUI() {
  const s = loadSettings();
  $("cfg-users").value = (s.usernames || []).join(", ");
  $("cfg-depth").value = s.depth;
  $("cfg-time").value = s.maxTimeMs;
  $("cfg-mpv").value = s.multipv;
}

$("btn-save-cfg").addEventListener("click", () => {
  const s = {
    usernames: $("cfg-users").value.split(",").map((x) => x.trim()).filter(Boolean),
    depth: Math.max(8, Math.min(20, parseInt($("cfg-depth").value, 10) || 13)),
    maxTimeMs: Math.max(300, Math.min(5000, parseInt($("cfg-time").value, 10) || 1200)),
    multipv: Math.max(1, Math.min(4, parseInt($("cfg-mpv").value, 10) || 2)),
  };
  saveSettings(s);
  refreshMyColors();
  refreshLibrary();
  refreshStats();
  alert("Đã lưu cài đặt!");
});

// ------------------------------------------------------------------ PWA Service Worker & Init
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}

loadSettingsUI();
refreshLibrary();
refreshStats();
boardUI.draw();
