package ai.independent.core.network

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SessionByteBudgetTest {
    @Test
    fun enforcesPerRequestLimitUsingMeasuredBytes() {
        val budget = SessionByteBudget(sessionLimitBytes = 3L * 1024L * 1024L)
        val lease = budget.beginRequest()!!
        assertTrue(lease.recordBytes(NetworkPolicy.MAX_BYTES_PER_REQUEST))
        assertFalse(lease.recordBytes(1L))
        lease.close()
        assertEquals(NetworkPolicy.MAX_BYTES_PER_REQUEST, budget.usedBytes())
    }

    @Test
    fun accumulatesActualUsageAcrossRequests() {
        val budget = SessionByteBudget(sessionLimitBytes = 100L, perRequestLimitBytes = 60L)
        val first = budget.beginRequest()!!
        assertTrue(first.recordBytes(45L))
        first.close()

        val second = budget.beginRequest()!!
        assertEquals(55L, second.allowanceBytes)
        assertTrue(second.recordBytes(55L))
        second.close()

        assertEquals(100L, budget.usedBytes())
        assertEquals(0L, budget.remainingBytes())
        assertNull(budget.beginRequest())
    }

    @Test
    fun allowsOnlyOneActiveRequestLease() {
        val budget = SessionByteBudget()
        val first = budget.beginRequest()
        assertNotNull(first)
        assertNull(budget.beginRequest())
        first!!.close()
        assertNotNull(budget.beginRequest())
    }

    @Test
    fun closingUnusedLeaseDoesNotConsumeBudget() {
        val budget = SessionByteBudget(sessionLimitBytes = 100L, perRequestLimitBytes = 50L)
        val lease = budget.beginRequest()!!
        assertTrue(lease.recordBytes(12L))
        lease.close()
        assertEquals(12L, budget.usedBytes())
        assertEquals(88L, budget.remainingBytes())
    }

    @Test
    fun rejectsNegativeByteCounts() {
        val lease = SessionByteBudget().beginRequest()!!
        assertFalse(lease.recordBytes(-1L))
        lease.close()
    }
}
