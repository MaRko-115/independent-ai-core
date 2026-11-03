package ai.independent.core

import android.content.Context

/** Small local-only preference store; no account, cloud sync, or network access. */
class DashboardPreferences(context: Context) {
    private val preferences = context.applicationContext.getSharedPreferences(
        "independent_ai_dashboard",
        Context.MODE_PRIVATE
    )

    fun load(): DashboardSettings = DashboardSettings(
        onlineModeEnabled = preferences.getBoolean(KEY_ONLINE_MODE, false),
        sessionBudgetMiB = preferences.getInt(
            KEY_SESSION_BUDGET_MIB,
            DashboardSettings.DEFAULT_SESSION_BUDGET_MIB
        ).coerceIn(
            DashboardSettings.MIN_SESSION_BUDGET_MIB,
            DashboardSettings.MAX_SESSION_BUDGET_MIB
        )
    )

    fun save(settings: DashboardSettings) {
        preferences.edit()
            .putBoolean(KEY_ONLINE_MODE, settings.onlineModeEnabled)
            .putInt(
                KEY_SESSION_BUDGET_MIB,
                settings.sessionBudgetMiB.coerceIn(
                    DashboardSettings.MIN_SESSION_BUDGET_MIB,
                    DashboardSettings.MAX_SESSION_BUDGET_MIB
                )
            )
            .apply()
    }

    private companion object {
        const val KEY_ONLINE_MODE = "online_mode_enabled"
        const val KEY_SESSION_BUDGET_MIB = "session_budget_mib"
    }
}
