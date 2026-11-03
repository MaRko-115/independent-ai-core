package ai.independent.core

/**
 * User-adjustable dashboard preferences. Network access remains unavailable until a
 * transport adapter is implemented and explicitly wired to these settings.
 */
data class DashboardSettings(
    val onlineModeEnabled: Boolean = false,
    val sessionBudgetMiB: Int = DEFAULT_SESSION_BUDGET_MIB
) {
    fun withSessionBudget(value: Int): DashboardSettings =
        copy(sessionBudgetMiB = value.coerceIn(MIN_SESSION_BUDGET_MIB, MAX_SESSION_BUDGET_MIB))

    val sessionBudgetBytes: Long
        get() = sessionBudgetMiB.toLong() * MEBIBYTE

    companion object {
        const val MIN_SESSION_BUDGET_MIB = 1
        const val DEFAULT_SESSION_BUDGET_MIB = 5
        const val MAX_SESSION_BUDGET_MIB = 20
        const val MEBIBYTE = 1024L * 1024L
    }
}
