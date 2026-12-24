/**
 * Thống kê nâng cao trên điện thoại.
 */
import { CLASSES, CLASS_ORDER, TAG_NAMES, PHASE_NAMES, esc } from "./explain.js";

function tcCategory(tc) {
  if (!tc || tc === "-" || tc === "?") return "Không rõ";
  if (tc.includes("/")) return "Cờ ngày";
  const [b, inc] = tc.split("+").map((x) => parseInt(x, 10));
  if (Number.isNaN(b)) return "Không rõ";
  const tot = b + 40 * (Number.isNaN(inc) ? 0 : inc);
  if (tot < 180) return "Bullet";
  if (tot < 480) return "Blitz";
  if (tot < 1500) return "Rapid";
  return "Cổ điển";
}

function myResult(res, col) {
  if (res === "1/2-1/2") return "draw";
  if (res === "1-0") return col === "w" ? "win" : "loss";
  if (res === "0-1") return col === "b" ? "win" : "loss";
  return null;
}

const avg = (xs) => {
  const v = xs.filter((x) => x !== null && x !== undefined);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};

export function computeStats(games) {
  const mine = games.filter((g) => g.my_color).slice().reverse();
  const resCnt = { all: { win: 0, draw: 0, loss: 0 }, w: { win: 0, draw: 0, loss: 0 }, b: { win: 0, draw: 0, loss: 0 } };
  const addRes = (k, r) => {
    if (!resCnt[k]) resCnt[k] = { win: 0, draw: 0, loss: 0 };
    resCnt[k][r]++;
  };
  for (const g of mine) {
    const r = myResult(g.result, g.my_color);
    if (r) {
      addRes("all", r);
      addRes(g.my_color, r);
      addRes("tc:" + tcCategory(g.time_control), r);
    }
  }
  const an = mine.filter((g) => g.analysis);
  const accs = [], elos = [], trend = [], phase = { opening: [], middlegame: [], endgame: [] };
  const clsTot = {}, tags = {}, openings = {}, blunderPhase = {};
  const conv = [0, 0], save = [0, 0];

  for (const g of an) {
    const a = g.analysis;
    const side = g.my_color === "w" ? a.white : a.black;
    const acc = side.accuracy;
    const r = myResult(g.result, g.my_color);
    accs.push(acc);
    if (side.estElo) elos.push(side.estElo);
    trend.push({ date: g.date, acc, id: g.id });
    for (const ph of ["opening", "middlegame", "endgame"]) {
      if (side.phaseAcc[ph] !== null) phase[ph].push(side.phaseAcc[ph]);
    }
    for (const [k, v] of Object.entries(side.counts)) clsTot[k] = (clsTot[k] || 0) + v;
    for (const [k, v] of Object.entries(side.tags)) tags[k] = (tags[k] || 0) + v;
    const okey = `${a.opening || g.opening || "Không rõ"}|${g.my_color}`;
    if (!openings[okey]) openings[okey] = { name: a.opening || g.opening || "Không rõ", color: g.my_color, n: 0, win: 0, draw: 0, loss: 0, acc: [] };
    openings[okey].n++;
    if (r) openings[okey][r]++;
    openings[okey].acc.push(acc);

    const sgn = g.my_color === "w" ? 1 : -1;
    const ev = (a.evalsWhite || []).map((e) => sgn * e);
    if (ev.length && Math.max(...ev) >= 300) {
      conv[1]++;
      if (r === "win") conv[0]++;
    }
    if (ev.length && Math.min(...ev) <= -300) {
      save[1]++;
      if (r === "win" || r === "draw") save[0]++;
    }
    for (const mv of a.moves) {
      if (mv.color === g.my_color && mv.cls === "blunder") blunderPhase[mv.phase] = (blunderPhase[mv.phase] || 0) + 1;
    }
  }

  return {
    n: mine.length, nAnalyzed: an.length, results: resCnt,
    accAvg: avg(accs), eloAvg: avg(elos), trend,
    phase: { opening: avg(phase.opening), middlegame: avg(phase.middlegame), endgame: avg(phase.endgame) },
    clsTot, tags, openings: Object.values(openings).sort((a, b) => b.n - a.n),
    conv, save, blunderPhase,
  };
}

