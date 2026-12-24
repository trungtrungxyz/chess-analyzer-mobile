/**
 * Giải thích nước đi chi tiết bằng Tiếng Việt.
 */
import { Chess } from "chess.js";
import * as T from "./tactics.js";
import { fmtScore, MATE_CP } from "./engine.js";

export const CLASSES = {
  brilliant: ["Xuất sắc", "!!", "#1baca6"],
  great: ["Tuyệt vời", "!", "#5c8bb0"],
  best: ["Tốt nhất", "★", "#81b64c"],
  excellent: ["Rất tốt", "👍", "#96bc4b"],
  good: ["Tốt", "✓", "#95b776"],
  book: ["Nước sách", "📖", "#a88865"],
  forced: ["Bắt buộc", "□", "#97a1a6"],
  inaccuracy: ["Thiếu chính xác", "?!", "#f7c045"],
  mistake: ["Sai lầm", "?", "#e58f2a"],
  miss: ["Bỏ lỡ", "✗", "#ee6b55"],
  blunder: ["Sai lầm nghiêm trọng", "??", "#ca3431"],
};

export const CLASS_ORDER = [
  "brilliant", "great", "best", "excellent", "good", "book", "forced",
  "inaccuracy", "mistake", "miss", "blunder",
];

export const TAG_NAMES = {
  hang_piece: "Để treo quân (quân bị ăn miễn phí)",
  allowed_tactic: "Để đối thủ có đòn chiến thuật thắng vật chất",
  allowed_mate: "Để đối thủ có đòn chiếu hết",
  allowed_fork: "Để đối thủ đánh đòn đôi",
  missed_capture: "Bỏ lỡ cơ hội ăn quân miễn phí",
  missed_tactic: "Bỏ lỡ đòn chiến thuật thắng vật chất",
  missed_mate: "Bỏ lỡ chiếu hết",
  missed_fork: "Bỏ lỡ đòn đôi",
  queen_early: "Đưa Hậu ra quá sớm",
  rim_knight: "Đưa Mã ra biên",
  passive: "Nước đi thụ động, bỏ qua ý đồ của đối thủ",
  endgame_technique: "Kỹ thuật tàn cuộc chưa chính xác",
};

export const PHASE_NAMES = { opening: "Khai cuộc", middlegame: "Trung cuộc", endgame: "Tàn cuộc" };
const CENTER = new Set(["d4", "d5", "e4", "e5"]);

export function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function evalText(cpWhite) {
  if (Math.abs(cpWhite) >= MATE_CP - 1000) {
    const n = Math.max(1, Math.round((MATE_CP - Math.abs(cpWhite)) / 10));
    return `${cpWhite > 0 ? "Trắng" : "Đen"} có chiếu hết sau ${n} nước`;
  }
  const v = cpWhite / 100;
  const a = Math.abs(v);
  const who = v > 0 ? "Trắng" : "Đen";
  if (a < 0.3) return "thế cờ cân bằng";
  if (a < 0.9) return `${who} nhỉnh hơn một chút`;
  if (a < 2.0) return `${who} có ưu thế rõ`;
  if (a < 4.0) return `${who} có ưu thế lớn`;
  return `${who} đang thắng`;
}

export function describeMove(moveObj) {
  if (!moveObj) return "";
  let s;
  if (moveObj.flags.includes("k")) s = "Nhập thành cánh Vua (O-O)";
  else if (moveObj.flags.includes("q")) s = "Nhập thành cánh Hậu (O-O-O)";
  else {
    const name = T.PNAME[moveObj.piece];
    if (moveObj.captured) {
      if (moveObj.flags.includes("e")) s = `${name} ${moveObj.from} bắt Tốt qua đường tại ${moveObj.to}`;
      else s = `${name} ${moveObj.from} ăn ${T.PNAME[moveObj.captured]} ${moveObj.to}`;
    } else {
      s = `${name} đi từ ${moveObj.from} đến ${moveObj.to}`;
    }
    if (moveObj.promotion) s += `, phong cấp thành ${T.PNAME[moveObj.promotion]}`;
  }
  if (moveObj.san.endsWith("#")) s += " – CHIẾU HẾT";
  else if (moveObj.san.endsWith("+")) s += ", chiếu Vua";
  return s;
}

