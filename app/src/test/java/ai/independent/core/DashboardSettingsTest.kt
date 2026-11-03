package ai.independent.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test

class DashboardSettingsTest {
    @Test
    fun defaultsToOfflineWithFiveMebibyteBudget() {
        val settings = DashboardSettings()
        assertFalse(settings.onlineModeEnabled)
        assertEquals(5, settings.sessionBudgetMiB)
        assertEquals(5L * 1024L * 1024L, settings.sessionBudgetBytes)
    }

    @Test
    fun budgetIsClampedToSupportedRange() {
        assertEquals(1, DashboardSettings().withSessionBudget(-4).sessionBudgetMiB)
        assertEquals(20, DashboardSettings().withSessionBudget(99).sessionBudgetMiB)
    }
}
