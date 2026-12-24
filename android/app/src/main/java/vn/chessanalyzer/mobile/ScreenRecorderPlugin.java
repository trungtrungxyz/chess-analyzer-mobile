package vn.chessanalyzer.mobile;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import androidx.activity.result.ActivityResult;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.List;

/**
 * Capacitor Plugin kết nối giao diện WebView với ScreenCaptureService (MediaProjection).
 */
@CapacitorPlugin(name = "ScreenRecorder")
public class ScreenRecorderPlugin extends Plugin {

    @PluginMethod
    public void startRecording(PluginCall call) {
        if (ScreenCaptureService.isRunning) {
            JSObject ret = new JSObject();
            ret.put("started", true);
            call.resolve(ret);
            return;
        }
        // Xin quyền thông báo trên Android 13+ (không chặn nếu người dùng từ chối)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
                ActivityCompat.requestPermissions(
                    getActivity(), new String[]{Manifest.permission.POST_NOTIFICATIONS}, 901
                );
            }
        }
        MediaProjectionManager mpm = (MediaProjectionManager)
            getContext().getSystemService(Context.MEDIA_PROJECTION_SERVICE);
        if (mpm == null) {
            call.reject("Thiết bị không hỗ trợ MediaProjection.");
            return;
        }
        Intent intent = mpm.createScreenCaptureIntent();
        startActivityForResult(call, intent, "onCapturePermission");
    }

    @ActivityCallback
    private void onCapturePermission(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            call.reject("Bạn đã từ chối quyền ghi màn hình.");
            return;
        }
        Intent svc = new Intent(getContext(), ScreenCaptureService.class);
        svc.setAction(ScreenCaptureService.ACTION_START);
        svc.putExtra(ScreenCaptureService.EXTRA_RESULT_CODE, result.getResultCode());
        svc.putExtra(ScreenCaptureService.EXTRA_DATA, result.getData());
        ContextCompat.startForegroundService(getContext(), svc);

        JSObject ret = new JSObject();
        ret.put("started", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void stopRecording(PluginCall call) {
        Intent svc = new Intent(getContext(), ScreenCaptureService.class);
        svc.setAction(ScreenCaptureService.ACTION_STOP);
        getContext().startService(svc);

        List<String> frames = ScreenCaptureService.takeFrames();
        JSArray arr = new JSArray();
        for (String f : frames) arr.put(f);
        JSObject ret = new JSObject();
        ret.put("frames", arr);
        ret.put("count", frames.size());
        ret.put("diagImages", ScreenCaptureService.diagImages);
        ret.put("diagBoards", ScreenCaptureService.diagBoards);
        ret.put("diagError", ScreenCaptureService.diagError);
        call.resolve(ret);
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("recording", ScreenCaptureService.isRunning);
        ret.put("frameCount", ScreenCaptureService.getFrameCount());
        ret.put("statusText", ScreenCaptureService.statusText);
        call.resolve(ret);
    }
}
