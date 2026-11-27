package et.noc.logistics.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val NocTeal = Color(0xFF0F766E)
val NocObsidian = Color(0xFF0F172A)
val NocAmber = Color(0xFFD97706)
val NocSurface = Color(0xFFF8F9FA)

private val NocColors = lightColorScheme(
    primary = NocTeal,
    onPrimary = Color.White,
    secondary = NocObsidian,
    tertiary = NocAmber,
    background = NocSurface,
    surface = Color.White,
    onSurface = NocObsidian
)

@Composable
fun NocTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = NocColors,
        content = content
    )
}
