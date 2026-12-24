package vn.chessanalyzer.mobile;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    public static volatile boolean isInForeground = true;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(ScreenRecorderPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }

    @Override
    public void onResume() {
        super.onResume();
        isInForeground = true;
    }

    @Override
    public void onPause() {
        isInForeground = false;
        super.onPause();
    }
}