export function sanLine(fen, pvUcis, maxLen = 10) {
  if (!pvUcis || !pvUcis.length) return "";
  const b = new Chess(fen);
  const parts = [];
  for (let i = 0; i < Math.min(maxLen, pvUcis.length); i++) {
    const u = pvUcis[i];
    const num = b.moveNumber();
    const turn = b.turn();
    let m;
    try {
      m = b.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || undefined });
    } catch {
      break;
    }
    if (turn === "w") parts.push(`${num}. ${m.san}`);
    else if (i === 0) parts.push(`${num}... ${m.san}`);
    else parts.push(m.san);
  }
  return parts.join(" ");
}

function matWords(n) {
  const a = Math.abs(n);
  if (a >= 9) return `${a} điểm (tương đương một quân Hậu)`;
  if (a >= 5) return `${a} điểm (tương đương một quân Xe)`;
  if (a >= 3) return `${a} điểm (tương đương một quân nhẹ)`;
  if (a === 2) return "2 điểm (khoảng hai Tốt)";
  return "1 điểm (một Tốt)";
}

function moveMotifs(fenBefore, moveObj, ply) {
  const out = [];
  const after = new Chess(fenBefore);
  after.move(moveObj);
  if (after.isCheckmate()) {
    out.push(["mate", "Nước đi chiếu hết, kết thúc ván cờ."]);
    return out;
  }
  if (moveObj.captured) {
    out.push(["capture", `Bắt ${T.PNAME[moveObj.captured]} tại ${moveObj.to}.`]);
  }
  const fk = T.forkTargets(after, moveObj.to);
  if (fk.length) {
    const names = fk.map((x) => `${T.PNAME[x.type]} ${x.sq}`).join(", ");
    out.push(["fork", `Đòn đôi! ${T.PNAME[moveObj.piece]} ở ${moveObj.to} đồng thời tấn công: ${names}.`]);
  }
  if (moveObj.flags.includes("k") || moveObj.flags.includes("q")) {
    out.push(["castle", "Nhập thành: đưa Vua vào nơi an toàn và kích hoạt Xe."]);
  }
  if (moveObj.promotion) {
    out.push(["promotion", `Phong cấp Tốt thành ${T.PNAME[moveObj.promotion]}.`]);
  } else if (moveObj.piece === "p" && T.isPassedPawn(after, moveObj.to, moveObj.color)) {
    const r = moveObj.color === "w" ? parseInt(moveObj.to[1], 10) : 9 - parseInt(moveObj.to[1], 10);
    if (r >= 5) out.push(["passed_pawn", `Đẩy Tốt thông lên hàng ${r} – tạo áp lực phong cấp.`]);
  }
  const open = ply < 24;
  if (open && !moveObj.captured) {
    const back = moveObj.color === "w" ? "1" : "8";
    if ((moveObj.piece === "n" || moveObj.piece === "b") && moveObj.from[1] === back) {
      out.push(["develop", `Phát triển ${T.PNAME[moveObj.piece]} ra khỏi hàng cuối.`]);
    }
    if (moveObj.piece === "q" && ply < 12) {
      out.push(["queen_early", "Đưa Hậu ra sớm – Hậu dễ bị quân nhẹ của đối thủ đuổi, mất nhịp phát triển."]);
    }
    if ((moveObj.piece === "p" || moveObj.piece === "n") && CENTER.has(moveObj.to)) {
      out.push(["center", "Tăng kiểm soát trung tâm (d4, e4, d5, e5)."]);
    }
  }
  if (moveObj.piece === "n" && (moveObj.to[0] === "a" || moveObj.to[0] === "h") && !moveObj.captured) {
    out.push(["rim_knight", 'Mã ở biên kiểm soát ít ô hơn ("Mã ở biên là Mã kém").']);
  }
  return out;
}

