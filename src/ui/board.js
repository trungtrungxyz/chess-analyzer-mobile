/**
 * Bàn cờ cảm ứng (chạm để đi + kéo thả) bằng Canvas/SVG hoạt động 100% offline.
 */
import { Chess } from "chess.js";

const LIGHT = "#eeeed2";
const DARK = "#769656";
const HL_LAST = "rgba(255, 255, 0, 0.42)";
const HL_SEL = "rgba(20, 85, 30, 0.45)";

// Biểu tượng Unicode sắc nét kèm viền tương phản rõ trên mọi điện thoại Android & iOS
const GLYPH = {
  wp: "♙", wn: "♘", wb: "♗", wr: "♖", wq: "♕", wk: "♔",
  bp: "♟", bn: "♞", bb: "♝", br: "♜", bq: "♛", bk: "♚",
};

export class ChessBoardUI {
  constructor(canvas, onMove) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.onMove = onMove;
    this.chess = new Chess();
    this.flipped = false;
    this.lastMove = null;     // { from, to }
    this.arrows = [];         // [{ from, to, color }]
    this.badge = null;        // { sq, text, color }
    this.selected = null;
    this._bindEvents();
    this.resize();
  }

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const size = Math.max(240, Math.min(Math.floor(rect.width), 520));
    const dpr = window.devicePixelRatio || 1;
    this.size = size;
    this.canvas.style.width = size + "px";
    this.canvas.style.height = size + "px";
    this.canvas.width = Math.round(size * dpr);
    this.canvas.height = Math.round(size * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.draw();
  }

  setPosition(fen, { lastMove = null, arrows = [], badge = null } = {}) {
    this.chess = new Chess(fen);
    this.lastMove = lastMove;
    this.arrows = arrows || [];
    this.badge = badge;
    this.selected = null;
    this.draw();
  }

  setArrows(arrows) {
    this.arrows = arrows || [];
    this.draw();
  }

  flip() {
    this.flipped = !this.flipped;
    this.draw();
  }

  _sqToXY(sq) {
    const f = sq.charCodeAt(0) - 97;
    const r = parseInt(sq[1], 10) - 1;
    const col = this.flipped ? 7 - f : f;
    const row = this.flipped ? r : 7 - r;
    const s = this.size / 8;
    return { x: col * s, y: row * s, s };
  }

  _xyToSq(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const col = Math.floor(((clientX - rect.left) / rect.width) * 8);
    const row = Math.floor(((clientY - rect.top) / rect.height) * 8);
    if (col < 0 || col > 7 || row < 0 || row > 7) return null;
    const f = this.flipped ? 7 - col : col;
    const r = this.flipped ? row : 7 - row;
    return String.fromCharCode(97 + f) + (r + 1);
  }

  _bindEvents() {
    const handleTap = (cx, cy) => {
      const sq = this._xyToSq(cx, cy);
      if (!sq) return;
      if (this.selected && sq !== this.selected) {
        const legal = this.chess.moves({ square: this.selected, verbose: true }).filter((m) => m.to === sq);
        if (legal.length) {
          const m = legal.find((x) => !x.promotion || x.promotion === "q") || legal[0];
          this.selected = null;
          this.draw();
          if (this.onMove) this.onMove(m);
          return;
        }
      }
      const pc = this.chess.get(sq);
      if (pc && pc.color === this.chess.turn()) {
        this.selected = this.selected === sq ? null : sq;
      } else {
        this.selected = null;
      }
      this.draw();
    };

    this.canvas.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      handleTap(e.clientX, e.clientY);
    });
  }

  draw() {
    const ctx = this.ctx;
    const S = this.size / 8;
    ctx.clearRect(0, 0, this.size, this.size);

    const files = "abcdefgh";
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const sq = files[f] + (r + 1);
        const { x, y } = this._sqToXY(sq);
        const isLight = (f + r) % 2 === 1;
        ctx.fillStyle = isLight ? LIGHT : DARK;
        ctx.fillRect(x, y, S + 0.5, S + 0.5);

        if (this.lastMove && (sq === this.lastMove.from || sq === this.lastMove.to)) {
          ctx.fillStyle = HL_LAST;
          ctx.fillRect(x, y, S, S);
        }
        if (this.selected === sq) {
          ctx.fillStyle = HL_SEL;
          ctx.fillRect(x, y, S, S);
        }
        // Tọa độ
        ctx.fillStyle = isLight ? DARK : LIGHT;
        ctx.font = `bold ${Math.max(9, Math.floor(S * 0.18))}px sans-serif`;
        const bottomRank = this.flipped ? 7 : 0;
        const leftFile = this.flipped ? 7 : 0;
        if (r === bottomRank) {
          ctx.textAlign = "right";
          ctx.textBaseline = "bottom";
          ctx.fillText(files[f], x + S - 2, y + S - 1);
        }
        if (f === leftFile) {
          ctx.textAlign = "left";
          ctx.textBaseline = "top";
          ctx.fillText(String(r + 1), x + 2, y + 2);
        }
      }
    }

    // Vua đang bị chiếu
    if (this.chess.inCheck()) {
      for (const row of this.chess.board()) {
        for (const c of row) {
          if (c && c.type === "k" && c.color === this.chess.turn()) {
            const { x, y } = this._sqToXY(c.square);
            ctx.fillStyle = "rgba(231, 76, 60, 0.55)";
            ctx.beginPath();
            ctx.arc(x + S / 2, y + S / 2, S * 0.46, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }

    // Gợi ý nước đi hợp lệ
    if (this.selected) {
      const legal = this.chess.moves({ square: this.selected, verbose: true });
      for (const m of legal) {
        const { x, y } = this._sqToXY(m.to);
        ctx.beginPath();
        if (m.captured) {
          ctx.strokeStyle = "rgba(0,0,0,0.28)";
          ctx.lineWidth = S * 0.09;
          ctx.arc(x + S / 2, y + S / 2, S * 0.42, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.fillStyle = "rgba(0,0,0,0.25)";
          ctx.arc(x + S / 2, y + S / 2, S * 0.16, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Vẽ quân cờ
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `${Math.floor(S * 0.78)}px "Segoe UI Symbol", "Apple Symbols", "Noto Sans Symbols 2", serif`;
    for (const row of this.chess.board()) {
      for (const c of row) {
        if (!c) continue;
        const { x, y } = this._sqToXY(c.square);
        const cx = x + S / 2;
        const cy = y + S / 2 + S * 0.04;
        const ch = GLYPH[c.color + c.type];
        if (c.color === "w") {
          ctx.lineWidth = Math.max(1.5, S * 0.05);
          ctx.strokeStyle = "#1f1f1f";
          ctx.strokeText(GLYPH["b" + c.type], cx, cy);
          ctx.fillStyle = "#ffffff";
          ctx.fillText(GLYPH["b" + c.type], cx, cy);
        } else {
          ctx.lineWidth = Math.max(1, S * 0.03);
          ctx.strokeStyle = "#f5f5f5";
          ctx.strokeText(ch, cx, cy);
          ctx.fillStyle = "#181818";
          ctx.fillText(ch, cx, cy);
        }
      }
    }

    // Mũi tên Stockfish
    for (const a of this.arrows) this._drawArrow(a.from, a.to, a.color, S);

    // Huy hiệu phân loại nước đi
    if (this.badge) {
      const { x, y } = this._sqToXY(this.badge.sq);
      const r = S * 0.21;
      const bx = x + S - r * 0.85;
      const by = y + r * 0.85;
      ctx.fillStyle = this.badge.color;
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#fff";
      ctx.font = `bold ${Math.floor(r * 1.05)}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(this.badge.text, bx, by + 0.5);
    }
  }

  _drawArrow(from, to, color, S) {
    const a = this._sqToXY(from);
    const b = this._sqToXY(to);
    const ax = a.x + S / 2, ay = a.y + S / 2;
    const bx = b.x + S / 2, by = b.y + S / 2;
    const dx = bx - ax, dy = by - ay;
    const L = Math.hypot(dx, dy);
    if (L < 1) return;
    const ux = dx / L, uy = dy / L;
    const head = S * 0.36;
    const ex = bx - ux * head, ey = by - uy * head;
    const ctx = this.ctx;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = S * 0.15;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    const nx = -uy, ny = ux;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(ex + nx * head * 0.6, ey + ny * head * 0.6);
    ctx.lineTo(ex - nx * head * 0.6, ey - ny * head * 0.6);
    ctx.closePath();
    ctx.fill();
  }
}
