package vn.chessanalyzer.mobile;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.Image;
import android.media.ImageReader;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.util.Base64;
import android.util.DisplayMetrics;
import android.view.WindowManager;
import androidx.core.app.NotificationCompat;
import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Foreground Service chụp màn hình nền trên Android (MediaProjection),
 * tự nhận diện bàn cờ 8x8 và lưu các khung hình ổn định khi nước đi thay đổi.
 */
public class ScreenCaptureService extends Service {
    public static final String ACTION_START = "vn.chessanalyzer.START";
    public static final String ACTION_STOP = "vn.chessanalyzer.STOP";
    public static final String EXTRA_RESULT_CODE = "resultCode";
    public static final String EXTRA_DATA = "data";

    private static final String CHANNEL_ID = "chessvn_recorder";
    private static final int NOTIF_ID = 1042;
    private static final int MAX_FRAMES = 260;

    public static volatile boolean isRunning = false;
    public static volatile String statusText = "Chưa bật ghi màn hình.";
    private static final List<String> capturedFrames = Collections.synchronizedList(new ArrayList<>());

    private MediaProjection mediaProjection;
    private VirtualDisplay virtualDisplay;
    private ImageReader imageReader;
    private HandlerThread workerThread;
    private Handler workerHandler;

    private Rect boardRect = null;
    private int[] lastSavedSig = null;
    private int[] pendingSig = null;
    private int pendingStreak = 0;
    private int lostCount = 0;
    private int capW = 540, capH = 960;

    public static List<String> takeFrames() {
        synchronized (capturedFrames) {
            List<String> copy = new ArrayList<>(capturedFrames);
            capturedFrames.clear();
            return copy;
        }
    }

