package et.noc.logistics.data.model

import com.google.gson.annotations.SerializedName

data class AuthResponse(
    val accessToken: String,
    val refreshToken: String,
    val expiresInSeconds: Long,
    val user: NocUser
)

data class NocUser(
    val id: String,
    val email: String,
    val phone: String,
    val fullName: String,
    val role: String, // "shipper" | "driver"
    val preferredLang: String, // "en" | "am"
    val isVerified: Boolean,
    val vehicles: List<Vehicle> = emptyList()
)

data class Vehicle(
    val id: String,
    @SerializedName("plate_number") val plateNumber: String,
    @SerializedName("vehicle_type") val vehicleType: String,
    @SerializedName("make_model") val makeModel: String,
    @SerializedName("capacity_tons") val capacityTons: Double,
    @SerializedName("inspection_status") val inspectionStatus: String
)

data class CargoRequest(
    val id: String,
    @SerializedName("shipper_id") val shipperId: String,
    val title: String,
    @SerializedName("cargo_type") val cargoType: String,
    @SerializedName("weight_tons") val weightTons: Double,
    @SerializedName("origin_city") val originCity: String,
    @SerializedName("origin_region") val originRegion: String = "Addis Ababa",
    @SerializedName("destination_city") val destinationCity: String,
    @SerializedName("destination_region") val destinationRegion: String = "Dire Dawa",
    @SerializedName("distance_km") val distanceKm: Double,
    @SerializedName("pickup_date") val pickupDate: String,
    @SerializedName("delivery_deadline") val deliveryDeadline: String,
    @SerializedName("budget_etb") val budgetEtb: Double,
    val description: String,
    val status: String,
    @SerializedName("pending_bids_count") val pendingBidsCount: Int = 0
)

data class HubsResponse(
    val regions: List<EthiopianRegion> = emptyList(),
    val cities: List<EthiopianCity> = emptyList()
)

data class DriverBid(
    val id: String,
    @SerializedName("cargo_id") val cargoId: String,
    @SerializedName("driver_id") val driverId: String,
    @SerializedName("driver_name") val driverName: String?,
    @SerializedName("proposed_price_etb") val proposedPriceEtb: Double,
    @SerializedName("estimated_hours") val estimatedHours: Int,
    @SerializedName("plate_number") val plateNumber: String?,
    val message: String,
    val status: String
)

data class TransportOrder(
    val id: String,
    @SerializedName("cargo_id") val cargoId: String,
    @SerializedName("tracking_code") val trackingCode: String,
    @SerializedName("cargo_title") val cargoTitle: String?,
    @SerializedName("origin_city") val originCity: String?,
    @SerializedName("origin_lat") val originLat: Double? = null,
    @SerializedName("origin_lng") val originLng: Double? = null,
    @SerializedName("destination_city") val destinationCity: String?,
    @SerializedName("destination_lat") val destinationLat: Double? = null,
    @SerializedName("destination_lng") val destinationLng: Double? = null,
    @SerializedName("agreed_price_etb") val agreedPriceEtb: Double,
    val status: String,
    @SerializedName("driver_current_lat") val driverCurrentLat: Double? = null,
    @SerializedName("driver_current_lng") val driverCurrentLng: Double? = null,
    @SerializedName("driver_last_gps_at") val driverLastGpsAt: String? = null,
    @SerializedName("payment_status") val paymentStatus: String?,
    @SerializedName("payment_provider") val paymentProvider: String?,
    @SerializedName("payment_id") val paymentId: String? = null
)

data class GpsLogItem(
    val id: String,
    @SerializedName("order_id") val orderId: String,
    @SerializedName("driver_id") val driverId: String,
    val lat: Double,
    val lng: Double,
    @SerializedName("speed_kmh") val speedKmh: Double,
    @SerializedName("heading_deg") val headingDeg: Double,
    @SerializedName("location_label") val locationLabel: String,
    @SerializedName("accuracy_meters") val accuracyMeters: Double? = null,
    @SerializedName("battery_pct") val batteryPct: Int? = null,
    val source: String? = null,
    @SerializedName("recorded_at") val recordedAt: String
)

