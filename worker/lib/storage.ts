import type { AppBindings } from "../types";

export type StorageMode = "full" | "degraded";

/**
 * STORAGE_MODE=degraded deliberately publishes a demonstration without file
 * features, even if a bucket binding is accidentally left attached.
 *
 * Every other configuration is treated as full mode: a missing FILES binding in
 * full mode is a misconfiguration/outage, not a silent reason to look "degraded
 * but healthy". In full mode health then reports storage=error with HTTP 503 and
 * authenticated file routes return 503 STORAGE_UNAVAILABLE.
 */
export function getStorageMode(
  env: Pick<AppBindings, "FILES" | "STORAGE_MODE">,
): StorageMode {
  if (env.STORAGE_MODE === undefined || env.STORAGE_MODE === "full") {
    return "full";
  }
  return "degraded";
}
