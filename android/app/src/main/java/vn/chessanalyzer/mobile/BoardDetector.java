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
 * Nhận diện nhanh bàn cờ 8x8 trên ảnh chụp màn hình Android (mọi app cờ vua).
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

    private static List<List<Run>> findChains(int[] pixels, int w, int h, boolean horizontal, int step, int minLen) {
        List<List<Run>> found = new ArrayList<>();
        int outer = horizontal ? h : w;
        int inner = horizontal ? w : h;

        for (int idx = 0; idx < outer; idx += step) {
            List<Run> runs = new ArrayList<>();
            int segStart = 0;
            int prevP = horizontal ? pixels[idx * w] : pixels[idx];
            int pr = Color.red(prevP), pg = Color.green(prevP), pb = Color.blue(prevP);

            for (int k = 1; k <= inner; k++) {
                boolean endOfLine = (k == inner);
                int r = pr, g = pg, b = pb;
                boolean edge = endOfLine;
                if (!endOfLine) {
                    int p = horizontal ? pixels[idx * w + k] : pixels[k * w + idx];
                    r = Color.red(p); g = Color.green(p); b = Color.blue(p);
                    if (colorDiff(r, g, b, pr, pg, pb) > 26) edge = true;
                }
                if (edge) {
                    int len = k - segStart;
                    if (len >= minLen) {
                        int mid = (segStart + k) / 2;
                        int mp = horizontal ? pixels[idx * w + mid] : pixels[mid * w + idx];
                        runs.add(new Run(segStart, k, Color.red(mp), Color.green(mp), Color.blue(mp)));
                    }
                    segStart = k;
                }
                pr = r; pg = g; pb = b;
            }

            if (runs.size() < 4) continue;
            List<Run> chain = new ArrayList<>();
            for (Run run : runs) {
                if (!chain.isEmpty()) {
                    Run prev = chain.get(chain.size() - 1);
                    int l0 = chain.get(0).len();
                    boolean okAdj = (run.start - prev.end) <= 3;
                    boolean okLen = Math.abs(run.len() - l0) <= 3;
                    boolean okAlt = false;
                    if (okAdj && okLen) {
                        okAlt = colorDiff(run.r, run.g, run.b, prev.r, prev.g, prev.b) > 30;
                        if (okAlt && chain.size() >= 2) {
                            Run pp = chain.get(chain.size() - 2);
                            okAlt = colorDiff(run.r, run.g, run.b, pp.r, pp.g, pp.b) < 35;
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
        int k = Math.max(1, (int) (L * 0.06f));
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
        if (x0 < 0 || y0 < 0 || x0 + (int) (8 * L) > w || y0 + (int) (8 * L) > h) return 0;
        int[][] cr = new int[2][32], cg = new int[2][32], cb = new int[2][32];
        int[] cnt = new int[2];
        int[][][] cols = new int[8][8][];
        int Li = Math.max(4, (int) L);
        for (int j = 0; j < 8; j++) {
            for (int i = 0; i < 8; i++) {
                int[] c = cellBgColor(pixels, w, h, (int) (x0 + i * L), (int) (y0 + j * L), Li);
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
        if (colorDiff(a[0], a[1], a[2], b[0], b[1], b[2]) < 30) return 0;

        int score = 0;
        for (int j = 0; j < 8; j++) {
            for (int i = 0; i < 8; i++) {
                int[] c = cols[j][i];
                int da = colorDiff(c[0], c[1], c[2], a[0], a[1], a[2]);
                int db = colorDiff(c[0], c[1], c[2], b[0], b[1], b[2]);
                boolean par0 = ((i + j) & 1) == 0;
                if (par0 ? (da < db && da < 75) : (db < da && db < 75)) score++;
            }
        }
        return score;
    }

    /**
     * Tìm bàn cờ 8x8 trên Bitmap, trả về Rect hoặc null.
     */
    public static Rect findBoard(Bitmap bmp) {
        int w = bmp.getWidth(), h = bmp.getHeight();
        int[] pixels = new int[w * h];
        bmp.getPixels(pixels, 0, w, 0, 0, w, h);

        int minLen = Math.max(16, Math.min(w, h) / 14);
        List<List<Run>> hc = findChains(pixels, w, h, true, 3, minLen);
        if (hc.isEmpty()) return null;

        Map<Integer, Integer> votes = new HashMap<>();
        for (List<Run> ch : hc) {
            for (Run r : ch) {
                int len = r.len();
                votes.put(len, votes.getOrDefault(len, 0) + 1);
            }
        }
        int lBest = -1;
        float bestVote = -1;
        for (Map.Entry<Integer, Integer> e : votes.entrySet()) {
            int l = e.getKey();
            float v = e.getValue() + 0.5f * votes.getOrDefault(l - 1, 0) + 0.5f * votes.getOrDefault(l + 1, 0);
            if (v > bestVote) { bestVote = v; lBest = l; }
        }
        if (lBest < minLen) return null;

        List<Float> spans = new ArrayList<>();
        List<Integer> xs = new ArrayList<>();
        for (List<Run> ch : hc) {
            boolean ok = true;
            for (Run r : ch) if (Math.abs(r.len() - lBest) > 3) { ok = false; break; }
            if (!ok) continue;
            spans.add((float) (ch.get(ch.size() - 1).start - ch.get(0).start) / (ch.size() - 1));
            xs.add(ch.get(0).start);
        }
        if (spans.isEmpty()) return null;
        spans.sort(Float::compareTo);
        xs.sort(Integer::compareTo);
        float L = spans.get(spans.size() / 2);
        int xRef = xs.get(xs.size() / 2);

        List<List<Run>> vc = findChains(pixels, w, h, false, 3, minLen);
        List<Integer> ys = new ArrayList<>();
        for (List<Run> ch : vc) {
            boolean ok = true;
            for (Run r : ch) if (Math.abs(r.len() - L) > 3.5f) { ok = false; break; }
            if (ok) ys.add(ch.get(0).start);
        }
        int yRef = ys.isEmpty() ? h / 4 : ys.get(ys.size() / 2);

        int bestScore = 0, bestX = 0, bestY = 0;
        for (int kx = -8; kx <= 8; kx++) {
            int x0 = Math.round(xRef + kx * L);
            if (x0 < 0 || x0 + 8 * L > w) continue;
            for (int ky = -8; ky <= 8; ky++) {
                int y0 = Math.round(yRef + ky * L);
                if (y0 < 0 || y0 + 8 * L > h) continue;
                int sc = checkerScore(pixels, w, h, x0, y0, L);
                if (sc > bestScore) { bestScore = sc; bestX = x0; bestY = y0; }
            }
        }
        if (bestScore < 48) return null;
        int side = Math.round(8 * L);
        return new Rect(bestX, bestY, Math.min(w, bestX + side), Math.min(h, bestY + side));
    }

    /**
     * Tính chữ ký nhanh 64 ô (0..255 độ sáng trung bình tâm mỗi ô) để phát hiện bàn cờ thay đổi.
     */
    public static int[] boardSignature(Bitmap crop192) {
        int[] sig = new int[64];
        int w = crop192.getWidth(), h = crop192.getHeight();
        int[] px = new int[w * h];
        crop192.getPixels(px, 0, w, 0, 0, w, h);
        int cw = w / 8, ch = h / 8;
        for (int j = 0; j < 8; j++) {
            for (int i = 0; i < 8; i++) {
                long sum = 0;
                int n = 0;
                int x0 = i * cw + cw / 4, x1 = i * cw + (3 * cw) / 4;
                int y0 = j * ch + ch / 4, y1 = j * ch + (3 * ch) / 4;
                for (int y = y0; y < y1; y += 2) {
                    for (int x = x0; x < x1; x += 2) {
                        int p = px[y * w + x];
                        sum += (Color.red(p) + Color.green(p) + Color.blue(p)) / 3;
                        n++;
                    }
                }
                sig[j * 8 + i] = n > 0 ? (int) (sum / n) : 0;
            }
        }
        return sig;
    }

    public static int signatureDiffCells(int[] a, int[] b) {
        if (a == null || b == null) return 64;
        int diff = 0;
        for (int i = 0; i < 64; i++) {
            if (Math.abs(a[i] - b[i]) > 12) diff++;
        }
        return diff;
    }
}
