/**
 * Biểu đồ lợi thế (EvalGraph) và biểu đồ xu hướng độ chính xác (TrendChart) cảm ứng.
 */
import { winPct } from "../core/engine.js";

export function drawEvalGraph(canvas, evals, marks, currentPly) {
  const ctx = canvas.getContext("2d");
  const rect = canvas.getBoundingClientRect();
  const W = Math.max(200, Math.floor(rect.width));
  const H = Math.max(80, Math.floor(rect.height || 90));
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  ctx.fillStyle = "#3a3835";
  ctx.fillRect(0, 0, W, H);
  if (!evals || evals.length < 2) {
    ctx.fillStyle = "#aaa";
    ctx.font = "12px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Biểu đồ lợi thế sẽ hiện sau khi phân tích", W / 2, H / 2 + 4);
    return;
  }
  const n = evals.length - 1;
  const xy = (i, v) => [4 + ((W - 8) * i) / n, H * (1 - winPct(v) / 100)];
  ctx.beginPath();
  ctx.moveTo(4, H);
  for (let i = 0; i < evals.length; i++) {
    const [x, y] = xy(i, evals[i]);
    ctx.lineTo(x, y);
  }
  ctx.lineTo(W - 4, H);
  ctx.closePath();
  ctx.fillStyle = "#f0f0f0";
  ctx.fill();

  ctx.strokeStyle = "#888";
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(0, H / 2);
  ctx.lineTo(W, H / 2);
  ctx.stroke();
  ctx.setLineDash([]);

  for (const [idxStr, col] of Object.entries(marks || {})) {
    const i = parseInt(idxStr, 10);
    if (i >= 0 && i < evals.length) {
      const [x, y] = xy(i, evals[i]);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(x, y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const [cx] = xy(currentPly, 0);
  ctx.strokeStyle = "#2f80ed";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx, 0);
  ctx.lineTo(cx, H);
  ctx.stroke();
}

export function drawTrendChart(canvas, points) {
  const ctx = canvas.getContext("2d");
  const rect = canvas.getBoundingClientRect();
  const W = Math.max(240, Math.floor(rect.width));
  const H = 150;
  const dpr = window.devicePixelRatio || 1;
  canvas.style.height = H + "px";
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  ctx.fillStyle = "#1e222a";
  ctx.fillRect(0, 0, W, H);
  const L = 32, R = 10, T = 20, B = 18;
  ctx.fillStyle = "#d0d7de";
  ctx.font = "bold 11px sans-serif";
  ctx.fillText("Độ chính xác theo thời gian (%)", L, 13);

  for (const v of [20, 40, 60, 80, 100]) {
    const y = T + (H - T - B) * (1 - v / 100);
    ctx.strokeStyle = "#2e3440";
    ctx.beginPath();
    ctx.moveTo(L, y);
    ctx.lineTo(W - R, y);
    ctx.stroke();
    ctx.fillStyle = "#8b949e";
    ctx.font = "10px sans-serif";
    ctx.fillText(String(v), 6, y + 3);
  }
  const pts = (points || []).filter((p) => p.acc !== null && p.acc !== undefined);
  if (!pts.length) return;
  const n = pts.length;
  const xy = (i, v) => [L + ((W - L - R) * i) / Math.max(1, n - 1), T + (H - T - B) * (1 - v / 100)];

  ctx.strokeStyle = "#58a6ff";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  pts.forEach((p, i) => {
    const [x, y] = xy(i, p.acc);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  // Trung bình 5 ván gần nhất
  ctx.strokeStyle = "#f0883e";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  pts.forEach((_, i) => {
    const seg = pts.slice(Math.max(0, i - 4), i + 1).map((x) => x.acc);
    const m = seg.reduce((a, b) => a + b, 0) / seg.length;
    const [x, y] = xy(i, m);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  ctx.fillStyle = "#58a6ff";
  pts.forEach((p, i) => {
    const [x, y] = xy(i, p.acc);
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fill();
  });
}

/**
 * Biểu đồ Radar 6 chỉ số kỹ năng (Tấn công, Phòng thủ, Tư duy, Linh hoạt, Chính xác, Tàn cuộc).
 */
export function drawRadarChart(canvas, scores, meta) {
  const ctx = canvas.getContext("2d");
  const rect = canvas.getBoundingClientRect();
  const W = Math.max(260, Math.floor(rect.width));
  const H = 240;
  const dpr = window.devicePixelRatio || 1;
  canvas.style.height = H + "px";
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  ctx.fillStyle = "#1a1f29";
  ctx.fillRect(0, 0, W, H);

  const cx = W / 2, cy = H / 2 + 4;
  const R = Math.min(W, H) * 0.34;
  const n = meta.length;

  // Vòng lưới 25 / 50 / 75 / 100
  for (const frac of [0.25, 0.5, 0.75, 1]) {
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const ang = -Math.PI / 2 + (i * 2 * Math.PI) / n;
      const x = cx + Math.cos(ang) * R * frac;
      const y = cy + Math.sin(ang) * R * frac;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = frac === 1 ? "#3e4656" : "#2a303c";
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Trục & nhãn
  for (let i = 0; i < n; i++) {
    const ang = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    const ex = cx + Math.cos(ang) * R;
    const ey = cy + Math.sin(ang) * R;
    ctx.strokeStyle = "#2e3543";
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    const lx = cx + Math.cos(ang) * (R + 26);
    const ly = cy + Math.sin(ang) * (R + 20);
    const v = scores[meta[i].key] ?? 50;
    ctx.fillStyle = "#e6edf3";
    ctx.font = "bold 11px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`${meta[i].label}`, lx, ly - 6);
    ctx.fillStyle = v >= 75 ? "#7ee787" : v >= 55 ? "#f6d575" : "#ff7b72";
    ctx.font = "bold 11px sans-serif";
    ctx.fillText(`${v}`, lx, ly + 7);
  }

  // Đa giác kỹ năng
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const ang = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    const frac = Math.max(0.08, (scores[meta[i].key] ?? 50) / 100);
    const x = cx + Math.cos(ang) * R * frac;
    const y = cy + Math.sin(ang) * R * frac;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = "rgba(118, 150, 86, 0.38)";
  ctx.fill();
  ctx.strokeStyle = "#a3d160";
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Điểm đỉnh
  ctx.fillStyle = "#a3d160";
  for (let i = 0; i < n; i++) {
    const ang = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    const frac = Math.max(0.08, (scores[meta[i].key] ?? 50) / 100);
    ctx.beginPath();
    ctx.arc(cx + Math.cos(ang) * R * frac, cy + Math.sin(ang) * R * frac, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Biểu đồ tiến bộ Elo ước lượng theo thời gian.
 */
export function drawEloChart(canvas, eloHistory) {
  const ctx = canvas.getContext("2d");
  const rect = canvas.getBoundingClientRect();
  const W = Math.max(240, Math.floor(rect.width));
  const H = 150;
  const dpr = window.devicePixelRatio || 1;
  canvas.style.height = H + "px";
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  ctx.fillStyle = "#1a1f29";
  ctx.fillRect(0, 0, W, H);
  const L = 40, R = 12, T = 22, B = 18;
  ctx.fillStyle = "#d0d7de";
  ctx.font = "bold 11px sans-serif";
  ctx.fillText("Biểu đồ Elo ước lượng theo ván đấu", L, 14);

  const pts = eloHistory || [];
  if (!pts.length) {
    ctx.fillStyle = "#8b949e";
    ctx.textAlign = "center";
    ctx.fillText("Phân tích ván đấu để theo dõi biểu đồ Elo của bạn", W / 2, H / 2 + 6);
    ctx.textAlign = "left";
    return;
  }

  const elos = pts.map((p) => p.elo);
  const lo = Math.max(300, Math.floor((Math.min(...elos) - 100) / 100) * 100);
  const hi = Math.min(3400, Math.ceil((Math.max(...elos) + 100) / 100) * 100);
  const span = Math.max(200, hi - lo);

  for (let k = 0; k <= 4; k++) {
    const v = Math.round(lo + (span * k) / 4);
    const y = T + (H - T - B) * (1 - (v - lo) / span);
    ctx.strokeStyle = "#2b3240";
    ctx.beginPath();
    ctx.moveTo(L, y);
    ctx.lineTo(W - R, y);
    ctx.stroke();
    ctx.fillStyle = "#8b949e";
    ctx.font = "10px sans-serif";
    ctx.fillText(String(v), 4, y + 3);
  }

  const n = pts.length;
  const xy = (i, v) => [L + ((W - L - R) * i) / Math.max(1, n - 1), T + (H - T - B) * (1 - (v - lo) / span)];

  // Đường Elo từng ván
  ctx.strokeStyle = "#58a6ff";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  pts.forEach((p, i) => {
    const [x, y] = xy(i, p.elo);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  // Đường xu hướng trung bình 5 ván
  ctx.strokeStyle = "#a3d160";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  pts.forEach((_, i) => {
    const seg = pts.slice(Math.max(0, i - 4), i + 1).map((x) => x.elo);
    const m = seg.reduce((a, b) => a + b, 0) / seg.length;
    const [x, y] = xy(i, m);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  ctx.fillStyle = "#58a6ff";
  pts.forEach((p, i) => {
    const [x, y] = xy(i, p.elo);
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fill();
  });
}
