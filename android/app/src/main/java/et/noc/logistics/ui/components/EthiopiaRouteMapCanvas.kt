package et.noc.logistics.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import et.noc.logistics.data.model.GpsLogItem

@Composable
fun EthiopiaRouteMapCanvas(
    originCity: String,
    destinationCity: String,
    originLat: Double?,
    originLng: Double?,
    destinationLat: Double?,
    destinationLng: Double?,
    currentLat: Double?,
    currentLng: Double?,
    trail: List<GpsLogItem>,
    modifier: Modifier = Modifier
) {
    val latest = trail.lastOrNull()
    val displayLat = currentLat ?: latest?.lat
    val displayLng = currentLng ?: latest?.lng

    Column(
        modifier = modifier
            .fillMaxWidth()
            .background(Color(0xFF0B1220))
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(
                text = "$originCity -> $destinationCity",
                style = MaterialTheme.typography.labelLarge,
                color = Color.White,
                fontWeight = FontWeight.SemiBold
            )
            Text(
                text = if (displayLat != null && displayLng != null) {
                    "${String.format("%.4f", displayLat)}, ${String.format("%.4f", displayLng)}"
                } else {
                    "Awaiting GPS fix"
                },
                style = MaterialTheme.typography.labelSmall,
                color = Color(0xFF94A3B8)
            )
        }

        Canvas(
            modifier = Modifier
                .fillMaxWidth()
                .height(170.dp)
        ) {
            val minLng = 33.8
            val maxLng = 44.4
            val minLat = 3.5
            val maxLat = 14.6

            fun project(lat: Double, lng: Double): Offset {
                val x = (((lng - minLng) / (maxLng - minLng)) * size.width * 0.88f + size.width * 0.06f).toFloat()
                val y = (size.height * 0.90f - ((lat - minLat) / (maxLat - minLat)) * size.height * 0.80f).toFloat()
                return Offset(x, y)
            }

            // Subtle grid lines
            val gridColor = Color(0xFF1E293B)
            for (i in 1..4) {
                val y = size.height * (i / 5f)
                drawLine(gridColor, Offset(0f, y), Offset(size.width, y), strokeWidth = 1f)
            }

            // Route baseline if coordinates available
            if (originLat != null && originLng != null && destinationLat != null && destinationLng != null) {
                val p1 = project(originLat, originLng)
                val p2 = project(destinationLat, destinationLng)
                drawLine(
                    color = Color(0xFFD97706),
                    start = p1,
                    end = p2,
                    strokeWidth = 3f,
                    pathEffect = PathEffect.dashPathEffect(floatArrayOf(12f, 8f), 0f)
                )
                drawCircle(color = Color(0xFFF59E0B), radius = 7f, center = p1)
                drawCircle(color = Color(0xFFF59E0B), radius = 7f, center = p2)
            }

            // GPS Breadcrumb trail
            if (trail.size > 1) {
                val path = Path()
                trail.forEachIndexed { idx, pt ->
                    val offset = project(pt.lat, pt.lng)
                    if (idx == 0) path.moveTo(offset.x, offset.y) else path.lineTo(offset.x, offset.y)
                }
                drawPath(
                    path = path,
                    color = Color(0xFF14B8A6),
                    style = Stroke(width = 5f, cap = StrokeCap.Round)
                )
            }

            trail.forEach { pt ->
                drawCircle(
                    color = Color(0xFF14B8A6),
                    radius = 4f,
                    center = project(pt.lat, pt.lng)
                )
            }

            // Current driver position pin
            if (displayLat != null && displayLng != null) {
                val pin = project(displayLat, displayLng)
                drawCircle(
                    color = Color(0x44F59E0B),
                    radius = 18f,
                    center = pin
                )
                drawCircle(
                    color = Color(0xFFF59E0B),
                    radius = 9f,
                    center = pin
                )
                drawCircle(
                    color = Color.White,
                    radius = 4f,
                    center = pin
                )
            }
        }

        if (latest != null) {
            Text(
                text = "${latest.locationLabel} · ${latest.speedKmh.toInt()} km/h · ${trail.size} checkpoints",
                style = MaterialTheme.typography.labelSmall,
                color = Color(0xFFCBD5E1)
            )
        }
    }
}
