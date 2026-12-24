/**
 * Nhận diện khai cuộc (ECO) & số nước sách tiếng Việt.
 */
import { Chess } from "chess.js";

const RAW = [
  ["C20", "Khai cuộc Tốt Vua", "e4 e5"],
  ["B00", "Khai cuộc Tốt Vua (phòng thủ lạ)", "e4"],
  ["D00", "Khai cuộc Tốt Hậu", "d4"],
  ["A04", "Khai cuộc Réti / Zukertort", "Nf3"],
  ["A09", "Khai cuộc Réti", "Nf3 d5 c4"],
  ["A10", "Khai cuộc Anh (English)", "c4"],
  ["A20", "Khai cuộc Anh: Sicilian đảo ngược", "c4 e5"],
  ["A30", "Khai cuộc Anh: Đối xứng", "c4 c5"],
  ["A02", "Khai cuộc Bird", "f4"],
  ["D02", "Hệ thống London", "d4 d5 Bf4"],
  ["D02", "Hệ thống London", "d4 d5 Nf3 Nf6 Bf4"],
  ["A46", "Hệ thống London", "d4 Nf6 Bf4"],
  ["D06", "Gambit Hậu", "d4 d5 c4"],
  ["D20", "Gambit Hậu chấp nhận", "d4 d5 c4 dxc4"],
  ["D30", "Gambit Hậu từ chối", "d4 d5 c4 e6"],
  ["D10", "Phòng thủ Slav", "d4 d5 c4 c6"],
  ["A80", "Phòng thủ Hà Lan (Dutch)", "d4 f5"],
  ["E00", "Khai cuộc Catalan", "d4 Nf6 c4 e6 g3"],
  ["E20", "Phòng thủ Nimzo-Ấn", "d4 Nf6 c4 e6 Nc3 Bb4"],
  ["E60", "Phòng thủ Ấn Độ Vua (King's Indian)", "d4 Nf6 c4 g6"],
  ["D80", "Phòng thủ Grünfeld", "d4 Nf6 c4 g6 Nc3 d5"],
  ["B01", "Phòng thủ Scandinavia", "e4 d5"],
  ["B02", "Phòng thủ Alekhine", "e4 Nf6"],
  ["B06", "Phòng thủ Hiện đại (Modern)", "e4 g6"],
  ["B07", "Phòng thủ Pirc", "e4 d6"],
  ["B10", "Phòng thủ Caro-Kann", "e4 c6"],
  ["B12", "Caro-Kann: Biến Advance", "e4 c6 d4 d5 e5"],
  ["B13", "Caro-Kann: Biến Exchange", "e4 c6 d4 d5 exd5"],
  ["B15", "Caro-Kann: Biến chính", "e4 c6 d4 d5 Nc3"],
  ["C00", "Phòng thủ Pháp (French)", "e4 e6"],
  ["C02", "Phòng thủ Pháp: Biến Advance", "e4 e6 d4 d5 e5"],
  ["C01", "Phòng thủ Pháp: Biến Exchange", "e4 e6 d4 d5 exd5"],
  ["C03", "Phòng thủ Pháp: Biến Tarrasch", "e4 e6 d4 d5 Nd2"],
  ["C10", "Phòng thủ Pháp: Biến Paulsen", "e4 e6 d4 d5 Nc3"],
  ["B20", "Phòng thủ Sicilian", "e4 c5"],
  ["B22", "Sicilian: Biến Alapin", "e4 c5 c3"],
  ["B23", "Sicilian: Biến Đóng", "e4 c5 Nc3"],
  ["B30", "Sicilian: Biến Rossolimo", "e4 c5 Nf3 Nc6 Bb5"],
  ["B32", "Sicilian: Biến Mở", "e4 c5 Nf3 Nc6 d4 cxd4 Nxd4"],
  ["B54", "Sicilian: Biến Mở", "e4 c5 Nf3 d6 d4 cxd4 Nxd4"],
  ["B70", "Sicilian: Biến Rồng (Dragon)", "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6"],
  ["B90", "Sicilian: Biến Najdorf", "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6"],
  ["C23", "Khai cuộc Tượng", "e4 e5 Bc4"],
  ["C25", "Khai cuộc Vienna", "e4 e5 Nc3"],
  ["C30", "Gambit Vua (King's Gambit)", "e4 e5 f4"],
  ["C40", "Khai cuộc Mã Vua", "e4 e5 Nf3"],
  ["C41", "Phòng thủ Philidor", "e4 e5 Nf3 d6"],
  ["C42", "Phòng thủ Petrov (Nga)", "e4 e5 Nf3 Nf6"],
  ["C45", "Khai cuộc Scotch", "e4 e5 Nf3 Nc6 d4"],
  ["C46", "Khai cuộc Ba Mã", "e4 e5 Nf3 Nc6 Nc3"],
  ["C47", "Khai cuộc Bốn Mã", "e4 e5 Nf3 Nc6 Nc3 Nf6"],
  ["C50", "Khai cuộc Ý (Italian)", "e4 e5 Nf3 Nc6 Bc4"],
  ["C50", "Giuoco Piano", "e4 e5 Nf3 Nc6 Bc4 Bc5"],
  ["C51", "Gambit Evans", "e4 e5 Nf3 Nc6 Bc4 Bc5 b4"],
  ["C55", "Phòng thủ Hai Mã", "e4 e5 Nf3 Nc6 Bc4 Nf6"],
  ["C57", "Hai Mã: Tấn công Fried Liver", "e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7"],
  ["C60", "Khai cuộc Tây Ban Nha (Ruy López)", "e4 e5 Nf3 Nc6 Bb5"],
  ["C65", "Ruy López: Phòng thủ Berlin", "e4 e5 Nf3 Nc6 Bb5 Nf6"],
  ["C70", "Ruy López: Phòng thủ Morphy", "e4 e5 Nf3 Nc6 Bb5 a6 Ba4"],
  ["C78", "Ruy López: Biến chính", "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O"],
];

const TABLE = [];
const PREFIXES = new Set();

for (const [eco, name, line] of RAW) {
  const b = new Chess();
  const ucis = [];
  let ok = true;
  for (const san of line.split(" ")) {
    try {
      const m = b.move(san);
      ucis.push(m.from + m.to + (m.promotion || ""));
    } catch {
      ok = false;
      break;
    }
  }
  if (ok) {
    TABLE.push({ ucis, eco, name });
    for (let i = 1; i <= ucis.length; i++) {
      PREFIXES.add(ucis.slice(0, i).join(" "));
    }
  }
}
TABLE.sort((a, b) => b.ucis.length - a.ucis.length);

export function identifyOpening(ucis) {
  let best = { eco: "", name: "Khai cuộc chưa xác định", n: 0 };
  for (const row of TABLE) {
    const n = row.ucis.length;
    if (n <= ucis.length && row.ucis.every((u, i) => u === ucis[i])) {
      if (n > best.n) best = { eco: row.eco, name: row.name, n };
    }
  }
  let book = 0;
  for (let i = 1; i <= Math.min(ucis.length, 30); i++) {
    if (PREFIXES.has(ucis.slice(0, i).join(" "))) book = i;
    else break;
  }
  return { eco: best.eco, name: best.name, book };
}
