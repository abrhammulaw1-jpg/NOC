package et.noc.logistics

import et.noc.logistics.data.model.EthiopiaLocations
import et.noc.logistics.data.model.GpsPingRequest
import et.noc.logistics.data.model.InitiatePaymentRequest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class NocLocationAndModelsTest {
    @Test
    fun ethiopiaLocationsContainsAll14RegionsAnd86Cities() {
        assertEquals(14, EthiopiaLocations.regions.size)
        assertEquals(86, EthiopiaLocations.allCities.size)
        assertTrue(EthiopiaLocations.citiesForRegion("Oromia").any { it.city == "Modjo" })
        assertTrue(EthiopiaLocations.citiesForRegion("Sidama").any { it.city == "Hawassa" })
        assertTrue(EthiopiaLocations.citiesForRegion("Tigray").any { it.city == "Mekelle" })
    }

    @Test
    fun gpsPingAndPaymentModelsHaveValidDefaults() {
        val ping = GpsPingRequest(
            orderId = "ord-1001",
            lat = 8.9833,
            lng = 40.1667,
            speedKmh = 64.5,
            headingDeg = 72.0,
            locationLabel = "Awash Highway Checkpoint",
            accuracyMeters = 12.0,
            batteryPct = 88
        )
        assertEquals("device_gps", ping.source)
        assertFalse(ping.isOfflineQueued)
        assertEquals(88, ping.batteryPct)

        val payment = InitiatePaymentRequest(orderId = "ord-1001", provider = "chapa")
        assertEquals("Android mobile checkout", payment.receiptNote)
    }
}