data class GpsTrailResponse(
    val gpsTrail: List<GpsLogItem> = emptyList()
)

data class PaymentGatewayProviderStatus(
    val configured: Boolean,
    val mode: String,
    val requiredEnvVars: List<String> = emptyList()
)

data class GatewayConfigResponse(
    val chapa: PaymentGatewayProviderStatus,
    val telebirr: PaymentGatewayProviderStatus,
    @SerializedName("bank_transfer") val bankTransfer: PaymentGatewayProviderStatus
)

data class PaymentRecordDto(
    val id: String,
    @SerializedName("order_id") val orderId: String,
    @SerializedName("amount_etb") val amountEtb: Double,
    val provider: String,
    @SerializedName("provider_tx_ref") val providerTxRef: String,
    @SerializedName("checkout_url") val checkoutUrl: String? = null,
    @SerializedName("gateway_mode") val gatewayMode: String? = null,
    @SerializedName("gateway_raw_status") val gatewayRawStatus: String? = null,
    val status: String
)

data class InitiatePaymentResponse(
    val payment: PaymentRecordDto,
    val checkoutUrl: String? = null,
    val gatewayMode: String? = null
)

data class GatewayVerificationDetail(
    val verified: Boolean,
    val gatewayStatus: String
)

data class VerifyGatewayResponse(
    val payment: PaymentRecordDto,
    val verification: GatewayVerificationDetail
)

data class CargoListResponse(val cargo: List<CargoRequest>)
data class CargoDetailResponse(val cargo: CargoRequest, val bids: List<DriverBid>, val order: TransportOrder?)
data class OrdersListResponse(val orders: List<TransportOrder>)
data class OrderSingleResponse(val order: TransportOrder)

data class LoginRequest(val email: String, val password: String)
data class RefreshRequest(val refreshToken: String)
data class RegisterRequest(
    val email: String,
    val phone: String,
    val password: String,
    val fullName: String,
    val role: String,
    val preferredLang: String = "en",
    val companyName: String? = null,
    val city: String = "Addis Ababa",
    val region: String = "Addis Ababa",
    val licenseNumber: String? = null,
    val plateNumber: String? = null,
    val vehicleType: String? = null,
    val makeModel: String? = null,
    val capacityTons: Double? = null
)

data class CreateCargoRequest(
    val title: String,
    val cargoType: String,
    val weightTons: Double,
    val originCity: String,
    val originRegion: String? = null,
    val destinationCity: String,
    val destinationRegion: String? = null,
    val pickupDate: String,
    val deliveryDeadline: String,
    val budgetEtb: Double,
    val description: String
)

data class SubmitBidRequest(
    val cargoId: String,
    val vehicleId: String,
    val proposedPriceEtb: Double,
    val estimatedHours: Int,
    val message: String
)

data class GpsPingRequest(
    val orderId: String,
    val lat: Double,
    val lng: Double,
    val speedKmh: Double,
    val headingDeg: Double,
    val locationLabel: String,
    val accuracyMeters: Double? = null,
    val batteryPct: Int? = null,
    val source: String = "device_gps",
    val isOfflineQueued: Boolean = false,
    val recordedAt: String? = null
)

data class GpsPingBatchRequest(
    val pings: List<GpsPingRequest>
)

data class GpsBatchResponse(
    val syncedCount: Int
)

data class DeliveryConfirmRequest(
    val receiverName: String,
    val deliveryNotes: String
)

data class InitiatePaymentRequest(
    val orderId: String,
    val provider: String, // "chapa" | "telebirr" | "bank_transfer"
    val bankAccountRef: String? = null,
    val providerTxRef: String? = null,
    val receiptNote: String = "Android mobile checkout"
)
