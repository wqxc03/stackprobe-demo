import type { UserRole } from "../types";

export interface SessionRow {
  id: string;
  user_id: string;
  token_hash: string;
  created_at: string;
  expires_at: string;
}

export interface SessionUserRow {
  session_id: string;
  expires_at: string;
  id: string;
  email: string;
  display_name: string;
  role: UserRole;
  created_at: string;
}

export async function insertSession(db: D1Database, session: SessionRow): Promise<void> {
  await db
    .prepare(
      "INSERT INTO sessions (id, user_id, token_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?)",
    )
    .bind(
      session.id,
      session.user_id,
      session.token_hash,
      session.created_at,
      session.expires_at,
    )
    .run();
}

export async function findUserBySessionTokenHash(
  db: D1Database,
  tokenHash: string,
  now: string,
): Promise<SessionUserRow | null> {
  return db
    .prepare(
      `SELECT s.id AS session_id, s.expires_at, u.id, u.email, u.display_name, u.role, u.created_at
       FROM sessions s
       INNER JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?
       LIMIT 1`,
    )
    .bind(tokenHash, now)
    .first<SessionUserRow>();
}

export async function deleteSessionByTokenHash(
  db: D1Database,
  tokenHash: string,
): Promise<void> {
  await db.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
}

export async function deleteExpiredSessions(db: D1Database, now: string): Promise<void> {
  await db.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(now).run();
}
