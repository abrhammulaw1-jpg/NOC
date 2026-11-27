package et.noc.logistics

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.material3.Surface
import androidx.compose.runtime.*
import et.noc.logistics.data.model.NocUser
import et.noc.logistics.data.remote.NocNetworkClient
import et.noc.logistics.ui.screens.AuthScreen
import et.noc.logistics.ui.screens.DriverHomeScreen
import et.noc.logistics.ui.screens.ShipperHomeScreen
import et.noc.logistics.ui.theme.NocTheme
import okhttp3.WebSocket

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            NocTheme {
                var currentUser by remember { mutableStateOf<NocUser?>(null) }
                var lang by remember { mutableStateOf("en") }

                DisposableEffect(currentUser?.id) {
                    var ws: WebSocket? = null
                    if (currentUser != null) {
                        ws = NocNetworkClient.connectRealtime {
                            // Real-time WebSocket frames trigger automatic state sync
                        }
                    }
                    onDispose { ws?.close(1000, "User session ended") }
                }

                Surface {
                    val user = currentUser
                    if (user == null) {
                        AuthScreen(
                            lang = lang,
                            onToggleLang = { lang = it },
                            onAuthenticated = {
                                currentUser = it
                                lang = it.preferredLang
                            }
                        )
                    } else if (user.role == "driver") {
                        DriverHomeScreen(
                            user = user,
                            lang = lang,
                            onSignOut = {
                                NocNetworkClient.tokenStore.clear()
                                currentUser = null
                            }
                        )
                    } else {
                        ShipperHomeScreen(
                            user = user,
                            lang = lang,
                            onSignOut = {
                                NocNetworkClient.tokenStore.clear()
                                currentUser = null
                            }
                        )
                    }
                }
            }
        }
    }
}
