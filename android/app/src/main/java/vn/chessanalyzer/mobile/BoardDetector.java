package vn.chessanalyzer.mobile;

import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Rect;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Nhận diện nhanh bàn cờ 8x8 trên màn hình Android (hỗ trợ cả bàn cờ tràn viền điện thoại).
 */
public class BoardDetector {

    private static class Run {
        final int start, end;
        final int r, g, b;
        Run(int s, int e, int r, int g, int b) {
            this.start = s; this.end = e; this.r = r; this.g = g; this.b = b;
        }
        int len() { return end - start; }
    }

    private static int colorDiff(int r1, int g1, int b1, int r2, int g2, int b2) {
        return Math.abs(r1 - r2) + Math.abs(g1 - g2) + Math.abs(b1 - b2);
    }

    private static List<List<Run>> findHorizontalChains(int[] pixels, int w, int h, int step, int minLen) {
        List<List<Run>> found = new ArrayList<>();
        for (int y = 0; y < h; y += step) {
            List<Run> runs = new ArrayList<>();
            int segStart = 0;
            int rowOff = y * w;
            int prevP = pixels[rowOff];
            int pr = Color.red(prevP), pg = Color.green(prevP), pb = Color.blue(prevP);

            for (int x = 1; x <= w; x++) {
                boolean endOfLine = (x == w);
                int r = pr, g = pg, b = pb;
                boolean edge = endOfLine;
                if (!endOfLine) {
                    int p = pixels[rowOff + x];
                    r = Color.red(p); g = Color.green(p); b = Color.blue(p);
                    if (colorDiff(r, g, b, pr, pg, pb) > 22) edge = true;
                }
                if (edge) {
                    int len = x - segStart;
                    if (len >= minLen) {
                        int mid = (segStart + x) / 2;
                        int mp = pixels[rowOff + mid];
                        runs.add(new Run(segStart, x, Color.red(mp), Color.green(mp), Color.blue(mp)));
                    }
                    segStart = x;
                }
                pr = r; pg = g; pb = b;
            }
            if (runs.size() < 4) continue;
            List<Run> chain = new ArrayList<>();
            for (Run run : runs) {
                if (!chain.isEmpty()) {
                    Run prev = chain.get(chain.size() - 1);
                    int l0 = chain.get(0).len();
                    boolean okAdj = (run.start - prev.end) <= 4;
                    boolean okLen = Math.abs(run.len() - l0) <= 4;
                    boolean okAlt = false;
                    if (okAdj && okLen) {
                        okAlt = colorDiff(run.r, run.g, run.b, prev.r, prev.g, prev.b) > 25;
                        if (okAlt && chain.size() >= 2) {
                            Run pp = chain.get(chain.size() - 2);
                            okAlt = colorDiff(run.r, run.g, run.b, pp.r, pp.g, pp.b) < 40;
                        }
                    }
                    if (okAlt) {
                        chain.add(run);
                        continue;
                    }
                    if (chain.size() >= 4) found.add(new ArrayList<>(chain));
                    chain.clear();
                }
                chain.add(run);
            }
            if (chain.size() >= 4) found.add(chain);
        }
        return found;
    }

    private static int[] cellBgColor(int[] pixels, int w, int h, int x, int y, int L) {
        int k = Math.max(2, (int) (L * 0.08f));
        int[][] pts = {
            {x + k, y + k},
            {x + L - k - 1, y + k},
            {x + k, y + L - k - 1},
            {x + L - k - 1, y + L - k - 1}
        };
        int[] rs = new int[4], gs = new int[4], bs = new int[4];
        for (int i = 0; i < 4; i++) {
            int px = Math.max(0, Math.min(w - 1, pts[i][0]));
            int py = Math.max(0, Math.min(h - 1, pts[i][1]));
            int p = pixels[py * w + px];
            rs[i] = Color.red(p);
            gs[i] = Color.green(p);
            bs[i] = Color.blue(p);
        }
        Arrays.sort(rs); Arrays.sort(gs); Arrays.sort(bs);
        return new int[]{(rs[1] + rs[2]) / 2, (gs[1] + gs[2]) / 2, (bs[1] + bs[2]) / 2};
    }

