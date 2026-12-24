/**
 * Bọc Stockfish WASM/JS chạy trực tiếp trên smartphone qua Web Worker (hoạt động offline).
 */
export const MATE_CP = 10000;

export function winPct(cp) {
  const c = Math.max(-1500, Math.min(1500, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1);
}

export function fmtScore(cp, mate = null) {
  if (mate !== null && mate !== undefined) {
    return mate > 0 ? `M${mate}` : `-M${Math.abs(mate)}`;
  }
  if (Math.abs(cp) >= MATE_CP - 1000) {
    const n = Math.max(1, Math.round((MATE_CP - Math.abs(cp)) / 10));
    return cp > 0 ? `M${n}` : `-M${n}`;
  }
  const v = cp / 100;
  return (v >= 0 ? "+" : "") + v.toFixed(2);
}

function parseInfoLine(line) {
  if (!line.startsWith("info ") || !line.includes(" pv ")) return null;
  const depthM = line.match(/\bdepth (\d+)/);
  const mpvM = line.match(/\bmultipv (\d+)/);
  const scoreM = line.match(/\bscore (cp|mate) (-?\d+)/);
  const npsM = line.match(/\bnps (\d+)/);
  const pvIdx = line.indexOf(" pv ");
  if (!scoreM || pvIdx < 0) return null;
  const pv = line.slice(pvIdx + 4).trim().split(/\s+/);
  const isMate = scoreM[1] === "mate";
  const val = parseInt(scoreM[2], 10);
  const cp = isMate
    ? (val === 0 ? -MATE_CP : (MATE_CP - Math.abs(val) * 10) * (val > 0 ? 1 : -1))
    : val;
  return {
    depth: depthM ? parseInt(depthM[1], 10) : 0,
    multipv: mpvM ? parseInt(mpvM[1], 10) : 1,
    cp,
    mate: isMate ? val : null,
    pv,
    nps: npsM ? parseInt(npsM[1], 10) : 0,
  };
}

export class StockfishWorker {
  constructor() {
    this.worker = null;
    this.ready = false;
    this.name = "Stockfish WASM";
    this._listeners = new Set();
    this._busy = false;
  }

  async init() {
    if (this.ready && this.worker) return;
    const useWasm = typeof WebAssembly === "object";
    const base = import.meta.env.BASE_URL || "./";
    const url = base + (useWasm ? "stockfish/stockfish.wasm.js" : "stockfish/stockfish.js");
    this.worker = new Worker(url);
    this.worker.onmessage = (e) => {
      const msg = typeof e.data === "string" ? e.data : String(e.data || "");
      if (msg.startsWith("id name ")) this.name = msg.slice(8).trim();
      for (const fn of Array.from(this._listeners)) fn(msg);
    };
    await this._waitFor("uciok", () => this.send("uci"));
    this.send("setoption name Hash value 32");
    await this._waitFor("readyok", () => this.send("isready"));
    this.ready = true;
  }

  send(cmd) {
    if (this.worker) this.worker.postMessage(cmd);
  }

  _waitFor(prefix, trigger) {
    return new Promise((resolve) => {
      const fn = (msg) => {
        if (msg.startsWith(prefix)) {
          this._listeners.delete(fn);
          resolve(msg);
        }
      };
      this._listeners.add(fn);
      if (trigger) trigger();
    });
  }

  /**
   * Phân tích một vị trí FEN, trả về mảng lines [{ move, cp, mate, pv, depth }] (góc nhìn bên đến lượt).
   */
  async analyse(fen, { depth = 13, maxTimeMs = 1500, multipv = 2 } = {}) {
    await this.init();
    this.send("stop");
    this.send(`setoption name MultiPV value ${multipv}`);
    await this._waitFor("readyok", () => this.send("isready"));

    return new Promise((resolve) => {
      const lines = new Map();
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        this._listeners.delete(onMsg);
        clearTimeout(timer);
        const sorted = Array.from(lines.entries())
          .sort((a, b) => a[0] - b[0])
          .map(([, v]) => v);
        resolve(sorted);
      };
      const onMsg = (msg) => {
        const info = parseInfoLine(msg);
        if (info) lines.set(info.multipv, info);
        if (msg.startsWith("bestmove")) finish();
      };
      this._listeners.add(onMsg);
      const timer = setTimeout(() => {
        this.send("stop");
        setTimeout(finish, 150);
      }, maxTimeMs + 300);

      this.send(`position fen ${fen}`);
      this.send(`go depth ${depth} movetime ${maxTimeMs}`);
    });
  }

  /**
   * Phân tích trực tiếp (streaming) cho bàn phân tích.
   */
  async startLive(fen, multipv, onUpdate) {
    await this.init();
    this.stopLive();
    this.send(`setoption name MultiPV value ${multipv}`);
    const lines = new Map();
    let lastEmit = 0;
    const isWhiteTurn = fen.split(" ")[1] === "w";
    this._liveHandler = (msg) => {
      const info = parseInfoLine(msg);
      if (!info) return;
      const cpWhite = isWhiteTurn ? info.cp : -info.cp;
      const mateWhite = info.mate !== null ? (isWhiteTurn ? info.mate : -info.mate) : null;
      lines.set(info.multipv, { ...info, cpWhite, mateWhite });
      const now = performance.now();
      if (now - lastEmit > 180) {
        lastEmit = now;
        const arr = Array.from(lines.entries()).sort((a, b) => a[0] - b[0]).map(([, v]) => v);
        onUpdate({ fen, lines: arr, nps: info.nps, depth: info.depth });
      }
    };
    this._listeners.add(this._liveHandler);
    this.send(`position fen ${fen}`);
    this.send("go depth 22");
  }

  stopLive() {
    if (this._liveHandler) {
      this._listeners.delete(this._liveHandler);
      this._liveHandler = null;
    }
    this.send("stop");
  }
}
