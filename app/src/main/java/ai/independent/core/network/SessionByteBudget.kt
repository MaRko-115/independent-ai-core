package ai.independent.core.network

/**
 * Accounts actual bytes reported by a future transport adapter.
 *
 * This class does not perform network I/O. The adapter must call [Lease.recordBytes]
 * for every sent and received byte chunk and abort immediately when it returns false.
 * Only one lease may be active at a time, preventing concurrent requests from
 * independently consuming the same remaining session allowance.
 */
class SessionByteBudget(
    private val sessionLimitBytes: Long = NetworkPolicy.DEFAULT_SESSION_BUDGET_BYTES,
    private val perRequestLimitBytes: Long = NetworkPolicy.MAX_BYTES_PER_REQUEST
) {
    private var committedBytes: Long = 0L
    private var activeLease: Lease? = null

    init {
        require(sessionLimitBytes >= 0L) { "sessionLimitBytes must be non-negative" }
        require(perRequestLimitBytes > 0L) { "perRequestLimitBytes must be positive" }
    }

    @Synchronized
    fun beginRequest(): Lease? {
        if (activeLease != null) return null
        val remaining = sessionLimitBytes - committedBytes
        if (remaining <= 0L) return null

        val allowance = minOf(perRequestLimitBytes, remaining)
        return Lease(this, allowance).also { activeLease = it }
    }

    @Synchronized
    fun usedBytes(): Long = committedBytes

    @Synchronized
    fun remainingBytes(): Long = sessionLimitBytes - committedBytes

    private fun record(lease: Lease, bytes: Long): Boolean {
        synchronized(this) {
            if (activeLease !== lease || lease.closed || lease.exceeded || bytes < 0L) {
                return false
            }
            if (bytes > lease.allowanceBytes - lease.recordedBytes) {
                lease.exceeded = true
                return false
            }
            lease.recordedBytes += bytes
            return true
        }
    }

    private fun finish(lease: Lease) {
        synchronized(this) {
            if (activeLease === lease) {
                committedBytes += lease.recordedBytes
                activeLease = null
                lease.closed = true
            }
        }
    }

    class Lease internal constructor(
        private val owner: SessionByteBudget,
        internal val allowanceBytes: Long
    ) : AutoCloseable {
        internal var recordedBytes: Long = 0L
        internal var exceeded: Boolean = false
        internal var closed: Boolean = false

        val bytesRecorded: Long
            get() = synchronized(owner) { recordedBytes }

        /** Returns false when this chunk would exceed the request or session allowance. */
        fun recordBytes(bytes: Long): Boolean = owner.record(this, bytes)

        override fun close() {
            owner.finish(this)
        }
    }
}