    public static int checkerScore(int[] pixels, int w, int h, int x0, int y0, float L) {
        int side = Math.round(8 * L);
        if (x0 < 0 || y0 < 0 || x0 + side > w || y0 + side > h) return 0;
        int[][] cr = new int[2][32], cg = new int[2][32], cb = new int[2][32];
        int[] cnt = new int[2];
        int[][][] cols = new int[8][8][];
        int Li = Math.max(4, (int) L);
        for (int j = 0; j < 8; j++) {
            for (int i = 0; i < 8; i++) {
                int[] c = cellBgColor(pixels, w, h, Math.round(x0 + i * L), Math.round(y0 + j * L), Li);
                cols[j][i] = c;
                int par = (i + j) & 1;
                int idx = cnt[par]++;
                cr[par][idx] = c[0]; cg[par][idx] = c[1]; cb[par][idx] = c[2];
            }
        }
        int[] a = new int[3], b = new int[3];
        for (int p = 0; p < 2; p++) {
            Arrays.sort(cr[p]); Arrays.sort(cg[p]); Arrays.sort(cb[p]);
            int[] dst = (p == 0) ? a : b;
            dst[0] = cr[p][16]; dst[1] = cg[p][16]; dst[2] = cb[p][16];
        }
        if (colorDiff(a[0], a[1], a[2], b[0], b[1], b[2]) < 26) return 0;

        int score = 0;
        for (int j = 0; j < 8; j++) {
            for (int i = 0; i < 8; i++) {
                int[] c = cols[j][i];
                int da = colorDiff(c[0], c[1], c[2], a[0], a[1], a[2]);
                int db = colorDiff(c[0], c[1], c[2], b[0], b[1], b[2]);
                boolean par0 = ((i + j) & 1) == 0;
                if (par0 ? (da < db && da < 85) : (db < da && db < 85)) score++;
            }
        }
        return score;
    }

    /**
     * Quét dọc tìm tọa độ y0 chính xác nhất cho một ứng viên (x0, L).
     */
    private static int[] scanBestY(int[] pixels, int w, int h, int x0, float L) {
        int side = Math.round(8 * L);
        int maxY = h - side;
        if (maxY < 0) return new int[]{0, 0};
        int bestSc = 0, bestY = 0;
        for (int y = 0; y <= maxY; y += 6) {
            int sc = checkerScore(pixels, w, h, x0, y, L);
            if (sc > bestSc) { bestSc = sc; bestY = y; }
        }
        // Tinh chỉnh ±5px theo từng pixel
        int lo = Math.max(0, bestY - 5), hi = Math.min(maxY, bestY + 5);
        for (int y = lo; y <= hi; y++) {
            int sc = checkerScore(pixels, w, h, x0, y, L);
            if (sc > bestSc) { bestSc = sc; bestY = y; }
        }
        return new int[]{bestSc, bestY};
    }

