package eu.embodyagile;

import android.content.Intent;
import android.os.Build;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;

public class CollectorBridge extends ReactContextBaseJavaModule {
    CollectorBridge(ReactApplicationContext context) {
        super(context);
    }

    @Override
    public String getName() {
        return "CollectorBridge";
    }

    @ReactMethod
    public void startService() {
        Intent intent = new Intent(getReactApplicationContext(), CollectorService.class);
        startCollectorService(intent);
    }

    @ReactMethod
    public void startCollectService(String payloadPath, Promise promise) {
        if (payloadPath == null || payloadPath.trim().isEmpty()) {
            promise.reject("E_NO_PAYLOAD_PATH", "Background collect payload path is required.");
            return;
        }

        try {
            Intent intent = new Intent(getReactApplicationContext(), CollectorService.class);
            intent.putExtra(CollectorService.EXTRA_PAYLOAD_PATH, payloadPath);
            startCollectorService(intent);
            promise.resolve(true);
        } catch (Exception error) {
            promise.reject("E_START_COLLECT_SERVICE", error);
        }
    }

    private void startCollectorService(Intent intent) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            getReactApplicationContext().startForegroundService(intent);
        } else {
            getReactApplicationContext().startService(intent);
        }
    }

    @ReactMethod
    public void stopService() {
        getReactApplicationContext().stopService(new Intent(getReactApplicationContext(), CollectorService.class));
    }
}
