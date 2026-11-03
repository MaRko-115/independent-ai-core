package ai.independent.core.runtime

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class RuntimePolicyTest {
    private val healthyDevice = DeviceSnapshot(
        availableRamMb = 4096,
        freeStorageMb = 8192,
        batteryPercent = 80,
        isCharging = false,
        thermalLevel = ThermalLevel.NONE
    )

    @Test
    fun localReadsRemainAvailableOfflineAndUnderLowBattery() {
        val lowBattery = healthyDevice.copy(batteryPercent = 5)
        val result = RuntimePolicy.evaluate(LocalTask.READ_LOCAL_DATA, lowBattery)
        assertTrue(result.allowed)
    }

    @Test
    fun indexingIsBlockedWhenThermalPressureIsSevere() {
        val hotDevice = healthyDevice.copy(thermalLevel = ThermalLevel.SEVERE)
        val result = RuntimePolicy.evaluate(LocalTask.LIGHT_INDEXING, hotDevice)
        assertFalse(result.allowed)
        assertEquals("thermal_pressure", result.reason)
    }

    @Test
    fun inferenceIsBlockedUntilDeviceBenchmarkPasses() {
        val result = RuntimePolicy.evaluate(
            LocalTask.MODEL_INFERENCE,
            healthyDevice,
            modelBenchmarkPassed = false
        )
        assertFalse(result.allowed)
        assertEquals("device_model_benchmark_required", result.reason)
    }

    @Test
    fun inferenceCanPassOnlyAfterBenchmarkAndResourceChecks() {
        val result = RuntimePolicy.evaluate(
            LocalTask.MODEL_INFERENCE,
            healthyDevice,
            modelBenchmarkPassed = true
        )
        assertTrue(result.allowed)
    }
}