    public static int getFrameCount() {
        return capturedFrames.size();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || ACTION_STOP.equals(intent.getAction())) {
            stopCapture();
            stopSelf();
            return START_NOT_STICKY;
        }
        if (ACTION_START.equals(intent.getAction())) {
            int resultCode = intent.getIntExtra(EXTRA_RESULT_CODE, Activity.RESULT_CANCELED);
            Intent data = intent.getParcelableExtra(EXTRA_DATA);
            if (data == null) {
                stopSelf();
                return START_NOT_STICKY;
            }
            startForegroundNotif("Đang chờ bạn mở app cờ vua...");
            startCapture(resultCode, data);
        }
        return START_NOT_STICKY;
    }

    private void createChannel() {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(
                CHANNEL_ID, "Ghi ván cờ màn hình", NotificationManager.IMPORTANCE_LOW
            );
            nm.createNotificationChannel(ch);
        }
    }

    private Notification buildNotif(String text) {
        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(
            this, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("Chess Analyzer VN – Đang ghi ván")
            .setContentText(text)
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setOngoing(true)
            .setContentIntent(pi)
            .build();
    }

    private void startForegroundNotif(String text) {
        createChannel();
        Notification n = buildNotif(text);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
        } else {
            startForeground(NOTIF_ID, n);
        }
    }

    private void updateNotif(String text) {
        statusText = text;
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.notify(NOTIF_ID, buildNotif(text));
    }

    private void startCapture(int resultCode, Intent data) {
        capturedFrames.clear();
        boardRect = null;
        lastSavedSig = null;
        pendingSig = null;
        pendingStreak = 0;
        lostCount = 0;

        DisplayMetrics dm = new DisplayMetrics();
        WindowManager wm = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
        if (wm != null) wm.getDefaultDisplay().getRealMetrics(dm);
        int sw = Math.max(360, dm.widthPixels);
        int sh = Math.max(640, dm.heightPixels);
        float scale = 540f / Math.min(sw, sh);
        if (scale > 1f) scale = 1f;
        capW = Math.round(sw * scale);
        capH = Math.round(sh * scale);

        MediaProjectionManager mpm = (MediaProjectionManager) getSystemService(Context.MEDIA_PROJECTION_SERVICE);
        mediaProjection = mpm.getMediaProjection(resultCode, data);
        if (mediaProjection == null) {
            stopSelf();
            return;
        }

        workerThread = new HandlerThread("ChessCapWorker");
        workerThread.start();
        workerHandler = new Handler(workerThread.getLooper());

        mediaProjection.registerCallback(new MediaProjection.Callback() {
            @Override
            public void onStop() {
                stopCapture();
                stopSelf();
            }
        }, workerHandler);

        imageReader = ImageReader.newInstance(capW, capH, PixelFormat.RGBA_8888, 2);
        virtualDisplay = mediaProjection.createVirtualDisplay(
            "ChessVN", capW, capH, dm.densityDpi,
            DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
            imageReader.getSurface(), null, workerHandler
        );

        isRunning = true;
        updateNotif("Đang theo dõi màn hình – hãy mở app cờ vua!");
        workerHandler.postDelayed(tickRunnable, 600);
    }

    private final Runnable tickRunnable = new Runnable() {
        @Override
        public void run() {
            if (!isRunning) return;
            try {
                processLatestFrame();
            } catch (Throwable ignored) {
            }
            if (isRunning && workerHandler != null) {
                workerHandler.postDelayed(this, 420);
            }
        }
    };

    private void processLatestFrame() {
        if (imageReader == null) return;
        Image img = imageReader.acquireLatestImage();
        if (img == null) return;
        Bitmap full = null;
        Bitmap crop = null;
        Bitmap scaled = null;
        try {
            // Bỏ qua khi chính Chess Analyzer VN đang hiện trên màn hình
            if (MainActivity.isInForeground) return;

            Image.Plane plane = img.getPlanes()[0];
            ByteBuffer buf = plane.getBuffer();
            int pixelStride = plane.getPixelStride();
            int rowStride = plane.getRowStride();
            int rowPadding = rowStride - pixelStride * capW;
            full = Bitmap.createBitmap(capW + rowPadding / pixelStride, capH, Bitmap.Config.ARGB_8888);
            full.copyPixelsFromBuffer(buf);

            if (boardRect == null) {
                boardRect = BoardDetector.findBoard(full);
                if (boardRect != null) {
                    lostCount = 0;
                    updateNotif("Đã nhận diện bàn cờ! Đang ghi nước đi...");
                }
                return;
            }

            if (boardRect.right > full.getWidth() || boardRect.bottom > full.getHeight()) {
                boardRect = null;
                return;
            }
            crop = Bitmap.createBitmap(full, boardRect.left, boardRect.top, boardRect.width(), boardRect.height());
            scaled = Bitmap.createScaledBitmap(crop, 192, 192, true);

            // Kiểm tra bàn cờ có còn trên màn hình không
            int[] px = new int[192 * 192];
            scaled.getPixels(px, 0, 192, 0, 0, 192, 192);
            if (BoardDetector.checkerScore(px, 192, 192, 0, 0, 24f) < 34) {
                lostCount++;
                if (lostCount > 10) {
                    boardRect = null;
                    lostCount = 0;
                }
                return;
            }
            lostCount = 0;

            int[] sig = BoardDetector.boardSignature(scaled);
            int diffLast = BoardDetector.signatureDiffCells(sig, lastSavedSig);
            if (lastSavedSig == null || (diffLast >= 2 && diffLast <= 14) || diffLast >= 28) {
                if (pendingSig != null && BoardDetector.signatureDiffCells(sig, pendingSig) <= 1) {
                    pendingStreak++;
                } else {
                    pendingSig = sig;
                    pendingStreak = 1;
                }
                if (pendingStreak >= 2) {
                    if (capturedFrames.size() < MAX_FRAMES) {
                        ByteArrayOutputStream baos = new ByteArrayOutputStream();
                        scaled.compress(Bitmap.CompressFormat.JPEG, 82, baos);
                        capturedFrames.add(Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP));
                        lastSavedSig = sig;
                        pendingSig = null;
                        pendingStreak = 0;
                        updateNotif("Đang ghi ván: đã lưu " + capturedFrames.size() + " trạng thái bàn cờ");
                    }
                }
            } else {
                pendingSig = null;
                pendingStreak = 0;
            }
        } finally {
            img.close();
            if (scaled != null && scaled != crop) scaled.recycle();
            if (crop != null) crop.recycle();
            if (full != null) full.recycle();
        }
    }

    private void stopCapture() {
        isRunning = false;
        statusText = "Đã dừng ghi màn hình.";
        if (workerHandler != null) workerHandler.removeCallbacksAndMessages(null);
        if (virtualDisplay != null) { virtualDisplay.release(); virtualDisplay = null; }
        if (imageReader != null) { imageReader.close(); imageReader = null; }
        if (mediaProjection != null) { mediaProjection.stop(); mediaProjection = null; }
        if (workerThread != null) { workerThread.quitSafely(); workerThread = null; }
        workerHandler = null;
        stopForeground(STOP_FOREGROUND_REMOVE);
    }

    @Override
    public void onDestroy() {
        stopCapture();
        super.onDestroy();
    }
}
