const THERMAL_LEVELS = new Set([
  "none", "light", "moderate", "severe", "critical", "emergency", "shutdown"
]);

const TASKS = new Set([
  "cache-read",
  "metadata-filter",
  "hash-verify",
  "text-extract",
  "local-index",
  "small-classification",
  "small-model-inference"
]);

function validateProfile(profile) {
  if (!profile || typeof profile !== "object" || Array.isArray(profile)) {
    throw new TypeError("A runtime device profile is required.");
  }
  const { availableMemoryMb, freeStorageMb, batteryPercent, charging, thermalStatus, networkMetered } = profile;
  if (!Number.isFinite(availableMemoryMb) || availableMemoryMb < 0 ||
      !Number.isFinite(freeStorageMb) || freeStorageMb < 0 ||
      !Number.isFinite(batteryPercent) || batteryPercent < 0 || batteryPercent > 100 ||
      typeof charging !== "boolean" || typeof networkMetered !== "boolean" ||
      !THERMAL_LEVELS.has(thermalStatus)) {
    throw new TypeError("Runtime device profile contains invalid resource values.");
  }
}

function decision(allowed, reason, retryable = false) {
  return Object.freeze({ allowed, reason, retryable });
}

/**
 * Gate a local task using live device conditions supplied by the Android client.
 * This module does not read device APIs or schedule work by itself.
 */
export function evaluateLocalTask({ task, profile, userInitiated = false } = {}) {
  if (!TASKS.has(task)) throw new TypeError("Unknown local task.");
  if (typeof userInitiated !== "boolean") throw new TypeError("userInitiated must be boolean.");
  validateProfile(profile);

  const { availableMemoryMb, freeStorageMb, batteryPercent, charging, thermalStatus } = profile;
  if (["critical", "emergency", "shutdown"].includes(thermalStatus)) {
    return decision(false, "device-thermal-critical", true);
  }

  if (task === "small-model-inference") {
    return decision(false, "model-inference-disabled-pending-device-benchmarks");
  }

  if (task === "cache-read" || task === "metadata-filter") {
    return decision(true, "low-intensity-local-task");
  }

  if (task === "hash-verify" && ["severe"].includes(thermalStatus)) {
    return decision(false, "device-thermal-severe", true);
  }

  if (["text-extract", "local-index", "small-classification"].includes(task)) {
    if (!userInitiated) return decision(false, "user-action-required");
    if (!["none", "light"].includes(thermalStatus)) {
      return decision(false, "device-thermal-elevated", true);
    }
    if (availableMemoryMb < 1024) return decision(false, "insufficient-available-memory", true);
    if (freeStorageMb < 256) return decision(false, "insufficient-free-storage", true);
    if (!charging && batteryPercent < 35) return decision(false, "battery-below-local-task-floor", true);
  }

  return decision(true, "resource-gates-passed");
}