    /**
     * Tìm bàn cờ 8x8 trên Bitmap, trả về Rect hoặc null.
     */
    public static Rect findBoard(Bitmap bmp) {
        int w = bmp.getWidth(), h = bmp.getHeight();
        int[] pixels = new int[w * h];
        bmp.getPixels(pixels, 0, w, 0, 0, w, h);

        int bestScore = 0, bestX = 0, bestY = 0;
        float bestL = 0;

        // 1) Ứng viên nhanh cho bàn cờ điện thoại tràn chiều ngang (90%-100% chiều rộng màn hình)
        int minDim = Math.min(w, h);
        for (float frac : new float[]{1.0f, 0.96f, 0.92f, 0.88f}) {
            float L = (minDim * frac) / 8f;
            int x0 = Math.round((w - 8 * L) / 2f);
            int[] res = scanBestY(pixels, w, h, x0, L);
            if (res[0] > bestScore) {
                bestScore = res[0]; bestX = x0; bestY = res[1]; bestL = L;
            }
            if (bestScore >= 58) break;
        }

        // 2) Nếu chưa đạt điểm cao, quét dải ngang để tìm bàn cờ kích thước/vị trí bất kỳ
        if (bestScore < 56) {
            int minLen = Math.max(16, minDim / 14);
            List<List<Run>> hc = findHorizontalChains(pixels, w, h, 3, minLen);
            if (!hc.isEmpty()) {
                Map<Integer, Integer> votes = new HashMap<>();
                for (List<Run> ch : hc) {
                    for (Run r : ch) votes.put(r.len(), votes.getOrDefault(r.len(), 0) + 1);
                }
                int lBest = -1;
                float bv = -1;
                for (Map.Entry<Integer, Integer> e : votes.entrySet()) {
                    int l = e.getKey();
                    float v = e.getValue() + 0.5f * votes.getOrDefault(l - 1, 0) + 0.5f * votes.getOrDefault(l + 1, 0);
                    if (v > bv) { bv = v; lBest = l; }
                }
                if (lBest >= minLen) {
                    List<Float> spans = new ArrayList<>();
                    List<Integer> xs = new ArrayList<>();
                    for (List<Run> ch : hc) {
                        boolean ok = true;
                        for (Run r : ch) if (Math.abs(r.len() - lBest) > 4) { ok = false; break; }
                        if (!ok) continue;
                        spans.add((float) (ch.get(ch.size() - 1).start - ch.get(0).start) / (ch.size() - 1));
                        xs.add(ch.get(0).start);
                    }
                    if (!spans.isEmpty()) {
                        spans.sort(Float::compareTo);
                        xs.sort(Integer::compareTo);
                        float L = spans.get(spans.size() / 2);
                        int xRef = xs.get(xs.size() / 2);
                        for (int kx = -4; kx <= 4; kx++) {
                            int x0 = Math.round(xRef + kx * L);
                            if (x0 < 0 || x0 + Math.round(8 * L) > w) continue;
                            int[] res = scanBestY(pixels, w, h, x0, L);
                            if (res[0] > bestScore) {
                                bestScore = res[0]; bestX = x0; bestY = res[1]; bestL = L;
                            }
                        }
                    }
                }
            }
        }

        if (bestScore < 46) return null;
        int side = Math.round(8 * bestL);
        return new Rect(bestX, bestY, Math.min(w, bestX + side), Math.min(h, bestY + side));
    }

    /**
     * Chữ ký RGB 64 ô (192 giá trị) của ảnh 192x192 để phát hiện chính xác cả nước đi quân sáng/tối.
     */
    public static int[] boardSignature(Bitmap crop192) {
        int[] sig = new int[64 * 3];
        int w = crop192.getWidth(), h = crop192.getHeight();
        int[] px = new int[w * h];
        crop192.getPixels(px, 0, w, 0, 0, w, h);
        int cw = w / 8, ch = h / 8;
        for (int j = 0; j < 8; j++) {
            for (int i = 0; i < 8; i++) {
                long sr = 0, sg = 0, sb = 0;
                int n = 0;
                int x0 = i * cw + 4, x1 = (i + 1) * cw - 4;
                int y0 = j * ch + 4, y1 = (j + 1) * ch - 4;
                for (int y = y0; y < y1; y += 2) {
                    for (int x = x0; x < x1; x += 2) {
                        int p = px[y * w + x];
                        sr += Color.red(p);
                        sg += Color.green(p);
                        sb += Color.blue(p);
                        n++;
                    }
                }
                int k = (j * 8 + i) * 3;
                if (n > 0) {
                    sig[k] = (int) (sr / n);
                    sig[k + 1] = (int) (sg / n);
                    sig[k + 2] = (int) (sb / n);
                }
            }
        }
        return sig;
    }

    public static int signatureDiffCells(int[] a, int[] b) {
        if (a == null || b == null) return 64;
        int diff = 0;
        for (int i = 0; i < 64; i++) {
            int k = i * 3;
            int d = colorDiff(a[k], a[k + 1], a[k + 2], b[k], b[k + 1], b[k + 2]);
            if (d > 16) diff++;
        }
        return diff;
    }
}
