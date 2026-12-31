import type { HealthResponse } from "../types/api";
import { api } from "./http";

export function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return api.get("/api/health", signal);
}
