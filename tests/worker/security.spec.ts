import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getCookiePair } from "./helpers";
import {
  authedRequest,
  createTestAccount,
  jsonRequest,
  SESSION_COOKIE,
  TEST_ADMIN_CODE,
} from "./fixtures";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("session expiry and log hygiene", () => {
  it("treats an expired server-side session as anonymous even if the cookie is still sent", async () => {
    const account = await createTestAccount("user", "expired-session");
    await env.DB.prepare("UPDATE sessions SET expires_at = ? WHERE user_id = ?")
      .bind("2000-01-01T00:00:00.000Z", account.id)
      .run();

    const notes = await authedRequest("/api/notes", account.cookie);
    expect(notes.status).toBe(401);
    expect(((await notes.json()) as { error: { code: string } }).error.code).toBe("UNAUTHORIZED");

    const files = await authedRequest("/api/files", account.cookie);
    expect(files.status).toBe(401);

    const me = await authedRequest("/api/auth/me", account.cookie);
    expect(me.status).toBe(200);
    expect(await me.json()).toEqual({ user: null });
  });

  it("logs request metadata without passwords, session tokens or secret values", async () => {
    const account = await createTestAccount("user", "log-hygiene");
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    const badPassword = "DefinitelyWrongSecret-9876";
    const failedLogin = await jsonRequest("/api/auth/login", "POST", {
      email: account.email,
      password: badPassword,
    });
    expect(failedLogin.status).toBe(401);

    const login = await jsonRequest("/api/auth/login", "POST", {
      email: account.email,
      password: account.password,
    });
    expect(login.status).toBe(200);
    const freshCookie = getCookiePair(login, SESSION_COOKIE);
    expect(freshCookie).toBeTruthy();
    const freshToken = freshCookie!.slice(SESSION_COOKIE.length + 1);

    const me = await authedRequest("/api/auth/me", freshCookie!);
    expect(me.status).toBe(200);

    const output = [...logSpy.mock.calls, ...warnSpy.mock.calls]
      .map((call) => call.map(String).join(" "))
      .join("\n");
    expect(output).toContain("http_request");
    expect(output).not.toContain(account.password);
    expect(output).not.toContain(badPassword);
    expect(output).not.toContain(freshToken);
    expect(output).not.toContain(SESSION_COOKIE);
    expect(output).not.toContain(TEST_ADMIN_CODE);
    expect(output).not.toContain("pbkdf2_sha256");
  });
});
