import type { PublicUser } from "../types";
import { getAdminTotals, listRecentUsers, type AdminTotals } from "../repositories/admin-repo";

export interface AdminOverview {
  totals: AdminTotals;
  recentUsers: PublicUser[];
  generatedAt: string;
}

export async function getAdminOverview(db: D1Database): Promise<AdminOverview> {
  const [totals, recentUsers] = await Promise.all([
    getAdminTotals(db),
    listRecentUsers(db, 8),
  ]);
  return {
    totals,
    recentUsers,
    generatedAt: new Date().toISOString(),
  };
}
