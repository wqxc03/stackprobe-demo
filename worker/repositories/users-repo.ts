import type { PublicUser, UserRole } from "../types";

export interface UserRow {
  id: string;
  email: string;
  display_name: string;
  password_hash: string;
  role: UserRole;
  created_at: string;
}

export function toPublicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    createdAt: row.created_at,
  };
}

export async function findUserByEmail(
  db: D1Database,
  email: string,
): Promise<UserRow | null> {
  return db
    .prepare(
      "SELECT id, email, display_name, password_hash, role, created_at FROM users WHERE email = ? LIMIT 1",
    )
    .bind(email)
    .first<UserRow>();
}

export async function insertUser(db: D1Database, user: UserRow): Promise<void> {
  await db
    .prepare(
      "INSERT INTO users (id, email, display_name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(
      user.id,
      user.email,
      user.display_name,
      user.password_hash,
      user.role,
      user.created_at,
    )
    .run();
}

export function isUniqueEmailViolation(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return (
    message.includes("UNIQUE constraint failed") &&
    (message.includes("users.email") || message.includes("users_email"))
  );
}
