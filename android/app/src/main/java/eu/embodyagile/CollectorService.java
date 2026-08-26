package eu.embodyagile;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import com.facebook.react.HeadlessJsTaskService;
import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.WritableMap;
import com.facebook.react.jstasks.HeadlessJsTaskConfig;
import javax.annotation.Nullable;
import androidx.core.app.NotificationCompat;

public class CollectorService extends HeadlessJsTaskService {
    public static final String EXTRA_PAYLOAD_PATH = "payloadPath";

    private static final String CHANNEL_ID = "supercollector_background_collect";
    private static final int NOTIFICATION_ID = 7200;
    private static final long TASK_TIMEOUT_MS = 180000;

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        promoteToForeground();

        int result = super.onStartCommand(intent, flags, startId);

        if (getPayloadPath(intent) == null) {
            stopSelf(startId);
        }

        return result;
    }

    @Override
    protected @Nullable HeadlessJsTaskConfig getTaskConfig(Intent intent) {
        String payloadPath = getPayloadPath(intent);

        if (payloadPath == null) {
            return null;
        }

        WritableMap data = Arguments.createMap();
        data.putString(EXTRA_PAYLOAD_PATH, payloadPath);
        data.putDouble("startedAt", System.currentTimeMillis());

        return new HeadlessJsTaskConfig(
                "SuperCollectorTask",
                data,
                TASK_TIMEOUT_MS,
                true
        );
    }

    @Override
    public void onDestroy() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE);
        } else {
            stopForeground(true);
        }

        super.onDestroy();
    }

    private @Nullable String getPayloadPath(@Nullable Intent intent) {
        if (intent == null) {
            return null;
        }

        String payloadPath = intent.getStringExtra(EXTRA_PAYLOAD_PATH);

        if (payloadPath == null || payloadPath.trim().isEmpty()) {
            return null;
        }

        return payloadPath;
    }

    private void promoteToForeground() {
        createNotificationChannel();

        Notification notification = new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.stat_notify_sync)
                .setContentTitle("SuperCollector")
                .setContentText("Collecting selection in the background")
                .setOngoing(true)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .build();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                    NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
            );
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }

        NotificationManager notificationManager =
                (NotificationManager) getSystemService(NOTIFICATION_SERVICE);

        if (notificationManager == null) {
            return;
        }

        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "SuperCollector background collection",
                NotificationManager.IMPORTANCE_LOW
        );
        channel.setDescription("Shows while SuperCollector tests background collection.");
        notificationManager.createNotificationChannel(channel);
    }
}
