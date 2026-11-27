package et.noc.logistics.location

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

class NocLocationService : Service() {
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private lateinit var tracker: NocLocationTracker

    override fun onCreate() {
        super.onCreate()
        tracker = NocLocationTracker(this)
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            tracker.stopPeriodicUpdates()
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
            return START_NOT_STICKY
        }

        val orderId = intent?.getStringExtra(EXTRA_ORDER_ID)
        val trackingCode = intent?.getStringExtra(EXTRA_TRACKING_CODE) ?: "Active Trip"
        if (orderId.isNullOrBlank()) {
            stopSelf()
            return START_NOT_STICKY
        }

        val notification = buildNotification(trackingCode)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }

        tracker.startPeriodicUpdates(
            intervalMs = 20_000L,
            minDistanceMeters = 40f,
            onLocation = { loc ->
                serviceScope.launch {
                    tracker.transmitOrQueuePing(
                        orderId = orderId,
                        location = loc,
                        label = "$trackingCode Background Telemetry",
                        source = "fused_background"
                    )
                }
            },
            onError = {
                // Keep service alive until network/GPS recovers or driver stops trip
            }
        )

        return START_STICKY
    }

    override fun onDestroy() {
        tracker.stopPeriodicUpdates()
        serviceScope.cancel()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "NOC Active Trip Telemetry",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Transmits periodic GPS coordinates during active freight trips"
            }
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.createNotificationChannel(channel)
        }
    }

    private fun buildNotification(trackingCode: String): Notification {
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("NOC Logistics — $trackingCode")
            .setContentText("Live GPS trip telemetry is active")
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
    }

    companion object {
        const val CHANNEL_ID = "noc_trip_gps_channel"
        const val NOTIFICATION_ID = 4021
        const val EXTRA_ORDER_ID = "extra_order_id"
        const val EXTRA_TRACKING_CODE = "extra_tracking_code"
        const val ACTION_STOP = "et.noc.logistics.STOP_GPS"

        fun start(context: Context, orderId: String, trackingCode: String) {
            val intent = Intent(context, NocLocationService::class.java).apply {
                putExtra(EXTRA_ORDER_ID, orderId)
                putExtra(EXTRA_TRACKING_CODE, trackingCode)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        }

        fun stop(context: Context) {
            val intent = Intent(context, NocLocationService::class.java).apply {
                action = ACTION_STOP
            }
            context.startService(intent)
        }
    }
}