function wdlRow(label, d) {
  const n = d.win + d.draw + d.loss;
  const sc = n ? ((d.win + 0.5 * d.draw) / n * 100).toFixed(0) : "0";
  return `<tr><td>${esc(label)}</td><td>${n}</td><td style="color:#4c9a2a">${d.win}</td><td>${d.draw}</td><td style="color:#c0392b">${d.loss}</td><td><b>${sc}%</b></td></tr>`;
}

export function statsToHtml(S) {
  const f = (x, suf = "%") => (x === null || x === undefined ? "—" : `${x.toFixed(1)}${suf}`);
  const pct = (a, b) => (b ? `${Math.round(100 * a / b)}%` : "—");
  if (!S.n) {
    return `<p>Chưa có ván nào được gán là của bạn. Vào <b>⚙️ Cài đặt</b> nhập tên tài khoản Lichess/Chess.com hoặc chọn màu của bạn trong Thư viện.</p>`;
  }
  const H = [`<p>Tổng ván của bạn: <b>${S.n}</b> – Đã phân tích: <b>${S.nAnalyzed}</b></p>`];
  const rRows = [wdlRow("Tổng", S.results.all), wdlRow("Cầm Trắng", S.results.w), wdlRow("Cầm Đen", S.results.b)];
  for (const [k, v] of Object.entries(S.results)) {
    if (k.startsWith("tc:")) rRows.push(wdlRow(k.slice(3), v));
  }
  H.push(`<h4>Kết quả</h4><table class="stat-tbl"><tr><th></th><th>Ván</th><th>T</th><th>H</th><th>B</th><th>Điểm</th></tr>${rRows.join("")}</table>`);

  if (S.nAnalyzed) {
    H.push(`<h4>Chất lượng ván đấu</h4><ul>
      <li>Độ chính xác trung bình: <b>${f(S.accAvg)}</b></li>
      <li>Elo ước lượng: <b>${f(S.eloAvg, "")}</b></li>
      <li>Chuyển hóa lợi thế (+3 → thắng): <b>${pct(S.conv[0], S.conv[1])}</b> (${S.conv[0]}/${S.conv[1]})</li>
      <li>Cứu ván (−3 → không thua): <b>${pct(S.save[0], S.save[1])}</b> (${S.save[0]}/${S.save[1]})</li>
    </ul>`);
    H.push(`<h4>Theo giai đoạn</h4><table class="stat-tbl"><tr><th>Giai đoạn</th><th>Chính xác</th><th>Lỗi ??</th></tr>` +
      ["opening", "middlegame", "endgame"].map((ph) =>
        `<tr><td>${PHASE_NAMES[ph]}</td><td>${f(S.phase[ph])}</td><td>${S.blunderPhase[ph] || 0}</td></tr>`
      ).join("") + `</table>`);
    const tagRows = Object.entries(S.tags).sort((a, b) => b[1] - a[1]);
    if (tagRows.length) {
      H.push(`<h4>Kiểu lỗi thường gặp</h4><table class="stat-tbl"><tr><th>Lỗi</th><th>Lần</th></tr>` +
        tagRows.map(([k, v]) => `<tr><td>${esc(TAG_NAMES[k] || k)}</td><td>${v}</td></tr>`).join("") + `</table>`);
    }
    if (S.openings.length) {
      H.push(`<h4>Khai cuộc</h4><table class="stat-tbl"><tr><th>Khai cuộc</th><th>Màu</th><th>Ván</th><th>Chính xác</th></tr>` +
        S.openings.slice(0, 15).map((o) =>
          `<tr><td>${esc(o.name)}</td><td>${o.color === "w" ? "Trắng" : "Đen"}</td><td>${o.n}</td><td>${f(avg(o.acc))}</td></tr>`
        ).join("") + `</table>`);
    }
  }
  return H.join("");
}
