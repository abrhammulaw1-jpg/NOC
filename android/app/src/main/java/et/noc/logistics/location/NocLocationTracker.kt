package et.noc.logistics.location

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.BatteryManager
import android.os.Looper
import androidx.core.content.ContextCompat
import com.google.android.gms.location.FusedLocationProviderClient
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import com.google.android.gms.tasks.CancellationTokenSource
import com.google.gson.Gson
import com.google.gson.reflect.TypeToken
import et.noc.logistics.data.model.GpsPingBatchRequest
import et.noc.logistics.data.model.GpsPingRequest
import et.noc.logistics.data.remote.NocNetworkClient
import kotlinx.coroutines.suspendCancellableCoroutine
import java.time.Instant
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

class NocLocationTracker(private val context: Context) {
    private val fusedClient: FusedLocationProviderClient =
        LocationServices.getFusedLocationProviderClient(context)
    private val prefs = context.getSharedPreferences("noc_gps_offline_queue", Context.MODE_PRIVATE)
    private val gson = Gson()
    private var activeCallback: LocationCallback? = null

    fun hasLocationPermission(): Boolean {
        val fine = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.ACCESS_FINE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED
        val coarse = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.ACCESS_COARSE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED
        return fine || coarse
    }

    fun isGpsEnabled(): Boolean {
        val lm = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return false
        return lm.isLocationEnabled
    }

    fun isNetworkConnected(): Boolean {
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return false
        val network = cm.activeNetwork ?: return false
        val caps = cm.getNetworkCapabilities(network) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }

    fun getBatteryPct(): Int? {
        val bm = context.getSystemService(Context.BATTERY_SERVICE) as? BatteryManager ?: return null
        val pct = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
        return if (pct in 0..100) pct else null
    }

    @SuppressLint("MissingPermission")
    suspend fun getCurrentLocation(): Location {
        if (!hasLocationPermission()) {
            throw SecurityException("Location permission not granted.")
        }
        if (!isGpsEnabled()) {
            throw IllegalStateException("GPS / Location Services disabled on device.")
        }
        val cts = CancellationTokenSource()
        return suspendCancellableCoroutine { cont ->
            cont.invokeOnCancellation { cts.cancel() }
            fusedClient.getCurrentLocation(Priority.PRIORITY_HIGH_ACCURACY, cts.token)
                .addOnSuccessListener { loc ->
                    if (loc != null) {
                        cont.resume(loc)
                    } else {
                        fusedClient.lastLocation
                            .addOnSuccessListener { last ->
                                if (last != null) cont.resume(last)
                                else cont.resumeWithException(IllegalStateException("Waiting for satellite GPS fix. Move outdoors or retry."))
                            }
                            .addOnFailureListener { err -> cont.resumeWithException(err) }
                    }
                }
                .addOnFailureListener { err -> cont.resumeWithException(err) }
        }
    }

    @SuppressLint("MissingPermission")
    fun startPeriodicUpdates(
        intervalMs: Long = 15_000L,
        minDistanceMeters: Float = 30f,
        onLocation: (Location) -> Unit,
        onError: (String) -> Unit
    ) {
        if (!hasLocationPermission()) {
            onError("Location permission denied.")
            return
        }
        if (!isGpsEnabled()) {
            onError("Device GPS is turned off.")
            return
        }
        stopPeriodicUpdates()

        val request = LocationRequest.Builder(Priority.PRIORITY_BALANCED_POWER_ACCURACY, intervalMs)
            .setMinUpdateIntervalMillis(10_000L)
            .setMinUpdateDistanceMeters(minDistanceMeters)
            .build()

        val callback = object : LocationCallback() {
            override fun onLocationResult(result: LocationResult) {
                result.lastLocation?.let(onLocation)
            }
        }
        activeCallback = callback
        fusedClient.requestLocationUpdates(request, callback, Looper.getMainLooper())
    }

    fun stopPeriodicUpdates() {
        activeCallback?.let { fusedClient.removeLocationUpdates(it) }
        activeCallback = null
    }

    fun enqueueOfflinePing(ping: GpsPingRequest) {
        val current = getOfflineQueue().toMutableList()
        current.add(ping.copy(isOfflineQueued = true))
        val trimmed = if (current.size > 200) current.takeLast(200) else current
        prefs.edit().putString("queued_pings", gson.toJson(trimmed)).apply()
    }

    fun getOfflineQueue(): List<GpsPingRequest> {
        val raw = prefs.getString("queued_pings", null) ?: return emptyList()
        val type = object : TypeToken<List<GpsPingRequest>>() {}.type
        return try {
            gson.fromJson(raw, type) ?: emptyList()
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun clearOfflineQueue() {
        prefs.edit().remove("queued_pings").apply()
    }

    suspend fun transmitOrQueuePing(
        orderId: String,
        location: Location,
        label: String,
        source: String = "device_gps"
    ): String {
        val speedKmh = if (location.hasSpeed()) (location.speed * 3.6).coerceIn(0.0, 180.0) else 0.0
        val headingDeg = if (location.hasBearing()) location.bearing.toDouble().coerceIn(0.0, 360.0) else 0.0
        val ping = GpsPingRequest(
            orderId = orderId,
            lat = location.latitude,
            lng = location.longitude,
            speedKmh = speedKmh,
            headingDeg = headingDeg,
            locationLabel = label,
            accuracyMeters = if (location.hasAccuracy()) location.accuracy.toDouble() else null,
            batteryPct = getBatteryPct(),
            source = source,
            isOfflineQueued = false,
            recordedAt = Instant.now().toString()
        )

        if (!isNetworkConnected()) {
            enqueueOfflinePing(ping)
            return "Offline: coordinate queued locally (${getOfflineQueue().size} pending)"
        }

        return try {
            val flushed = flushOfflineQueue()
            NocNetworkClient.api.sendGpsPing(ping)
            if (flushed > 0) {
                "Synced GPS + $flushed queued offline points"
            } else {
                "Live GPS synced (${String.format("%.4f", ping.lat)}, ${String.format("%.4f", ping.lng)})"
            }
        } catch (e: Exception) {
            enqueueOfflinePing(ping)
            "Poor network (${NocNetworkClient.parseApiError(e)}): queued offline (${getOfflineQueue().size})"
        }
    }

    suspend fun flushOfflineQueue(): Int {
        val queued = getOfflineQueue()
        if (queued.isEmpty() || !isNetworkConnected()) return 0
        val res = NocNetworkClient.api.sendGpsBatch(GpsPingBatchRequest(queued))
        clearOfflineQueue()
        return res.syncedCount
    }
}
