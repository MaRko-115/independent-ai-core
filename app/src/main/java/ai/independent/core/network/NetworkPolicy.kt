package ai.independent.core.network

enum class NetworkPurpose {
    WEB_SEARCH,
    REMOTE_INFERENCE,
    MODEL_DOWNLOAD,
    BACKGROUND_SYNC,
    TELEMETRY
}

data class NetworkRequest(
    val purpose: NetworkPurpose,
    val connected: Boolean,
    val metered: Boolean,
    val onlineModeEnabled: Boolean,
    val userInitiated: Boolean,
    val cellularApprovedForThisRequest: Boolean = false,
    val dataSaverEnabled: Boolean = false,
    val estimatedTotalBytes: Long,
    val remainingSessionBudgetBytes: Long
)

data class NetworkDecision(
    val allowed: Boolean,
    val reason: String
)

/**
 * Conservative gate for optional network features.
 *
 * This policy does not open sockets or grant INTERNET permission. Network adapters must
 * call it before every request and enforce the returned byte ceilings at transport level.
 */
object NetworkPolicy {
    const val MAX_BYTES_PER_REQUEST: Long = 1L * 1024L * 1024L
    const val DEFAULT_SESSION_BUDGET_BYTES: Long = 5L * 1024L * 1024L

    fun evaluate(request: NetworkRequest): NetworkDecision {
        if (!request.connected) return NetworkDecision(false, "no_network")
        if (!request.onlineModeEnabled) return NetworkDecision(false, "online_mode_disabled")
        if (!request.userInitiated) return NetworkDecision(false, "background_network_blocked")

        when (request.purpose) {
            NetworkPurpose.MODEL_DOWNLOAD ->
                return NetworkDecision(false, "model_download_requires_separate_explicit_flow")
            NetworkPurpose.BACKGROUND_SYNC ->
                return NetworkDecision(false, "background_sync_disabled")
            NetworkPurpose.TELEMETRY ->
                return NetworkDecision(false, "telemetry_upload_disabled")
            NetworkPurpose.WEB_SEARCH,
            NetworkPurpose.REMOTE_INFERENCE -> Unit
        }

        if (request.metered && request.dataSaverEnabled) {
            return NetworkDecision(false, "data_saver_blocks_metered_network")
        }
        if (request.metered && !request.cellularApprovedForThisRequest) {
            return NetworkDecision(false, "metered_network_requires_per_request_approval")
        }
        if (request.estimatedTotalBytes <= 0L) {
            return NetworkDecision(false, "invalid_byte_estimate")
        }
        if (request.estimatedTotalBytes > MAX_BYTES_PER_REQUEST) {
            return NetworkDecision(false, "request_exceeds_single_request_limit")
        }
        if (request.remainingSessionBudgetBytes < request.estimatedTotalBytes) {
            return NetworkDecision(false, "session_data_budget_exhausted")
        }

        return NetworkDecision(true, "user_initiated_request_within_budget")
    }
}
