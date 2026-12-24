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
