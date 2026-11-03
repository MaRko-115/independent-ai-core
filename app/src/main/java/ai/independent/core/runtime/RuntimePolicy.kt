package ai.independent.core.runtime

enum class ThermalLevel {
    NONE, LIGHT, MODERATE, SEVERE, CRITICAL, EMERGENCY, SHUTDOWN
}

enum class LocalTask {
    READ_LOCAL_DATA,
    LIGHT_INDEXING,
    MODEL_INFERENCE
}

data class DeviceSnapshot(
    val availableRamMb: Long,
    val freeStorageMb: Long,
    val batteryPercent: Int,
    val isCharging: Boolean,
    val thermalLevel: ThermalLevel
)

data class RuntimeDecision(
    val allowed: Boolean,
    val reason: String
)

object RuntimePolicy {
    fun evaluate(
        task: LocalTask,
        device: DeviceSnapshot,
        modelBenchmarkPassed: Boolean = false
    ): RuntimeDecision {
        if (device.thermalLevel >= ThermalLevel.SEVERE) {
            return RuntimeDecision(false, "thermal_pressure")
        }

        if (task == LocalTask.READ_LOCAL_DATA) {
            return RuntimeDecision(true, "local_read_allowed")
        }

        val minimumRam = if (task == LocalTask.MODEL_INFERENCE) 2048L else 512L
        val minimumStorage = if (task == LocalTask.MODEL_INFERENCE) 2048L else 256L
        val minimumBattery = if (task == LocalTask.MODEL_INFERENCE) 40 else 20

        if (device.availableRamMb < minimumRam) {
            return RuntimeDecision(false, "insufficient_available_ram")
        }
        if (device.freeStorageMb < minimumStorage) {
            return RuntimeDecision(false, "insufficient_free_storage")
        }
        if (!device.isCharging && device.batteryPercent < minimumBattery) {
            return RuntimeDecision(false, "battery_below_threshold")
        }
        if (task == LocalTask.MODEL_INFERENCE && !modelBenchmarkPassed) {
            return RuntimeDecision(false, "device_model_benchmark_required")
        }
        if (task == LocalTask.MODEL_INFERENCE &&
            device.thermalLevel != ThermalLevel.NONE &&
            device.thermalLevel != ThermalLevel.LIGHT
        ) {
            return RuntimeDecision(false, "thermal_headroom_required")
        }

        return RuntimeDecision(true, "resource_checks_passed")
    }
}
