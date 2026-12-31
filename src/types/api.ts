export type UserRole = "user" | "admin";

export interface User {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  createdAt: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  displayName: string;
  email: string;
  password: string;
  adminInviteCode?: string;
}

export interface Note {
  id: string;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateNotePayload {
  title: string;
  content: string;
}

export type UpdateNotePayload = Partial<CreateNotePayload>;

export interface UploadLimits {
  maxUploadBytes: number;
  maxFilesPerUser: number;
  maxStoragePerUserBytes: number;
}

export interface FileRecord {
  id: string;
  name: string;
  contentType: string;
  size: number;
  createdAt: string;
}

export interface HealthResponse {
  status: "ok" | "degraded";
  mode: "full" | "degraded";
  service: string;
  runtime: string;
  environment: string;
  timestamp: string;
  requestId: string;
  checks: {
    database: "ok" | "error";
    storage: "ok" | "error" | "disabled";
  };
  limits: UploadLimits;
}

export interface AdminOverview {
  totals: {
    users: number;
    admins: number;
    notes: number;
    files: number;
    storageBytes: number;
  };
  recentUsers: User[];
  generatedAt: string;
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    requestId: string;
    details?: {
      fields?: Record<string, string>;
    } & Record<string, unknown>;
  };
}
