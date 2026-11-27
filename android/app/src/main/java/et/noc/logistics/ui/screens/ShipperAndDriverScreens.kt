package et.noc.logistics.ui.screens

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import et.noc.logistics.data.model.*
import et.noc.logistics.data.remote.NocNetworkClient
import et.noc.logistics.location.NocLocationService
import et.noc.logistics.location.NocLocationTracker
import et.noc.logistics.ui.components.EthiopiaRouteMapCanvas
import kotlinx.coroutines.launch

@Composable
fun ShipperHomeScreen(user: NocUser, lang: String, onSignOut: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var cargoList by remember { mutableStateOf<List<CargoRequest>>(emptyList()) }
    var orders by remember { mutableStateOf<List<TransportOrder>>(emptyList()) }
    var gatewayConfig by remember { mutableStateOf<GatewayConfigResponse?>(null) }

    var title by remember { mutableStateOf("") }
    var originRegion by remember { mutableStateOf("Addis Ababa") }
    var originCity by remember { mutableStateOf("Addis Ababa") }
    var destRegion by remember { mutableStateOf("Dire Dawa") }
    var destCity by remember { mutableStateOf("Dire Dawa") }
    var originRegExpanded by remember { mutableStateOf(false) }
    var originCityExpanded by remember { mutableStateOf(false) }
    var destRegExpanded by remember { mutableStateOf(false) }
    var destCityExpanded by remember { mutableStateOf(false) }
    var budgetEtb by remember { mutableStateOf("120000") }
    var weightTons by remember { mutableStateOf("20") }
    var isLoading by remember { mutableStateOf(false) }
    var statusMessage by remember { mutableStateOf<String?>(null) }

    // Live GPS Tracking Dialog State
    var trackedOrder by remember { mutableStateOf<TransportOrder?>(null) }
    var trackedTrail by remember { mutableStateOf<List<GpsLogItem>>(emptyList()) }
    var trackingLoading by remember { mutableStateOf(false) }

    // Payment Checkout Dialog State
    var paymentDialogOrder by remember { mutableStateOf<TransportOrder?>(null) }
    var selectedProvider by remember { mutableStateOf("chapa") }
    var bankAccountRef by remember { mutableStateOf("CBE 1000284910283 (NOC Escrow)") }
    var bankTxRef by remember { mutableStateOf("") }
    var paymentState by remember { mutableStateOf("form") } // form | pending | success | failure
    var activePayment by remember { mutableStateOf<PaymentRecordDto?>(null) }
    var activeCheckoutUrl by remember { mutableStateOf<String?>(null) }
    var paymentError by remember { mutableStateOf<String?>(null) }
    var paymentBusy by remember { mutableStateOf(false) }

    val originCities = remember(originRegion) { EthiopiaLocations.citiesForRegion(originRegion) }
    val destCities = remember(destRegion) { EthiopiaLocations.citiesForRegion(destRegion) }

    fun refreshAll() {
        scope.launch {
            isLoading = true
            try {
                cargoList = NocNetworkClient.api.listCargo().cargo
                orders = NocNetworkClient.api.listOrders().orders
                gatewayConfig = NocNetworkClient.api.getPaymentConfig()
            } catch (e: Exception) {
                statusMessage = NocNetworkClient.parseApiError(e)
            } finally {
                isLoading = false
            }
        }
    }

    LaunchedEffect(user.id) { refreshAll() }

    Column(modifier = Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(
                text = if (lang == "am") "የላኪ መቆጣጠሪያ (${user.fullName})" else "Shipper Hub (${user.fullName})",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold
            )
            TextButton(onClick = onSignOut) { Text(if (lang == "am") "ይውጡ" else "Sign Out") }
        }

        Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(if (lang == "am") "አዲስ ጭነት ይለጥፉ" else "Post New Cargo Request", fontWeight = FontWeight.SemiBold)
                OutlinedTextField(value = title, onValueChange = { title = it }, label = { Text("Cargo Title") }, modifier = Modifier.fillMaxWidth())
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    Box(modifier = Modifier.weight(1f)) {
                        OutlinedButton(onClick = { originRegExpanded = true }, modifier = Modifier.fillMaxWidth()) {
                            Text("From Reg: $originRegion", maxLines = 1)
                        }
                        DropdownMenu(expanded = originRegExpanded, onDismissRequest = { originRegExpanded = false }) {
                            EthiopiaLocations.regions.forEach { reg ->
                                DropdownMenuItem(
                                    text = { Text(if (lang == "am") "${reg.nameAm} (${reg.nameEn})" else reg.nameEn) },
                                    onClick = {
                                        originRegion = reg.nameEn
                                        originCity = reg.cities.firstOrNull()?.city ?: originCity
                                        originRegExpanded = false
                                    }
                                )
                            }
                        }
                    }
                    Box(modifier = Modifier.weight(1f)) {
                        OutlinedButton(onClick = { originCityExpanded = true }, modifier = Modifier.fillMaxWidth()) {
                            Text("From City: $originCity", maxLines = 1)
                        }
                        DropdownMenu(expanded = originCityExpanded, onDismissRequest = { originCityExpanded = false }) {
                            originCities.forEach { c ->
                                DropdownMenuItem(
                                    text = { Text(if (lang == "am") "${c.cityAm} (${c.city})" else c.city) },
                                    onClick = {
                                        originCity = c.city
                                        originCityExpanded = false
                                    }
                                )
                            }
                        }
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    Box(modifier = Modifier.weight(1f)) {
                        OutlinedButton(onClick = { destRegExpanded = true }, modifier = Modifier.fillMaxWidth()) {
                            Text("To Reg: $destRegion", maxLines = 1)
                        }
                        DropdownMenu(expanded = destRegExpanded, onDismissRequest = { destRegExpanded = false }) {
                            EthiopiaLocations.regions.forEach { reg ->
                                DropdownMenuItem(
                                    text = { Text(if (lang == "am") "${reg.nameAm} (${reg.nameEn})" else reg.nameEn) },
                                    onClick = {
                                        destRegion = reg.nameEn
                                        destCity = reg.cities.firstOrNull()?.city ?: destCity
                                        destRegExpanded = false
                                    }
                                )
                            }
                        }
                    }
                    Box(modifier = Modifier.weight(1f)) {
                        OutlinedButton(onClick = { destCityExpanded = true }, modifier = Modifier.fillMaxWidth()) {
                            Text("To City: $destCity", maxLines = 1)
                        }
                        DropdownMenu(expanded = destCityExpanded, onDismissRequest = { destCityExpanded = false }) {
                            destCities.forEach { c ->
                                DropdownMenuItem(
                                    text = { Text(if (lang == "am") "${c.cityAm} (${c.city})" else c.city) },
                                    onClick = {
                                        destCity = c.city
                                        destCityExpanded = false
                                    }
                                )
                            }
                        }
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = weightTons, onValueChange = { weightTons = it }, label = { Text("Tons") }, modifier = Modifier.weight(1f))
                    OutlinedTextField(value = budgetEtb, onValueChange = { budgetEtb = it }, label = { Text("Budget (ETB)") }, modifier = Modifier.weight(1f))
                }
                Button(
                    onClick = {
                        scope.launch {
                            try {
                                NocNetworkClient.api.createCargo(
                                    CreateCargoRequest(
                                        title = title.ifBlank { "Export Cargo Lot" },
                                        cargoType = "Agricultural Export",
                                        weightTons = weightTons.toDoubleOrNull() ?: 15.0,
                                        originCity = originCity,
                                        originRegion = originRegion,
                                        destinationCity = destCity,
                                        destinationRegion = destRegion,
                                        pickupDate = "2026-12-01",
                                        deliveryDeadline = "2026-12-04",
                                        budgetEtb = budgetEtb.toDoubleOrNull() ?: 95000.0,
                                        description = "Posted via NOC Android Shipper App"
                                    )
                                )
                                title = ""
                                statusMessage = "Cargo published to shared NOC backend."
                                refreshAll()
                            } catch (e: Exception) {
                                statusMessage = NocNetworkClient.parseApiError(e)
                            }
                        }
                    },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(if (lang == "am") "ጭነቱን ይለጥፉ" else "Publish Cargo")
                }
            }
        }

        if (isLoading) LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
        statusMessage?.let { Text(it, color = MaterialTheme.colorScheme.primary) }

        Text(if (lang == "am") "የትራንስፖርት ትዕዛዞች (${orders.size})" else "Active Orders (${orders.size})", fontWeight = FontWeight.SemiBold)
        LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.weight(1f)) {
            items(orders) { order ->
                Card(modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("${order.trackingCode} · ${order.originCity} -> ${order.destinationCity}", fontWeight = FontWeight.Bold)
                        Text("ETB ${order.agreedPriceEtb.toInt()} · Status: ${order.status}")
                        if (order.driverCurrentLat != null && order.driverCurrentLng != null) {
                            Text(
                                "Driver GPS: ${String.format("%.4f", order.driverCurrentLat)}, ${String.format("%.4f", order.driverCurrentLng)}",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.primary
                            )
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(onClick = {
                                trackedOrder = order
                                trackingLoading = true
                                scope.launch {
                                    try {
                                        trackedTrail = NocNetworkClient.api.getOrderGpsTrail(order.id).gpsTrail
                                    } catch (e: Exception) {
                                        statusMessage = NocNetworkClient.parseApiError(e)
                                    } finally {
                                        trackingLoading = false
                                    }
                                }
                            }) { Text(if (lang == "am") "GPS ክትትል" else "Track GPS") }

                            if (order.paymentStatus == null || order.paymentStatus == "failed") {
                                Button(onClick = {
                                    paymentDialogOrder = order
                                    paymentState = "form"
                                    activePayment = null
                                    activeCheckoutUrl = null
                                    paymentError = null
                                }) {
                                    Text(if (lang == "am") "በETB ይክፈሉ" else "Pay ETB Escrow")
                                }
                            } else {
                                Text(
                                    "Payment: ${order.paymentProvider?.uppercase()} (${order.paymentStatus})",
                                    style = MaterialTheme.typography.bodySmall
                                )
                            }
                        }
                    }
                }
            }
            items(cargoList) { c ->
                Card(modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(12.dp)) {
                        Text(c.title, fontWeight = FontWeight.Medium)
                        Text("${c.originCity} (${c.originRegion}) -> ${c.destinationCity} (${c.destinationRegion}) · ETB ${c.budgetEtb.toInt()} · ${c.status}")
                    }
                }
            }
        }
    }

    // Live Delivery GPS Tracking Modal for Shipper
    trackedOrder?.let { ord ->
        AlertDialog(
            onDismissRequest = { trackedOrder = null },
            title = { Text("Live Delivery GPS · ${ord.trackingCode}") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (trackingLoading) {
                        LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                    }
                    EthiopiaRouteMapCanvas(
                        originCity = ord.originCity ?: "Origin",
                        destinationCity = ord.destinationCity ?: "Destination",
                        originLat = ord.originLat,
                        originLng = ord.originLng,
                        destinationLat = ord.destinationLat,
                        destinationLng = ord.destinationLng,
                        currentLat = ord.driverCurrentLat,
                        currentLng = ord.driverCurrentLng,
                        trail = trackedTrail
                    )
                    if (trackedTrail.isEmpty()) {
                        Text("No GPS pings recorded on this trip yet.")
                    } else {
                        Text("${trackedTrail.size} GPS points synced from driver device.")
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    trackingLoading = true
                    scope.launch {
                        try {
                            trackedTrail = NocNetworkClient.api.getOrderGpsTrail(ord.id).gpsTrail
                        } finally {
                            trackingLoading = false
                        }
                    }
                }) { Text("Refresh GPS") }
            },
            dismissButton = {
                TextButton(onClick = { trackedOrder = null }) { Text("Close") }
            }
        )
    }

    // Ethiopian Payment Modal (Chapa / Telebirr / Bank Transfer + Pending / Success / Failure)
    paymentDialogOrder?.let { ord ->
        AlertDialog(
            onDismissRequest = { paymentDialogOrder = null },
            title = { Text("ETB Escrow Checkout · ${ord.trackingCode}") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Amount: ETB ${ord.agreedPriceEtb.toInt()}", fontWeight = FontWeight.Bold)

                    when (paymentState) {
                        "form" -> {
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                listOf("chapa" to "Chapa", "telebirr" to "Telebirr", "bank_transfer" to "Bank").forEach { (id, label) ->
                                    FilterChip(
                                        selected = selectedProvider == id,
                                        onClick = { selectedProvider = id },
                                        label = { Text(label) }
                                    )
                                }
                            }
                            if (selectedProvider == "chapa" && gatewayConfig?.chapa?.configured == false) {
                                Text(
                                    "Chapa secret key is missing on backend .env. Use Bank Transfer or configure CHAPA_SECRET_KEY.",
                                    color = MaterialTheme.colorScheme.error,
                                    style = MaterialTheme.typography.bodySmall
                                )
                            }
                            if (selectedProvider == "telebirr" && gatewayConfig?.telebirr?.configured == false) {
                                Text(
                                    "Telebirr keys are missing on backend .env. Use Bank Transfer or configure TELEBIRR_* vars.",
                                    color = MaterialTheme.colorScheme.error,
                                    style = MaterialTheme.typography.bodySmall
                                )
                            }
                            if (selectedProvider == "bank_transfer") {
                                OutlinedTextField(
                                    value = bankAccountRef,
                                    onValueChange = { bankAccountRef = it },
                                    label = { Text("Receiving Bank Account") },
                                    modifier = Modifier.fillMaxWidth()
                                )
                                OutlinedTextField(
                                    value = bankTxRef,
                                    onValueChange = { bankTxRef = it },
                                    label = { Text("Transfer Reference / Slip No.") },
                                    modifier = Modifier.fillMaxWidth()
                                )
                            }
                            if (paymentBusy) LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                            Button(
                                enabled = !paymentBusy,
                                onClick = {
                                    scope.launch {
                                        paymentBusy = true
                                        paymentError = null
                                        try {
                                            val res = NocNetworkClient.api.initiatePayment(
                                                InitiatePaymentRequest(
                                                    orderId = ord.id,
                                                    provider = selectedProvider,
                                                    bankAccountRef = if (selectedProvider == "bank_transfer") bankAccountRef else null,
                                                    providerTxRef = bankTxRef.ifBlank { null },
                                                    receiptNote = "Android Shipper Checkout"
                                                )
                                            )
                                            activePayment = res.payment
                                            activeCheckoutUrl = res.checkoutUrl ?: res.payment.checkoutUrl
                                            paymentState = if (res.payment.status == "escrow_held") "success" else "pending"
                                            refreshAll()
                                        } catch (e: Exception) {
                                            paymentError = NocNetworkClient.parseApiError(e)
                                            paymentState = "failure"
                                        } finally {
                                            paymentBusy = false
                                        }
                                    }
                                },
                                modifier = Modifier.fillMaxWidth()
                            ) { Text("Proceed with ${selectedProvider.uppercase()}") }
                        }

                        "pending" -> {
                            Text("Status: Pending Verification (${activePayment?.providerTxRef ?: ""})")
                            Text(
                                if (selectedProvider == "bank_transfer")
                                    "Transfer slip submitted. NOC Admin will verify into ETB escrow."
                                else
                                    "Complete payment in the official gateway browser window, then tap Verify Status.",
                                style = MaterialTheme.typography.bodySmall
                            )
                            activeCheckoutUrl?.takeIf { it.isNotBlank() }?.let { url ->
                                Button(
                                    onClick = {
                                        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                                    },
                                    modifier = Modifier.fillMaxWidth()
                                ) { Text("Open ${selectedProvider.uppercase()} Checkout") }
                            }
                            if (selectedProvider != "bank_transfer" && activePayment != null) {
                                OutlinedButton(
                                    enabled = !paymentBusy,
                                    onClick = {
                                        scope.launch {
                                            paymentBusy = true
                                            try {
                                                val verified = NocNetworkClient.api.verifyGatewayPayment(activePayment!!.id)
                                                activePayment = verified.payment
                                                refreshAll()
                                                if (verified.verification.verified || verified.payment.status == "escrow_held") {
                                                    paymentState = "success"
                                                } else if (verified.payment.status == "failed") {
                                                    paymentError = "Gateway status: ${verified.verification.gatewayStatus}"
                                                    paymentState = "failure"
                                                } else {
                                                    paymentError = "Current gateway status: ${verified.verification.gatewayStatus}"
                                                }
                                            } catch (e: Exception) {
                                                paymentError = NocNetworkClient.parseApiError(e)
                                            } finally {
                                                paymentBusy = false
                                            }
                                        }
                                    },
                                    modifier = Modifier.fillMaxWidth()
                                ) { Text("Verify Gateway Status") }
                            }
                            paymentError?.let {
                                Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                            }
                        }

                        "success" -> {
                            Text("Payment Verified & Held in ETB Escrow", fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
                            Text("Reference: ${activePayment?.providerTxRef ?: ""}")
                        }

                        "failure" -> {
                            Text("Payment Error", fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.error)
                            Text(paymentError ?: "Gateway error", style = MaterialTheme.typography.bodySmall)
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                OutlinedButton(onClick = { paymentState = "form" }) { Text("Retry") }
                                Button(onClick = {
                                    selectedProvider = "bank_transfer"
                                    paymentState = "form"
                                }) { Text("Use Bank Transfer") }
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { paymentDialogOrder = null }) { Text("Close") }
            }
        )
    }
}

