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
        thermalLevel = ThermalLevel.NONE,
        batteryTemperatureCelsius = 30.0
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
    fun inferenceIsBlockedWhenThermalTelemetryIsUnavailable() {
        val unknownThermal = healthyDevice.copy(thermalLevel = ThermalLevel.UNKNOWN)
        val result = RuntimePolicy.evaluate(
            LocalTask.MODEL_INFERENCE,
            unknownThermal,
            modelBenchmarkPassed = true
        )
        assertFalse(result.allowed)
        assertEquals("thermal_status_unavailable", result.reason)
    }

    @Test
    fun heavyTasksAreBlockedWhenBatteryTemperatureIsHigh() {
        val hotBattery = healthyDevice.copy(batteryTemperatureCelsius = 42.0)
        val result = RuntimePolicy.evaluate(LocalTask.LIGHT_INDEXING, hotBattery)
        assertFalse(result.allowed)
        assertEquals("battery_temperature_high", result.reason)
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

    @Test
    fun inferenceIsBlockedBelowMemoryAndStorageThresholds() {
        val constrainedDevice = healthyDevice.copy(
            availableRamMb = 2047,
            freeStorageMb = 2047
        )
        val result = RuntimePolicy.evaluate(
            LocalTask.MODEL_INFERENCE,
            constrainedDevice,
            modelBenchmarkPassed = true
        )
        assertFalse(result.allowed)
        assertEquals("insufficient_available_ram", result.reason)
    }
}
