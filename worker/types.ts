import type { ContentfulStatusCode } from "hono/utils/http-status";

export type UserRole = "user" | "admin";

export interface PublicUser {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  createdAt: string;
}

export interface SessionUser extends PublicUser {
  sessionId: string;
}

export interface AppBindings {
  DB: D1Database;
  FILES: R2Bucket;
  ENVIRONMENT?: string;
  MAX_UPLOAD_BYTES?: string;
  MAX_FILES_PER_USER?: string;
  MAX_STORAGE_PER_USER_BYTES?: string;
  ADMIN_INVITE_CODE?: string;
  STORAGE_MODE?: string;
}

export interface AppVariables {
  requestId: string;
  user: SessionUser | null;
}

export interface AppEnv {
  Bindings: AppBindings;
  Variables: AppVariables;
}

export interface ErrorPayload {
  error: {
    code: string;
    message: string;
    requestId: string;
    details?: unknown;
  };
}

export type ErrorStatus = ContentfulStatusCode;
