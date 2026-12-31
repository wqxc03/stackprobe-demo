import type { AdminOverview } from "../types/api";
import { api } from "./http";

export function fetchAdminOverview(): Promise<AdminOverview> {
  return api.get("/api/admin/overview");
}
