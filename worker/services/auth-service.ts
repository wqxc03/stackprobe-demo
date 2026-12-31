import type { AppBindings, PublicUser, SessionUser, UserRole } from "../types";
import { AppError, conflict } from "../lib/errors";
import {
  constantTimeEqualStrings,
  DUMMY_PASSWORD_HASH,
  generateSessionToken,
  hashPassword,
  sha256Hex,
  verifyPassword,
} from "../lib/crypto";
import { SESSION_TTL_SECONDS } from "../lib/session-cookie";
import {
  findUserByEmail,
  insertUser,
  isUniqueEmailViolation,
  toPublicUser,
  type UserRow,
} from "../repositories/users-repo";
import {
  deleteExpiredSessions,
  deleteSessionByTokenHash,
  findUserBySessionTokenHash,
  insertSession,
} from "../repositories/sessions-repo";

export interface RegisterInput {
  displayName: string;
  email: string;
  password: string;
  adminInviteCode?: string | undefined;
}

export interface LoginInput {
  email: string;
  password: string;
}

function resolveRole(env: AppBindings, inviteCode?: string): UserRole {
  if (!inviteCode) {
    return "user";
  }

  const expected = env.ADMIN_INVITE_CODE;
  if (!expected || !constantTimeEqualStrings(inviteCode, expected)) {
    throw new AppError(403, "INVALID_INVITE_CODE", "管理员邀请码无效");
  }
  return "admin";
}

async function issueSession(env: AppBindings, userId: string): Promise<string> {
  const token = generateSessionToken();
  const now = new Date();
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_SECONDS * 1000).toISOString();
  const tokenHash = await sha256Hex(token);

  await insertSession(env.DB, {
    id: crypto.randomUUID(),
    user_id: userId,
    token_hash: tokenHash,
    created_at: createdAt,
    expires_at: expiresAt,
  });
  return token;
}

export async function registerUser(
  env: AppBindings,
  input: RegisterInput,
): Promise<{ user: PublicUser; token: string }> {
  const role = resolveRole(env, input.adminInviteCode);
  const email = input.email.trim().toLowerCase();
  const displayName = input.displayName.trim();
  const passwordHash = await hashPassword(input.password);

  const row: UserRow = {
    id: crypto.randomUUID(),
    email,
    display_name: displayName,
    password_hash: passwordHash,
    role,
    created_at: new Date().toISOString(),
  };

  try {
    await insertUser(env.DB, row);
  } catch (error) {
    if (isUniqueEmailViolation(error)) {
      throw conflict("EMAIL_TAKEN", "该邮箱已注册，请直接登录");
    }
    throw error;
  }

  const token = await issueSession(env, row.id);
  return { user: toPublicUser(row), token };
}

export async function loginUser(
  env: AppBindings,
  input: LoginInput,
): Promise<{ user: PublicUser; token: string }> {
  const email = input.email.trim().toLowerCase();
  const row = await findUserByEmail(env.DB, email);
  const candidateHash = row?.password_hash ?? DUMMY_PASSWORD_HASH;
  const passwordMatches = await verifyPassword(input.password, candidateHash);

  if (!row || !passwordMatches) {
    throw new AppError(401, "INVALID_CREDENTIALS", "邮箱或密码不正确");
  }

  const token = await issueSession(env, row.id);
  return { user: toPublicUser(row), token };
}

export async function authenticateToken(
  env: AppBindings,
  token: string | null,
): Promise<SessionUser | null> {
  if (!token) {
    return null;
  }
  const now = new Date().toISOString();
  const tokenHash = await sha256Hex(token);
  const row = await findUserBySessionTokenHash(env.DB, tokenHash, now);
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    createdAt: row.created_at,
    sessionId: row.session_id,
  };
}

export async function revokeSession(env: AppBindings, token: string | null): Promise<void> {
  if (!token) {
    return;
  }
  const tokenHash = await sha256Hex(token);
  await deleteSessionByTokenHash(env.DB, tokenHash);
}

export async function cleanupExpiredSessions(env: AppBindings): Promise<void> {
  await deleteExpiredSessions(env.DB, new Date().toISOString());
}
