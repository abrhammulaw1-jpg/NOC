package et.noc.logistics.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import et.noc.logistics.data.model.*
import et.noc.logistics.data.remote.NocNetworkClient
import kotlinx.coroutines.launch

@Composable
fun AuthScreen(
    lang: String,
    onToggleLang: (String) -> Unit,
    onAuthenticated: (NocUser) -> Unit
) {
    val scope = rememberCoroutineScope()
    var isRegister by remember { mutableStateOf(true) }
    var role by remember { mutableStateOf("shipper") }
    var fullName by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("+251911") }
    var password by remember { mutableStateOf("") }
    var companyName by remember { mutableStateOf("") }
    var selectedRegion by remember { mutableStateOf(EthiopiaLocations.regions.first().nameEn) }
    var selectedCity by remember { mutableStateOf(EthiopiaLocations.regions.first().cities.first().city) }
    var regionMenuExpanded by remember { mutableStateOf(false) }
    var cityMenuExpanded by remember { mutableStateOf(false) }
    var licenseNumber by remember { mutableStateOf("") }
    var plateNumber by remember { mutableStateOf("") }
    var errorText by remember { mutableStateOf<String?>(null) }
    var loading by remember { mutableStateOf(false) }

    val availableCities = remember(selectedRegion) {
        EthiopiaLocations.citiesForRegion(selectedRegion)
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text(
                text = if (lang == "am") "NOC ሎጂስቲክስ" else "NOC Logistics",
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.Bold
            )
            TextButton(onClick = { onToggleLang(if (lang == "en") "am" else "en") }) {
                Text(if (lang == "en") "አማርኛ" else "EN")
            }
        }

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(
                selected = isRegister,
                onClick = { isRegister = true },
                label = { Text(if (lang == "am") "ይመዝገቡ" else "Register") }
            )
            FilterChip(
                selected = !isRegister,
                onClick = { isRegister = false },
                label = { Text(if (lang == "am") "ይግቡ" else "Sign In") }
            )
        }

        if (isRegister) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(
                    selected = role == "shipper",
                    onClick = { role = "shipper" },
                    label = { Text(if (lang == "am") "ላኪ (Shipper)" else "Shipper") }
                )
                FilterChip(
                    selected = role == "driver",
                    onClick = { role = "driver" },
                    label = { Text(if (lang == "am") "አሽከርካሪ (Driver)" else "Driver") }
                )
            }

            OutlinedTextField(
                value = fullName,
                onValueChange = { fullName = it },
                label = { Text(if (lang == "am") "ሙሉ ስም" else "Full Name") },
                modifier = Modifier.fillMaxWidth()
            )
            OutlinedTextField(
                value = phone,
                onValueChange = { phone = it },
                label = { Text(if (lang == "am") "ስልክ (+251)" else "Phone (+251)") },
                modifier = Modifier.fillMaxWidth()
            )
        }

        OutlinedTextField(
            value = email,
            onValueChange = { email = it },
            label = { Text("Email") },
            modifier = Modifier.fillMaxWidth()
        )
        OutlinedTextField(
            value = password,
            onValueChange = { password = it },
            label = { Text(if (lang == "am") "የይለፍ ቃል" else "Password") },
            visualTransformation = PasswordVisualTransformation(),
            modifier = Modifier.fillMaxWidth()
        )

        if (isRegister && role == "shipper") {
            OutlinedTextField(
                value = companyName,
                onValueChange = { companyName = it },
                label = { Text("Company Name") },
                modifier = Modifier.fillMaxWidth()
            )
        }

        if (isRegister && role == "driver") {
            OutlinedTextField(
                value = licenseNumber,
                onValueChange = { licenseNumber = it },
                label = { Text("Driver License No.") },
                modifier = Modifier.fillMaxWidth()
            )
            OutlinedTextField(
                value = plateNumber,
                onValueChange = { plateNumber = it },
                label = { Text("Vehicle Plate No. (e.g. ET-3-84219-AA)") },
                modifier = Modifier.fillMaxWidth()
            )
        }

        if (isRegister) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                Box(modifier = Modifier.weight(1f)) {
                    OutlinedButton(
                        onClick = { regionMenuExpanded = true },
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        val regionObj = EthiopiaLocations.regions.find { it.nameEn == selectedRegion }
                        Text(
                            text = if (lang == "am") "ክልል: ${regionObj?.nameAm ?: selectedRegion}" else "Region: $selectedRegion",
                            maxLines = 1
                        )
                    }
                    DropdownMenu(
                        expanded = regionMenuExpanded,
                        onDismissRequest = { regionMenuExpanded = false }
                    ) {
                        EthiopiaLocations.regions.forEach { reg ->
                            DropdownMenuItem(
                                text = { Text(if (lang == "am") "${reg.nameAm} (${reg.nameEn})" else reg.nameEn) },
                                onClick = {
                                    selectedRegion = reg.nameEn
                                    selectedCity = reg.cities.firstOrNull()?.city ?: selectedCity
                                    regionMenuExpanded = false
                                }
                            )
                        }
                    }
                }
                Box(modifier = Modifier.weight(1f)) {
                    OutlinedButton(
                        onClick = { cityMenuExpanded = true },
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        val cityObj = availableCities.find { it.city == selectedCity }
                        Text(
                            text = if (lang == "am") "ከተማ: ${cityObj?.cityAm ?: selectedCity}" else "City: $selectedCity",
                            maxLines = 1
                        )
                    }
                    DropdownMenu(
                        expanded = cityMenuExpanded,
                        onDismissRequest = { cityMenuExpanded = false }
                    ) {
                        availableCities.forEach { c ->
                            DropdownMenuItem(
                                text = { Text(if (lang == "am") "${c.cityAm} (${c.city})" else c.city) },
                                onClick = {
                                    selectedCity = c.city
                                    cityMenuExpanded = false
                                }
                            )
                        }
                    }
                }
            }
        }

        errorText?.let {
            Text(text = it, color = MaterialTheme.colorScheme.error)
        }

        Button(
            enabled = !loading,
            onClick = {
                scope.launch {
                    loading = true
                    errorText = null
                    try {
                        val response = if (isRegister) {
                            NocNetworkClient.api.register(
                                RegisterRequest(
                                    email = email.trim(),
                                    phone = phone.trim(),
                                    password = password,
                                    fullName = fullName.trim(),
                                    role = role,
                                    preferredLang = lang,
                                    companyName = if (role == "shipper") companyName.trim() else null,
                                    city = selectedCity,
                                    region = selectedRegion,
                                    licenseNumber = if (role == "driver") licenseNumber.trim() else null,
                                    plateNumber = if (role == "driver") plateNumber.trim() else null,
                                    vehicleType = if (role == "driver") "flatbed" else null,
                                    makeModel = if (role == "driver") "Volvo FH16" else null,
                                    capacityTons = if (role == "driver") 28.0 else null
                                )
                            )
                        } else {
                            NocNetworkClient.api.login(LoginRequest(email.trim(), password))
                        }
                        NocNetworkClient.tokenStore.accessToken = response.accessToken
                        NocNetworkClient.tokenStore.refreshToken = response.refreshToken
                        onAuthenticated(response.user)
                    } catch (e: Exception) {
                        errorText = e.message ?: "Authentication failed"
                    } finally {
                        loading = false
                    }
                }
            },
            modifier = Modifier.fillMaxWidth()
        ) {
            Text(if (loading) "..." else if (isRegister) "Create Account" else "Sign In")
        }
    }
}
