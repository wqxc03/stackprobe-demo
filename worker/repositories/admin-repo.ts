import type { PublicUser, UserRole } from "../types";
import { toPublicUser, type UserRow } from "./users-repo";

export interface AdminTotals {
  users: number;
  admins: number;
  notes: number;
  files: number;
  storageBytes: number;
}

interface AdminTotalsRow {
  users: number;
  admins: number;
  notes: number;
  files: number;
  storage_bytes: number;
}

export async function getAdminTotals(db: D1Database): Promise<AdminTotals> {
  const row = await db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM users) AS users,
         (SELECT COUNT(*) FROM users WHERE role = 'admin') AS admins,
         (SELECT COUNT(*) FROM notes) AS notes,
         (SELECT COUNT(*) FROM uploads) AS files,
         (SELECT COALESCE(SUM(size), 0) FROM uploads) AS storage_bytes`,
    )
    .first<AdminTotalsRow>();
  return {
    users: Number(row?.users ?? 0),
    admins: Number(row?.admins ?? 0),
    notes: Number(row?.notes ?? 0),
    files: Number(row?.files ?? 0),
    storageBytes: Number(row?.storage_bytes ?? 0),
  };
}

interface RecentUserRow {
  id: string;
  email: string;
  display_name: string;
  role: UserRole;
  created_at: string;
}

export async function listRecentUsers(
  db: D1Database,
  limit = 8,
): Promise<PublicUser[]> {
  const result = await db
    .prepare(
      `SELECT id, email, display_name, role, created_at
       FROM users
       ORDER BY created_at DESC, id DESC
       LIMIT ?`,
    )
    .bind(limit)
    .all<RecentUserRow>();
  return result.results.map((row) =>
    toPublicUser({ ...row, password_hash: "" } satisfies UserRow),
  );
}
