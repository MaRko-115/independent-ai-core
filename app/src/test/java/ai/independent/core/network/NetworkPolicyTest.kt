package ai.independent.core.network

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class NetworkPolicyTest {
    private fun request(
        purpose: NetworkPurpose = NetworkPurpose.WEB_SEARCH,
        connected: Boolean = true,
        metered: Boolean = false,
        online: Boolean = true,
        userInitiated: Boolean = true,
        cellularApproval: Boolean = false,
        dataSaver: Boolean = false,
        bytes: Long = 32_000L,
        remaining: Long = NetworkPolicy.DEFAULT_SESSION_BUDGET_BYTES
    ) = NetworkRequest(
        purpose = purpose,
        connected = connected,
        metered = metered,
        onlineModeEnabled = online,
        userInitiated = userInitiated,
        cellularApprovedForThisRequest = cellularApproval,
        dataSaverEnabled = dataSaver,
        estimatedTotalBytes = bytes,
        remainingSessionBudgetBytes = remaining
    )

    @Test
    fun offlineModeBlocksEveryNetworkRequest() {
        val result = NetworkPolicy.evaluate(request(online = false))
        assertFalse(result.allowed)
        assertEquals("online_mode_disabled", result.reason)
    }

    @Test
    fun meteredNetworkRequiresApprovalForEachRequest() {
        val result = NetworkPolicy.evaluate(request(metered = true))
        assertFalse(result.allowed)
        assertEquals("metered_network_requires_per_request_approval", result.reason)
    }

    @Test
    fun approvedMeteredRequestCanPassWithinBudget() {
        val result = NetworkPolicy.evaluate(
            request(metered = true, cellularApproval = true)
        )
        assertTrue(result.allowed)
    }

    @Test
    fun dataSaverStillBlocksMeteredTraffic() {
        val result = NetworkPolicy.evaluate(
            request(metered = true, cellularApproval = true, dataSaver = true)
        )
        assertFalse(result.allowed)
        assertEquals("data_saver_blocks_metered_network", result.reason)
    }

    @Test
    fun backgroundRequestsAreAlwaysBlocked() {
        val result = NetworkPolicy.evaluate(request(userInitiated = false))
        assertFalse(result.allowed)
        assertEquals("background_network_blocked", result.reason)
    }

    @Test
    fun modelDownloadsNeedSeparateExplicitFlow() {
        val result = NetworkPolicy.evaluate(request(purpose = NetworkPurpose.MODEL_DOWNLOAD))
        assertFalse(result.allowed)
        assertEquals("model_download_requires_separate_explicit_flow", result.reason)
    }

    @Test
    fun requestsCannotExceedSingleRequestLimit() {
        val result = NetworkPolicy.evaluate(
            request(bytes = NetworkPolicy.MAX_BYTES_PER_REQUEST + 1)
        )
        assertFalse(result.allowed)
        assertEquals("request_exceeds_single_request_limit", result.reason)
    }

    @Test
    fun requestsCannotExceedRemainingSessionBudget() {
        val result = NetworkPolicy.evaluate(request(bytes = 20_000, remaining = 10_000))
        assertFalse(result.allowed)
        assertEquals("session_data_budget_exhausted", result.reason)
    }

    @Test
    fun smallUserInitiatedWifiRequestIsAllowed() {
        assertTrue(NetworkPolicy.evaluate(request()).allowed)
    }
}
