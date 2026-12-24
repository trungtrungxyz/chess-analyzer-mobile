/**
 * Lưu trữ cục bộ trên điện thoại (localStorage) + Nhập ván từ Lichess / Chess.com.
 */
const KEY_GAMES = "chessvn_mobile_games_v1";
const KEY_SETTINGS = "chessvn_mobile_settings_v1";

export const DEFAULT_SETTINGS = {
  usernames: [],
  depth: 13,
  maxTimeMs: 1200,
  multipv: 2,
};

export function loadSettings() {
  try {
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(localStorage.getItem(KEY_SETTINGS) || "{}")) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s) {
  localStorage.setItem(KEY_SETTINGS, JSON.stringify(s));
}

export function isMe(name, settings = loadSettings()) {
  if (!name) return false;
  const n = name.trim().toLowerCase();
  return (settings.usernames || []).some((u) => u.trim().toLowerCase() === n);
}

export function loadGames() {
  try {
    return JSON.parse(localStorage.getItem(KEY_GAMES) || "[]");
  } catch {
    return [];
  }
}

function saveGames(list) {
  localStorage.setItem(KEY_GAMES, JSON.stringify(list));
}

function hashKey(headers, movesStr) {
  const s = `${headers.White || ""}|${headers.Black || ""}|${headers.Date || ""}|${movesStr}`;
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

export function addGame({ pgn, headers, nMoves, source = "pgn", myColor = null }) {
  const list = loadGames();
  const key = hashKey(headers, pgn.slice(-80));
  const exists = list.find((g) => g.key === key);
  if (exists) return exists.id;
  const st = loadSettings();
  const mc = myColor || (isMe(headers.White, st) ? "w" : isMe(headers.Black, st) ? "b" : null);
  const id = Date.now() + Math.floor(Math.random() * 1000);
  list.unshift({
    id,
    key,
    source,
    white: headers.White || "?",
    black: headers.Black || "?",
    white_elo: headers.WhiteElo || "",
    black_elo: headers.BlackElo || "",
    result: headers.Result || "*",
    date: headers.Date || headers.UTCDate || new Date().toISOString().slice(0, 10).replace(/-/g, "."),
    time_control: headers.TimeControl || "",
    opening: headers.Opening || "",
    eco: headers.ECO || "",
    my_color: mc,
    n_moves: nMoves,
    pgn,
    analysis: null,
    acc_w: null,
    acc_b: null,
  });
  saveGames(list);
  return id;
}

export function getGame(id) {
  return loadGames().find((g) => g.id === id) || null;
}

export function updateGame(id, patch) {
  const list = loadGames();
  const idx = list.findIndex((g) => g.id === id);
  if (idx < 0) return;
  list[idx] = { ...list[idx], ...patch };
  saveGames(list);
}

export function deleteGame(id) {
  saveGames(loadGames().filter((g) => g.id !== id));
}

export function refreshMyColors() {
  const st = loadSettings();
  const list = loadGames().map((g) => {
    const mc = isMe(g.white, st) ? "w" : isMe(g.black, st) ? "b" : g.my_color;
    return { ...g, my_color: mc };
  });
  saveGames(list);
}

// ------------------------------------------------------------------ Nhập từ Lichess & Chess.com
export async function fetchLichess(username, max = 15) {
  const url = `https://lichess.org/api/games/user/${encodeURIComponent(username.trim())}?max=${max}&moves=true&tags=true&clocks=false&evals=false&opening=true`;
  const r = await fetch(url, { headers: { Accept: "application/x-chess-pgn" } });
  if (r.status === 404) throw new Error(`Không tìm thấy tài khoản Lichess "${username}".`);
  if (!r.ok) throw new Error(`Lỗi Lichess (${r.status})`);
  return await r.text();
}

export async function fetchChessCom(username, max = 15) {
  const u = username.trim().toLowerCase();
  const r = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(u)}/games/archives`);
  if (r.status === 404) throw new Error(`Không tìm thấy tài khoản Chess.com "${username}".`);
  if (!r.ok) throw new Error(`Lỗi Chess.com (${r.status})`);
  const data = await r.json();
  const archives = (data.archives || []).slice().reverse();
  const pgns = [];
  for (const aurl of archives) {
    const rr = await fetch(aurl);
    if (!rr.ok) continue;
    const j = await rr.json();
    for (const g of (j.games || []).slice().reverse()) {
      if ((g.rules || "chess") !== "chess" || !g.pgn) continue;
      pgns.push(g.pgn);
      if (pgns.length >= max) return pgns.join("\n\n");
    }
  }
  return pgns.join("\n\n");
}
