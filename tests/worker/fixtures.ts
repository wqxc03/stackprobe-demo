import { expect } from "vitest";
import { apiRequest, getCookiePair } from "./helpers";

export const TEST_ADMIN_CODE = "local-test-admin-code";
export const TEST_PASSWORD = "Passw0rd!2026";
export const SESSION_COOKIE = "stackprobe_session";

export interface TestAccount {
  id: string;
  email: string;
  displayName: string;
  role: "user" | "admin";
  cookie: string;
  password: string;
}

export async function createTestAccount(
  role: "user" | "admin" = "user",
  prefix: string = role,
): Promise<TestAccount> {
  const email = `${prefix}-${crypto.randomUUID().slice(0, 8)}@example.test`;
  const displayName = role === "admin" ? "演示管理员" : "演示用户";
  const response = await apiRequest("/api/auth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      displayName,
      email,
      password: TEST_PASSWORD,
      ...(role === "admin" ? { adminInviteCode: TEST_ADMIN_CODE } : {}),
    }),
  });
  expect(response.status).toBe(201);
  const payload = (await response.json()) as {
    user: { id: string; email: string; displayName: string; role: "user" | "admin" };
  };
  const cookie = getCookiePair(response, SESSION_COOKIE);
  expect(cookie).toBeTruthy();
  return {
    id: payload.user.id,
    email: payload.user.email,
    displayName: payload.user.displayName,
    role: payload.user.role,
    cookie: cookie!,
    password: TEST_PASSWORD,
  };
}

export function jsonRequest(
  path: string,
  method: string,
  body: unknown,
  cookie?: string,
): Promise<Response> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (cookie) headers.cookie = cookie;
  return apiRequest(path, { method, headers, body: JSON.stringify(body) });
}

export function authedRequest(
  path: string,
  cookie: string,
  init: RequestInit = {},
): Promise<Response> {
  return apiRequest(path, init, cookie);
}
