package et.noc.logistics.data.remote

import et.noc.logistics.BuildConfig
import et.noc.logistics.data.model.*
import okhttp3.*
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import retrofit2.http.*
import java.util.concurrent.TimeUnit

interface NocApiService {
    @POST("auth/login")
    suspend fun login(@Body body: LoginRequest): AuthResponse

    @POST("auth/register")
    suspend fun register(@Body body: RegisterRequest): AuthResponse

    @POST("auth/refresh")
    fun refreshSync(@Body body: RefreshRequest): retrofit2.Call<AuthResponse>

    @GET("hubs")
    suspend fun getHubs(): HubsResponse

    @GET("cargo")
    suspend fun listCargo(
        @Query("status") status: String? = null,
        @Query("region") region: String? = null
    ): CargoListResponse

    @GET("cargo/{id}")
    suspend fun getCargoDetail(@Path("id") id: String): CargoDetailResponse

    @POST("cargo")
    suspend fun createCargo(@Body body: CreateCargoRequest): Map<String, Any>

    @POST("cargo/{cargoId}/accept")
    suspend fun acceptCargoDirect(
        @Path("cargoId") cargoId: String,
        @Body body: Map<String, String>
    ): OrderSingleResponse

    @POST("bids")
    suspend fun submitBid(@Body body: SubmitBidRequest): Map<String, Any>

    @POST("bids/{bidId}/accept")
    suspend fun acceptBid(@Path("bidId") bidId: String): OrderSingleResponse

    @GET("orders")
    suspend fun listOrders(): OrdersListResponse

    @POST("orders/{orderId}/pickup")
    suspend fun confirmPickup(@Path("orderId") orderId: String): OrderSingleResponse

    @POST("orders/{orderId}/deliver")
    suspend fun confirmDelivery(
        @Path("orderId") orderId: String,
        @Body body: DeliveryConfirmRequest
    ): OrderSingleResponse

    @POST("tracking/ping")
    suspend fun sendGpsPing(@Body body: GpsPingRequest): Map<String, Any>

    @POST("tracking/ping/batch")
    suspend fun sendGpsBatch(@Body body: GpsPingBatchRequest): GpsBatchResponse

    @GET("tracking/order/{orderId}")
    suspend fun getOrderGpsTrail(@Path("orderId") orderId: String): GpsTrailResponse

    @GET("payments/config")
    suspend fun getPaymentConfig(): GatewayConfigResponse

    @POST("payments/initiate")
    suspend fun initiatePayment(@Body body: InitiatePaymentRequest): InitiatePaymentResponse

    @POST("payments/{paymentId}/verify-gateway")
    suspend fun verifyGatewayPayment(@Path("paymentId") paymentId: String): VerifyGatewayResponse
}

class NocTokenStore {
    @Volatile var accessToken: String? = null
    @Volatile var refreshToken: String? = null

    fun clear() {
        accessToken = null
        refreshToken = null
    }
}

object NocNetworkClient {
    val tokenStore = NocTokenStore()

    private val authClient: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(20, TimeUnit.SECONDS)
            .addInterceptor { chain ->
                val reqBuilder = chain.request().newBuilder()
                tokenStore.accessToken?.let { token ->
                    reqBuilder.header("Authorization", "Bearer $token")
                }
                chain.proceed(reqBuilder.build())
            }
            .authenticator { _, response ->
                val currentRefresh = tokenStore.refreshToken ?: return@authenticator null
                if (response.request.header("X-Refresh-Attempted") != null) return@authenticator null
                val refreshed = refreshApi.refreshSync(RefreshRequest(currentRefresh)).execute()
                if (!refreshed.isSuccessful) {
                    tokenStore.clear()
                    return@authenticator null
                }
                val body = refreshed.body() ?: return@authenticator null
                tokenStore.accessToken = body.accessToken
                tokenStore.refreshToken = body.refreshToken
                response.request.newBuilder()
                    .header("Authorization", "Bearer ${body.accessToken}")
                    .header("X-Refresh-Attempted", "1")
                    .build()
            }
            .build()
    }

    private val refreshApi: NocApiService by lazy {
        Retrofit.Builder()
            .baseUrl(BuildConfig.NOC_API_BASE_URL)
            .addConverterFactory(GsonConverterFactory.create())
            .build()
            .create(NocApiService::class.java)
    }

    val api: NocApiService by lazy {
        Retrofit.Builder()
            .baseUrl(BuildConfig.NOC_API_BASE_URL)
            .client(authClient)
            .addConverterFactory(GsonConverterFactory.create())
            .build()
            .create(NocApiService::class.java)
    }

    fun connectRealtime(onEventJson: (String) -> Unit): WebSocket {
        val url = tokenStore.accessToken?.let {
            "${BuildConfig.NOC_WS_URL}?token=$it"
        } ?: BuildConfig.NOC_WS_URL

        val request = Request.Builder().url(url).build()
        return authClient.newWebSocket(request, object : WebSocketListener() {
            override fun onMessage(webSocket: WebSocket, text: String) {
                onEventJson(text)
            }
        })
    }

    fun parseApiError(error: Throwable): String {
        if (error is retrofit2.HttpException) {
            val raw = error.response()?.errorBody()?.string()
            if (!raw.isNullOrBlank()) {
                return try {
                    val json = org.json.JSONObject(raw)
                    val msg = json.optString("error", "Request failed (${error.code()})")
                    val missing = json.optJSONArray("missingEnvVars")
                    if (missing != null && missing.length() > 0) {
                        val vars = (0 until missing.length()).joinToString(", ") { missing.getString(it) }
                        "$msg Missing: $vars"
                    } else {
                        msg
                    }
                } catch (_: Exception) {
                    "Request failed (${error.code()})"
                }
            }
        }
        return error.message ?: "Network error"
    }
}