@Composable
fun DriverHomeScreen(user: NocUser, lang: String, onSignOut: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val tracker = remember(context) { NocLocationTracker(context) }

    var openCargo by remember { mutableStateOf<List<CargoRequest>>(emptyList()) }
    var orders by remember { mutableStateOf<List<TransportOrder>>(emptyList()) }
    var selectedRegionFilter by remember { mutableStateOf("All") }
    var filterExpanded by remember { mutableStateOf(false) }

    var hasLocationPermission by remember { mutableStateOf(tracker.hasLocationPermission()) }
    var gpsEnabled by remember { mutableStateOf(tracker.isGpsEnabled()) }
    var networkOnline by remember { mutableStateOf(tracker.isNetworkConnected()) }
    var queuedCount by remember { mutableStateOf(tracker.getOfflineQueue().size) }
    var trackingOrderId by remember { mutableStateOf<String?>(null) }
    var currentLat by remember { mutableStateOf<Double?>(null) }
    var currentLng by remember { mutableStateOf<Double?>(null) }
    var activeTrail by remember { mutableStateOf<List<GpsLogItem>>(emptyList()) }
    var isSyncingGps by remember { mutableStateOf(false) }
    var statusMessage by remember { mutableStateOf<String?>(null) }

    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { grants ->
        hasLocationPermission =
            grants[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
            grants[Manifest.permission.ACCESS_COARSE_LOCATION] == true ||
            tracker.hasLocationPermission()
        statusMessage = if (hasLocationPermission) {
            "Location permission granted."
        } else {
            "Location permission denied. Live GPS tracking requires location access."
        }
    }

    fun refreshAll() {
        gpsEnabled = tracker.isGpsEnabled()
        networkOnline = tracker.isNetworkConnected()
        queuedCount = tracker.getOfflineQueue().size
        scope.launch {
            try {
                openCargo = NocNetworkClient.api.listCargo(
                    status = "open",
                    region = if (selectedRegionFilter == "All") null else selectedRegionFilter
                ).cargo
                orders = NocNetworkClient.api.listOrders().orders
                val firstActive = orders.firstOrNull { it.status in listOf("assigned", "pickup_confirmed", "in_transit") }
                if (firstActive != null) {
                    activeTrail = NocNetworkClient.api.getOrderGpsTrail(firstActive.id).gpsTrail
                    if (currentLat == null) {
                        currentLat = firstActive.driverCurrentLat
                        currentLng = firstActive.driverCurrentLng
                    }
                }
            } catch (e: Exception) {
                statusMessage = NocNetworkClient.parseApiError(e)
            }
        }
    }

    LaunchedEffect(user.id, selectedRegionFilter) { refreshAll() }

    Column(modifier = Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(
                text = if (lang == "am") "የአሽከርካሪ መቆጣጠሪያ (${user.fullName})" else "Driver Hub (${user.fullName})",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold
            )
            TextButton(onClick = onSignOut) { Text(if (lang == "am") "ይውጡ" else "Sign Out") }
        }

        // GPS & Network Readiness Card
        Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    text = "Telemetry: ${if (networkOnline) "Online" else "Offline"} · GPS: ${if (gpsEnabled) "Enabled" else "Disabled"} · Offline Queue: $queuedCount",
                    style = MaterialTheme.typography.bodySmall,
                    fontWeight = FontWeight.Medium
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (!hasLocationPermission) {
                        Button(onClick = {
                            val perms = mutableListOf(
                                Manifest.permission.ACCESS_FINE_LOCATION,
                                Manifest.permission.ACCESS_COARSE_LOCATION
                            )
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                                perms.add(Manifest.permission.POST_NOTIFICATIONS)
                            }
                            permissionLauncher.launch(perms.toTypedArray())
                        }) { Text("Grant GPS Permission") }
                    }
                    if (!gpsEnabled) {
                        OutlinedButton(onClick = {
                            context.startActivity(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS))
                        }) { Text("Enable GPS") }
                    }
                    if (queuedCount > 0 && networkOnline) {
                        OutlinedButton(onClick = {
                            scope.launch {
                                try {
                                    val flushed = tracker.flushOfflineQueue()
                                    queuedCount = tracker.getOfflineQueue().size
                                    statusMessage = "Flushed $flushed queued GPS coordinates to server."
                                    refreshAll()
                                } catch (e: Exception) {
                                    statusMessage = NocNetworkClient.parseApiError(e)
                                }
                            }
                        }) { Text("Sync Offline ($queuedCount)") }
                    }
                }
            }
        }

        if (isSyncingGps) LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
        statusMessage?.let { Text(it, color = MaterialTheme.colorScheme.primary) }

        val mapOrder = orders.firstOrNull { it.status in listOf("assigned", "pickup_confirmed", "in_transit") }
        if (mapOrder != null) {
            EthiopiaRouteMapCanvas(
                originCity = mapOrder.originCity ?: "Origin",
                destinationCity = mapOrder.destinationCity ?: "Destination",
                originLat = mapOrder.originLat,
                originLng = mapOrder.originLng,
                destinationLat = mapOrder.destinationLat,
                destinationLng = mapOrder.destinationLng,
                currentLat = currentLat ?: mapOrder.driverCurrentLat,
                currentLng = currentLng ?: mapOrder.driverCurrentLng,
                trail = activeTrail
            )
        }

        LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.weight(1f)) {
            item {
                Text(if (lang == "am") "የእኔ ትዕዛዞች" else "Assigned Transport Orders", fontWeight = FontWeight.SemiBold)
            }
            items(orders) { order ->
                val isBgTracking = trackingOrderId == order.id
                Card(modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("${order.trackingCode} · ${order.originCity} -> ${order.destinationCity}", fontWeight = FontWeight.Bold)
                        Text("Agreed ETB ${order.agreedPriceEtb.toInt()} · Status: ${order.status}")
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            if (order.status == "assigned") {
                                Button(onClick = {
                                    scope.launch {
                                        try {
                                            NocNetworkClient.api.confirmPickup(order.id)
                                            refreshAll()
                                        } catch (e: Exception) {
                                            statusMessage = NocNetworkClient.parseApiError(e)
                                        }
                                    }
                                }) { Text(if (lang == "am") "መነሻ አረጋግጥ" else "Pickup") }
                            }
                            OutlinedButton(
                                enabled = !isSyncingGps,
                                onClick = {
                                    if (!tracker.hasLocationPermission()) {
                                        permissionLauncher.launch(
                                            arrayOf(
                                                Manifest.permission.ACCESS_FINE_LOCATION,
                                                Manifest.permission.ACCESS_COARSE_LOCATION
                                            )
                                        )
                                        return@OutlinedButton
                                    }
                                    scope.launch {
                                        isSyncingGps = true
                                        try {
                                            val loc = tracker.getCurrentLocation()
                                            currentLat = loc.latitude
                                            currentLng = loc.longitude
                                            statusMessage = tracker.transmitOrQueuePing(
                                                orderId = order.id,
                                                location = loc,
                                                label = "${order.originCity}-${order.destinationCity} Live Android GPS"
                                            )
                                            queuedCount = tracker.getOfflineQueue().size
                                            refreshAll()
                                        } catch (e: Exception) {
                                            statusMessage = e.message ?: "GPS error"
                                        } finally {
                                            isSyncingGps = false
                                        }
                                    }
                                }
                            ) { Text("Send Live GPS") }

                            if (order.status in listOf("assigned", "pickup_confirmed", "in_transit")) {
                                OutlinedButton(onClick = {
                                    if (isBgTracking) {
                                        NocLocationService.stop(context)
                                        trackingOrderId = null
                                        statusMessage = "Stopped background trip GPS tracking."
                                    } else if (!tracker.hasLocationPermission() || !tracker.isGpsEnabled()) {
                                        statusMessage = "Grant GPS permission and enable Location Services first."
                                    } else {
                                        NocLocationService.start(context, order.id, order.trackingCode)
                                        trackingOrderId = order.id
                                        statusMessage = "Started background GPS service for ${order.trackingCode}."
                                    }
                                }) {
                                    Text(if (isBgTracking) "Stop Auto GPS" else "Start Auto GPS")
                                }
                            }

                            if (order.status == "in_transit") {
                                Button(onClick = {
                                    scope.launch {
                                        try {
                                            NocNetworkClient.api.confirmDelivery(
                                                order.id,
                                                DeliveryConfirmRequest("Destination Warehouse", "Delivered via Android App")
                                            )
                                            if (isBgTracking) {
                                                NocLocationService.stop(context)
                                                trackingOrderId = null
                                            }
                                            refreshAll()
                                        } catch (e: Exception) {
                                            statusMessage = NocNetworkClient.parseApiError(e)
                                        }
                                    }
                                }) { Text("Deliver") }
                            }
                        }
                    }
                }
            }

            item {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text(if (lang == "am") "ክፍት ጭነቶች" else "Open Cargo Marketplace", fontWeight = FontWeight.SemiBold)
                    Box {
                        OutlinedButton(onClick = { filterExpanded = true }) {
                            Text(if (selectedRegionFilter == "All") (if (lang == "am") "ሁሉም ክልሎች (14)" else "All Regions (14)") else selectedRegionFilter)
                        }
                        DropdownMenu(expanded = filterExpanded, onDismissRequest = { filterExpanded = false }) {
                            DropdownMenuItem(
                                text = { Text(if (lang == "am") "ሁሉም ክልሎች (14)" else "All Regions (14)") },
                                onClick = {
                                    selectedRegionFilter = "All"
                                    filterExpanded = false
                                }
                            )
                            EthiopiaLocations.regions.forEach { reg ->
                                DropdownMenuItem(
                                    text = { Text(if (lang == "am") "${reg.nameAm} (${reg.nameEn})" else reg.nameEn) },
                                    onClick = {
                                        selectedRegionFilter = reg.nameEn
                                        filterExpanded = false
                                    }
                                )
                            }
                        }
                    }
                }
            }
            items(openCargo) { cargo ->
                Card(modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(cargo.title, fontWeight = FontWeight.Bold)
                        Text("${cargo.originCity} (${cargo.originRegion}) -> ${cargo.destinationCity} (${cargo.destinationRegion}) · ${cargo.weightTons}t · ETB ${cargo.budgetEtb.toInt()}")
                        Button(onClick = {
                            scope.launch {
                                try {
                                    val vehicleId = user.vehicles.firstOrNull()?.id ?: ""
                                    NocNetworkClient.api.acceptCargoDirect(cargo.id, mapOf("vehicleId" to vehicleId))
                                    statusMessage = "Cargo accepted and transport order created."
                                    refreshAll()
                                } catch (e: Exception) {
                                    statusMessage = NocNetworkClient.parseApiError(e)
                                }
                            }
                        }) {
                            Text(if (lang == "am") "ጭነቱን ተቀበል" else "Accept Cargo")
                        }
                    }
                }
            }
        }
    }
}
