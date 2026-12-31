import type { AppBindings } from "../types";

export type StorageMode = "full" | "degraded";

/**
 * R2 is usable only when a binding exists and the deployment has not explicitly
 * disabled storage. Setting STORAGE_MODE=degraded always disables file APIs, even
 * if a bucket binding is accidentally left attached.
 */
export function getStorageMode(
  env: Pick<AppBindings, "FILES" | "STORAGE_MODE">,
): StorageMode {
  if (env.STORAGE_MODE === "degraded" || !env.FILES) {
    return "degraded";
  }
  return "full";
}
