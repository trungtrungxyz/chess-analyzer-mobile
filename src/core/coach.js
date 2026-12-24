/**
 * Hồ sơ kỳ thủ chuyên sâu, theo dõi Elo theo thời gian, lời khuyên cá nhân hóa
 * và sinh bài tập huấn luyện trực tiếp từ các ván đấu của người dùng.
 */
import { Chess } from "chess.js";
import { CLASSES, TAG_NAMES, PHASE_NAMES, esc } from "./explain.js";

const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, Math.round(v)));
const avg = (xs) => {
  const v = xs.filter((x) => x !== null && x !== undefined && !Number.isNaN(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};

export const SKILL_META = [
  { key: "attack", label: "Tấn công", icon: "⚔️" },
  { key: "defense", label: "Phòng thủ", icon: "🛡️" },
  { key: "thinking", label: "Tư duy", icon: "🧠" },
  { key: "flexibility", label: "Linh hoạt", icon: "🤸" },
  { key: "precision", label: "Chính xác", icon: "🎯" },
  { key: "endgame", label: "Tàn cuộc", icon: "👑" },
];

/**
 * Tính 6 chỉ số kỹ năng (0-100), lịch sử Elo, điểm mạnh/yếu và lộ trình tập luyện.
 */
export function computePlayerProfile(games) {
  const mine = games.filter((g) => g.my_color && g.analysis).slice().reverse(); // cũ -> mới
  const n = mine.length;

  const eloHistory = [];
  const accs = [], openAccs = [], midAccs = [], endAccs = [];
  const wAccs = [], bAccs = [];
  const openingsSet = new Set();

  let totMoves = 0, blunders = 0, mistakes = 0, bright = 0;
  let convWin = 0, convTot = 0, saveOk = 0, saveTot = 0;
  const tagCounts = {};

  for (const g of mine) {
    const a = g.analysis;
    const col = g.my_color;
    const side = col === "w" ? a.white : a.black;
    const acc = side.accuracy ?? 50;
    const elo = side.estElo ?? Math.round(400 + acc * 18);

    eloHistory.push({
      id: g.id, date: g.date, elo, acc,
      label: `${g.white} vs ${g.black}`,
      result: g.result,
    });

    accs.push(acc);
    if (col === "w") wAccs.push(acc);
    else bAccs.push(acc);
    if (side.phaseAcc.opening !== null) openAccs.push(side.phaseAcc.opening);
    if (side.phaseAcc.middlegame !== null) midAccs.push(side.phaseAcc.middlegame);
    if (side.phaseAcc.endgame !== null) endAccs.push(side.phaseAcc.endgame);
    if (a.opening) openingsSet.add(a.opening);

    totMoves += side.nMoves || 0;
    blunders += side.counts.blunder || 0;
    mistakes += (side.counts.mistake || 0) + (side.counts.miss || 0);
    bright += (side.counts.brilliant || 0) + (side.counts.great || 0) + (side.counts.best || 0);

    for (const [k, v] of Object.entries(side.tags || {})) {
      tagCounts[k] = (tagCounts[k] || 0) + v;
    }

    const r = g.result === "1/2-1/2" ? "draw"
      : (g.result === "1-0" ? (col === "w" ? "win" : "loss")
        : (g.result === "0-1" ? (col === "b" ? "win" : "loss") : null));
    const sgn = col === "w" ? 1 : -1;
    const ev = (a.evalsWhite || []).map((x) => sgn * x);
    if (ev.length && Math.max(...ev) >= 300) {
      convTot++;
      if (r === "win") convWin++;
    }
    if (ev.length && Math.min(...ev) <= -300) {
      saveTot++;
      if (r === "win" || r === "draw") saveOk++;
    }
  }

  if (n === 0) {
    return {
      n: 0,
      scores: { attack: 50, defense: 50, thinking: 50, flexibility: 50, precision: 50, endgame: 50 },
      overall: 50,
      currentElo: null,
      eloDelta: 0,
      eloHistory: [],
      strengths: [],
      weaknesses: [],
      advice: ["Hãy nhập và phân tích ít nhất 1 ván cờ (từ Lichess, Chess.com, PGN hoặc Ghi màn hình Android) để hệ thống chấm chỉ số và thiết kế lộ trình huấn luyện riêng cho bạn."],
      plan: [],
    };
  }

  const avgAcc = avg(accs) ?? 60;
  const avgMid = avg(midAccs) ?? avgAcc;
  const avgOpen = avg(openAccs) ?? avgAcc;
  const avgEnd = avg(endAccs) ?? avgAcc;

  // 1) Tấn công: tỷ lệ chuyển hóa ưu thế + tỷ lệ nước tốt nhất/tuyệt vời - phạt bỏ lỡ chiến thuật/chiếu hết
  const convScore = convTot ? (convWin / convTot) * 100 : avgAcc;
  const sharpRatio = totMoves ? (bright / totMoves) * 100 : 40;
  const missedAtk = ((tagCounts.missed_tactic || 0) + (tagCounts.missed_mate || 0) * 1.5 + (tagCounts.missed_capture || 0)) / n;
  const attack = clamp(0.45 * convScore + 0.35 * avgMid + 0.2 * Math.min(100, sharpRatio * 1.6) - missedAtk * 7);

  // 2) Phòng thủ: cứu thế cờ kém + tránh bị chiếu hết/đòn đôi/đòn chiến thuật
  const saveScore = saveTot ? Math.min(100, 45 + (saveOk / saveTot) * 55) : avgAcc;
  const defErr = ((tagCounts.allowed_mate || 0) * 1.8 + (tagCounts.allowed_fork || 0) * 1.2 + (tagCounts.allowed_tactic || 0)) / n;
  const defense = clamp(0.55 * avgAcc + 0.45 * saveScore - defErr * 8);

  // 3) Tư duy / Chiến lược: độ chính xác trung cuộc + khai cuộc - lỗi thụ động / Hậu ra sớm / Mã biên
  const posErr = ((tagCounts.passive || 0) + (tagCounts.queen_early || 0) + (tagCounts.rim_knight || 0)) / n;
  const thinking = clamp(0.55 * avgMid + 0.45 * avgOpen - posErr * 6);

  // 4) Linh hoạt: cân bằng Trắng/Đen + đa dạng khai cuộc + đồng đều các giai đoạn
  const wA = avg(wAccs), bA = avg(bAccs);
  const colorGap = (wA !== null && bA !== null) ? Math.abs(wA - bA) : 5;
  const phaseVals = [avgOpen, avgMid, avgEnd];
  const phaseSpread = Math.max(...phaseVals) - Math.min(...phaseVals);
  const varietyBonus = Math.min(15, openingsSet.size * 3);
  const flexibility = clamp(avgAcc + varietyBonus - colorGap * 0.9 - phaseSpread * 0.4);

  // 5) Chính xác / Kỷ luật: ít blunder & ít treo quân
  const blRate = totMoves ? (blunders / totMoves) * 100 : 5;
  const hangPerGame = (tagCounts.hang_piece || 0) / n;
  const precision = clamp(100 - blRate * 4.8 - hangPerGame * 7 - (mistakes / Math.max(1, totMoves)) * 90);

  // 6) Tàn cuộc
  const endErr = (tagCounts.endgame_technique || 0) / n;
  const endgame = clamp(avgEnd - endErr * 8);

  const scores = { attack, defense, thinking, flexibility, precision, endgame };
  const overall = clamp((attack + defense + thinking + flexibility + precision + endgame) / 6);

  // Elo hiện tại (trung bình có trọng số 5 ván gần nhất) & chênh lệch so với 5 ván trước đó
  const recent5 = eloHistory.slice(-5);
  const prev5 = eloHistory.slice(-10, -5);
  const currentElo = Math.round(avg(recent5.map((x) => x.elo)) / 5) * 5;
  const prevElo = prev5.length ? Math.round(avg(prev5.map((x) => x.elo)) / 5) * 5 : currentElo;
  const eloDelta = currentElo - prevElo;

  // Điểm mạnh & điểm yếu
  const ranked = SKILL_META.map((m) => ({ ...m, val: scores[m.key] })).sort((a, b) => b.val - a.val);
  const strengths = ranked.slice(0, 2);
  const weaknesses = ranked.slice(-2).reverse();

  // Lời khuyên cá nhân hóa
  const advice = [];
  advice.push(`Điểm mạnh nổi bật của bạn là <b>${strengths[0].icon} ${strengths[0].label} (${strengths[0].val}/100)</b> và <b>${strengths[1].icon} ${strengths[1].label} (${strengths[1].val}/100)</b>.`);
  advice.push(`Kỹ năng cần ưu tiên cải thiện nhất hiện nay: <b>${weaknesses[0].icon} ${weaknesses[0].label} (${weaknesses[0].val}/100)</b>.`);

  const wKey = weaknesses[0].key;
  const specificTips = {
    attack: "Khi có lợi thế (+2 trở lên), đừng vội đổi hết quân – hãy kiểm tra các nước Chiếu, Ăn quân, Đe dọa (CCT) để tìm đòn dứt điểm.",
    defense: "Trước mỗi nước đi của mình, hãy hỏi: 'Đối thủ vừa đi nước này định đe dọa gì?' (chiếu hết, đòn đôi, hay bắt quân).",
    thinking: "Trong trung cuộc, hãy tìm quân đứng kém nhất của mình để cải thiện vị trí và kiểm soát các ô trung tâm / cột mở thay vì đi nước chờ thụ động.",
    flexibility: "Độ ổn định giữa cầm Trắng/Đen hoặc giữa các giai đoạn còn chênh lệch. Hãy chọn 1 khai cuộc chắc chắn cho mỗi bên Trắng và Đen để luyện nhuần nhuyễn.",
    precision: "Bạn vẫn để mất điểm do nước sai lầm nghiêm trọng (??) hoặc treo quân. Hãy tập thói quen 'kiểm tra an toàn 3 giây' trước khi thả tay.",
    endgame: "Tàn cuộc là nơi dễ kiếm điểm nhất! Hãy tập trung vào nguyên tắc: đưa Vua vào trung tâm sớm, đẩy Tốt thông và nắm chắc tàn cuộc Tốt & Xe cơ bản.",
  };
  advice.push(specificTips[wKey]);

  if (Object.keys(tagCounts).length) {
    const topTag = Object.entries(tagCounts).sort((a, b) => b[1] - a[1])[0];
    advice.push(`Lỗi lặp lại nhiều nhất qua ${n} ván: <b>${esc(TAG_NAMES[topTag[0]] || topTag[0])}</b> (${topTag[1]} lần).`);
  }

  // Lộ trình bài tập đề xuất
  const plan = [
    `<b>Bài tập 1 (Ưu tiên #1 – ${weaknesses[0].label}):</b> Giải 5 bài tập tương tác bên dưới (ưu tiên các thế cờ rút trực tiếp từ sai lầm của chính bạn).`,
    `<b>Bài tập 2 (Ưu tiên #2 – ${weaknesses[1].label}):</b> Xem lại các khoảnh khắc then chốt trong 3 ván gần nhất và tự đi thử biến khác trên bàn phân tích.`,
    currentElo < 1200
      ? "<b>Mục tiêu Elo (<1200):</b> Giảm số lần để treo quân xuống dưới 1 lần/ván là Elo thực chiến sẽ tăng rất nhanh."
      : currentElo < 1700
        ? "<b>Mục tiêu Elo (1200–1700):</b> Luyện tính toán trước 2–3 nước (đòn đôi, ghim, chiếu mở) và hoàn thiện 2 hệ thống khai cuộc tủ."
        : "<b>Mục tiêu Elo (1700+):</b> Nâng độ chính xác tàn cuộc, tối ưu cấu trúc Tốt và chuyển hóa dứt khoát các ván có ưu thế +2.",
  ];

  return {
    n, scores, overall, currentElo, eloDelta, eloHistory,
    strengths, weaknesses, advice, plan,
  };
}

// Bộ bài tập mẫu tiếng Việt theo từng nhóm kỹ năng (dùng bổ sung khi người dùng chưa có nhiều ván)
const STARTER_PUZZLES = [
  {
    id: "st_atk_1",
    skill: "attack",
    title: "⚔️ Tấn công – Đòn chiếu hết hàng cuối",
    prompt: "Trắng đi trước và chiếu hết trong 1 nước!",
    fen: "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1",
    bestUci: "d1d8",
    hint: "Hãy nhìn vào hàng số 8 của Vua Đen!",
    explain: "Rd8# là đòn chiếu hết hàng cuối kinh điển vì 3 quân Tốt f7-g7-h7 tự chặn đường thoát của Vua Đen.",
  },
  {
    id: "st_atk_2",
    skill: "attack",
    title: "⚔️ Tấn công – Đòn đôi Mã bắt Hậu",
    prompt: "Trắng đi trước, tìm nước đi thắng vật chất lớn!",
    fen: "r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4",
    bestUci: "f3g5",
    hint: "Tập trung tấn công điểm yếu f7 bằng 2 quân!",
    explain: "Ng5 phối hợp với Tượng c4 tấn công mạnh vào ô f7 – điểm yếu nhất trong khai cuộc của Đen.",
  },
  {
    id: "st_def_1",
    skill: "defense",
    title: "🛡️ Phòng thủ – Chặn đe dọa chiếu hết",
    prompt: "Đen đi trước: Trắng đang dọa Qxf7#. Hãy tìm nước phòng thủ tốt nhất!",
    fen: "r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3",
    bestUci: "g7g6",
    hint: "Vừa chặn đường Hậu tới f7, vừa đuổi Hậu Trắng!",
    explain: "g6 chặn đứng đòn chiếu hết Scholar's Mate tại f7 đồng thời phản công đuổi Hậu Trắng.",
  },
  {
    id: "st_prec_1",
    skill: "precision",
    title: "🎯 Chính xác – Ăn quân miễn phí",
    prompt: "Trắng đi trước: Đen vừa để lộ một quân không được bảo vệ. Hãy tìm ra!",
    fen: "rnbqkbnr/ppp2ppp/8/3pp3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 3",
    bestUci: "f3e5",
    hint: "Kiểm tra quân Tốt ở trung tâm của Đen.",
    explain: "Nxe5 ăn Tốt e5 hoàn toàn miễn phí và đặt Mã ở vị trí trung tâm rất mạnh.",
  },
  {
    id: "st_end_1",
    skill: "endgame",
    title: "👑 Tàn cuộc – Chiếm đối Vua (Opposition)",
    prompt: "Trắng đi trước: tìm nước Vua chính xác để hộ tống Tốt phong cấp!",
    fen: "4k3/8/4K3/4P3/8/8/8/8 w - - 0 1",
    bestUci: "e6d6",
    hint: "Đưa Vua lên phía trước hoặc chếch sang cánh để mở đường cho Tốt tiến lên e6.",
    explain: "Kd6 (hoặc Kf6) giữ thế chủ động, buộc Vua Đen lùi và giúp Tốt e5 tiến lên phong cấp an toàn.",
  },
  {
    id: "st_think_1",
    skill: "thinking",
    title: "🧠 Tư duy – Phát triển & Nhập thành an toàn",
    prompt: "Trắng đi trước: hoàn tất phát triển khai cuộc bằng nước đi vững chắc nhất!",
    fen: "r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4",
    bestUci: "e1g1",
    hint: "Đưa Vua vào nơi an toàn và kích hoạt Xe cánh Vua.",
    explain: "Nhập thành ngắn (O-O) giúp Vua Trắng an toàn tuyệt đối và chuẩn bị đưa Xe ra cột trung tâm e1.",
  },
];

function classifyPuzzleSkill(mv) {
  if (mv.phase === "endgame") return "endgame";
  const tags = mv.tags || [];
  if (tags.includes("missed_mate") || tags.includes("missed_tactic") || tags.includes("missed_capture")) return "attack";
  if (tags.includes("allowed_mate") || tags.includes("allowed_fork") || tags.includes("allowed_tactic")) return "defense";
  if (tags.includes("hang_piece") || mv.cls === "blunder") return "precision";
  return "thinking";
}

/**
 * Trích xuất bài tập từ chính các ván đấu của người dùng (ưu tiên điểm yếu nhất),
 * bổ sung bài tập mẫu nếu chưa đủ 6 bài.
 */
export function buildTrainingPuzzles(games, profile) {
  const weakOrder = (profile.weaknesses || []).map((w) => w.key);
  const personal = [];

  for (const g of games) {
    if (!g.my_color || !g.analysis) continue;
    for (const mv of g.analysis.moves || []) {
      if (mv.color !== g.my_color) continue;
      if (!["mistake", "miss", "blunder"].includes(mv.cls)) continue;
      if (!mv.bestUci || mv.bestUci === mv.uci || mv.wpLoss < 10) continue;
      const skill = classifyPuzzleSkill(mv);
      const meta = SKILL_META.find((m) => m.key === skill) || SKILL_META[0];
      const moveNum = Math.floor(mv.ply / 2) + 1;
      personal.push({
        id: `p_${g.id}_${mv.ply}`,
        skill,
        isPersonal: true,
        priority: (weakOrder.includes(skill) ? 100 : 0) + mv.wpLoss,
        title: `${meta.icon} Từ ván của bạn (${meta.label})`,
        prompt: `Ván ${g.white} vs ${g.black} – Nước ${moveNum}${mv.color === "w" ? "." : "..."}: Bạn đã đi <b>${esc(mv.san)}</b> (${CLASSES[mv.cls][1]}). Hãy tìm nước tốt nhất của Stockfish!`,
        fen: mv.fenBefore,
        bestUci: mv.bestUci,
        hint: `Hãy thử di chuyển quân ở ô ${mv.bestUci.slice(0, 2).toUpperCase()}!`,
        explain: `Nước tốt nhất là <b>${esc(mv.bestSan || mv.bestUci)}</b> (tránh mất ${mv.wpLoss.toFixed(0)}% cơ hội thắng so với ${esc(mv.san)}).`,
      });
    }
  }

  personal.sort((a, b) => b.priority - a.priority);
  const list = personal.slice(0, 15);
  if (list.length < 6) {
    const sortedStarters = STARTER_PUZZLES.slice().sort(
      (a, b) => (weakOrder.includes(b.skill) ? 1 : 0) - (weakOrder.includes(a.skill) ? 1 : 0)
    );
    for (const s of sortedStarters) {
      if (list.length >= 8) break;
      list.push(s);
    }
  }
  return list;
}