export function explainMove(ctx) {
  const { fenBefore, moveObj, cls, cpBefore, cpAfter, cpBest, bestUci, bestPv, replyPv,
    wpBefore, wpAfter, wpLoss, phase, alts, ply } = ctx;
  const board = new Chess(fenBefore);
  const me = board.turn();
  const sgn = me === "w" ? 1 : -1;
  const [label, sym, color] = CLASSES[cls];
  const after = new Chess(fenBefore);
  after.move(moveObj);
  const num = me === "w" ? `${board.moveNumber()}.` : `${board.moveNumber()}...`;
  const tags = [];

  const motifs = moveMotifs(fenBefore, moveObj, ply);
  for (const [tg] of motifs) {
    if (tg === "queen_early" || tg === "rim_knight") tags.push(tg);
  }

  const H = [];
  H.push(`<h3 class="ex-title"><span style="color:${color}">${esc(sym)}</span> ${esc(num)} ${esc(moveObj.san)} – <span style="color:${color}">${esc(label)}</span></h3>`);
  H.push(`<p><b>Nước đi:</b> ${esc(describeMove(moveObj))}.</p>`);
  H.push(`<p><b>Đánh giá Stockfish:</b><br>• Trước: ${fmtScore(sgn * cpBefore)} – ${esc(evalText(sgn * cpBefore))} (cơ hội thắng của ${T.COLOR_NAME[me]}: ${wpBefore.toFixed(0)}%).<br>• Sau: ${fmtScore(sgn * cpAfter)} – ${esc(evalText(sgn * cpAfter))} (cơ hội thắng: ${wpAfter.toFixed(0)}%).` +
    (wpLoss >= 0.5 ? `<br>• Nước này làm ${T.COLOR_NAME[me]} mất <b>${wpLoss.toFixed(1)}%</b> cơ hội thắng.` : "") + `</p>`);

  if (motifs.length) {
    H.push(`<p><b>Ý đồ / đặc điểm:</b></p><ul>${motifs.map(([, t]) => `<li>${esc(t)}</li>`).join("")}</ul>`);
  }

  const isBad = ["inaccuracy", "mistake", "blunder", "miss"].includes(cls);
  if (cls === "book") H.push("<p>Đây là nước đi lý thuyết khai cuộc đã được kiểm chứng.</p>");
  if (cls === "forced") H.push("<p>Đây là nước hợp lệ duy nhất trong thế cờ này.</p>");

  if (isBad) {
    const reasons = [];
    if (!after.isGameOver()) {
      const beforeHang = new Set(T.hangingPieces(board, me).map((x) => x.sq));
      const newHang = T.hangingPieces(after, me).filter((x) => !beforeHang.has(x.sq) || x.sq === moveObj.to);
      if (newHang.length) {
        newHang.sort((a, b) => b.gain - a.gain);
        const h = newHang[0];
        reasons.push(`Sau nước này, ${T.PNAME[h.type]} ở ${h.sq} bị treo – đối thủ có thể ăn và lời ${matWords(h.gain)}.`);
        tags.push("hang_piece");
      }
    }
    if (replyPv && replyPv.length) {
      try {
        const ab = new Chess(after.fen());
        const r0 = ab.move({ from: replyPv[0].slice(0, 2), to: replyPv[0].slice(2, 4), promotion: replyPv[0][4] || undefined });
        reasons.push(`Đối thủ sẽ đáp trả bằng <b>${esc(r0.san)}</b> (${esc(describeMove(r0))}).`);
        const fk = T.forkTargets(ab, r0.to);
        if (fk.length) tags.push("allowed_fork");
        if (cpAfter <= -(MATE_CP - 1000)) {
          const n = Math.max(1, Math.round((MATE_CP - Math.abs(cpAfter)) / 10));
          reasons.push(`<b>Nghiêm trọng:</b> nước này cho phép đối thủ chiếu hết sau ${n} nước.`);
          tags.push("allowed_mate");
        } else {
          const sw = T.pvMaterialSwing(after.fen(), replyPv, me, 8);
          if (sw <= -2) {
            reasons.push(`Theo biến tốt nhất, bạn sẽ mất khoảng ${matWords(sw)}.`);
            tags.push("allowed_tactic");
          }
        }
        reasons.push(`Biến chính sau nước của bạn: <i>${esc(sanLine(after.fen(), replyPv, 8))}</i>`);
      } catch { /* ignore */ }
    }
    const oppHang = !board.inCheck() ? T.hangingPieces(board, me === "w" ? "b" : "w") : [];
    if (oppHang.length && !moveObj.captured) {
      oppHang.sort((a, b) => b.gain - a.gain);
      const h = oppHang[0];
      reasons.push(`Bạn đã bỏ lỡ cơ hội ăn ${T.PNAME[h.type]} ở ${h.sq} (lời ${matWords(h.gain)}).`);
      tags.push("missed_capture");
    }
    const m1 = T.mateInOneMoves(board);
    if (m1.length && !m1.some((x) => x.san === moveObj.san)) {
      reasons.push(`Bạn đã bỏ lỡ <b>chiếu hết ngay lập tức</b> bằng ${esc(m1[0].san)}!`);
      tags.push("missed_mate");
    } else if (cpBest >= MATE_CP - 1000 && cpAfter < MATE_CP - 1000) {
      const n = Math.max(1, Math.round((MATE_CP - cpBest) / 10));
      reasons.push(`Bạn đã bỏ lỡ đòn chiếu hết sau ${n} nước.`);
      tags.push("missed_mate");
    }
    if (!reasons.length) {
      reasons.push("Nước đi làm thế cờ xấu đi: quân kém hoạt động hơn hoặc nhường sáng kiến cho đối thủ.");
      tags.push("passive");
    }
    H.push(`<p><b>Vì sao đây là nước ${esc(label.toLowerCase())}?</b></p><ul>${reasons.map((r) => `<li>${r}</li>`).join("")}</ul>`);
  }

  // Nước tốt nhất
  const playedUci = moveObj.from + moveObj.to + (moveObj.promotion || "");
  if (bestUci) {
    if (bestUci === playedUci) {
      if (cls !== "book" && cls !== "forced") H.push("<p>✅ Đây chính là nước đi tốt nhất của Stockfish.</p>");
    } else {
      try {
        const bb = new Chess(fenBefore);
        const bm = bb.move({ from: bestUci.slice(0, 2), to: bestUci.slice(2, 4), promotion: bestUci[4] || undefined });
        const gain = T.pvMaterialSwing(fenBefore, bestPv, me, 8);
        const items = [];
        if (gain >= 2 && isBad) {
          items.push(`Biến này giúp bạn thắng khoảng ${matWords(gain)}.`);
          tags.push("missed_tactic");
        }
        if (bestPv && bestPv.length) items.push(`Biến chính: <i>${esc(sanLine(fenBefore, bestPv, 10))}</i>`);
        H.push(`<p><b>Nước tốt nhất: ${esc(bm.san)}</b> (${esc(describeMove(bm))}), đánh giá ${fmtScore(sgn * cpBest)}.</p>`);
        if (items.length) H.push(`<ul>${items.map((x) => `<li>${x}</li>`).join("")}</ul>`);
      } catch { /* ignore */ }
    }
  }

  // Các phương án khác
  if (alts && alts.length > 1) {
    const rows = alts.map((a, idx) => {
      try {
        const bb = new Chess(fenBefore);
        const bm = bb.move({ from: a.uci.slice(0, 2), to: a.uci.slice(2, 4), promotion: a.uci[4] || undefined });
        return `<li>${idx + 1}. <b>${esc(bm.san)}</b> (${fmtScore(sgn * a.cp)}): <i>${esc(sanLine(fenBefore, a.pv, 6))}</i></li>`;
      } catch { return ""; }
    }).filter(Boolean);
    if (rows.length) H.push(`<p><b>Các phương án hàng đầu:</b></p><ul>${rows.join("")}</ul>`);
  }

  // Bài học
  const tips = [];
  if (tags.includes("hang_piece")) tips.push('Trước mỗi nước đi, hãy kiểm tra: "Sau nước này quân nào của mình bị tấn công mà chưa đủ bảo vệ?"');
  if (tags.includes("allowed_fork")) tips.push("Cẩn thận các ô mà Mã/Hậu đối thủ có thể nhảy vào đánh đòn đôi.");
  if (tags.includes("missed_capture") || tags.includes("missed_tactic")) tips.push("Luôn kiểm tra Chiếu – Ăn quân – Đe dọa trước khi chọn nước.");
  if (tags.includes("allowed_mate") || tags.includes("missed_mate")) tips.push("Luyện bài tập chiếu hết (mate in 1–3) thường xuyên để nhận diện nhanh hơn.");
  if (phase === "endgame" && isBad) {
    tips.push("Trong tàn cuộc: hoạt hóa Vua, đẩy Tốt thông và tính chính xác cuộc đua phong cấp.");
    tags.push("endgame_technique");
  }
  if (tips.length) H.push(`<p><b>💡 Bài học:</b></p><ul>${tips.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`);

  return { html: H.join(""), tags: Array.from(new Set(tags)) };
}
