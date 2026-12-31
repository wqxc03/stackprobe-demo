import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { apiRequest, getCookiePair } from "./helpers";

const SESSION_COOKIE = "stackprobe_session";
const ADMIN_CODE = "local-test-admin-code";

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function uniqueEmail(prefix = "user"): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}@example.test`;
}

function registerBody(overrides: Record<string, unknown> = {}) {
  return {
    displayName: "测试用户",
    email: uniqueEmail(),
    password: "Passw0rd!2026",
    ...overrides,
  };
}

async function postJson(
  path: string,
  body: unknown,
  options: { cookie?: string; origin?: string; raw?: string; contentType?: string } = {},
) {
  const headers: Record<string, string> = {
    "content-type": options.contentType ?? "application/json",
  };
  if (options.origin) headers.origin = options.origin;
  if (options.cookie) headers.cookie = options.cookie;
  return apiRequest(
    path,
    {
      method: "POST",
      headers,
      body: options.raw ?? JSON.stringify(body),
    },
    options.cookie,
  );
}

async function register(overrides: Record<string, unknown> = {}) {
  const body = registerBody(overrides);
  const response = await postJson("/api/auth/register", body);
  return { response, body };
}

describe("POST /api/auth/register", () => {
  it("registers a user, hashes the password and creates an HttpOnly session cookie", async () => {
    const rawEmail = `  Alice-${crypto.randomUUID().slice(0, 6)}@Example.TEST  `;
    const normalizedEmail = rawEmail.trim().toLowerCase();
    const { response, body } = await register({ email: rawEmail });
    const payload = (await response.json()) as {
      user: { id: string; email: string; displayName: string; role: string; createdAt: string };
    };

    expect(response.status).toBe(201);
    expect(payload.user).toMatchObject({
      email: normalizedEmail,
      displayName: "测试用户",
      role: "user",
    });
    expect(payload.user.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(Number.isNaN(Date.parse(payload.user.createdAt))).toBe(false);

    const userRow = await env.DB.prepare("SELECT * FROM users WHERE id = ?")
      .bind(payload.user.id)
      .first<{ password_hash: string; email: string }>();
    expect(userRow?.email).toBe(normalizedEmail);
    expect(userRow?.password_hash).toMatch(/^pbkdf2_sha256\$100000\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
    expect(userRow?.password_hash).not.toContain(body.password as string);

    const setCookie = response.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(`${SESSION_COOKIE}=`);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");
    expect(setCookie).toContain("Path=/");
    expect(setCookie).toContain("Max-Age=604800");
    expect(setCookie).toContain("Secure");

    const cookie = getCookiePair(response, SESSION_COOKIE);
    expect(cookie).toBeTruthy();
    const token = cookie!.slice(SESSION_COOKIE.length + 1);
    expect(token).toMatch(/^[A-Za-z0-9_-]{40,}$/);

    const sessionRow = await env.DB.prepare("SELECT token_hash, user_id FROM sessions WHERE user_id = ?")
      .bind(payload.user.id)
      .first<{ token_hash: string; user_id: string }>();
    expect(sessionRow?.token_hash).toBe(await sha256Hex(token));
    expect(sessionRow?.token_hash).not.toBe(token);
  });

  it("rejects a duplicate email regardless of letter case with 409 EMAIL_TAKEN", async () => {
    const email = uniqueEmail("dupe");
    const first = await postJson("/api/auth/register", registerBody({ email }));
    expect(first.status).toBe(201);

    const second = await postJson(
      "/api/auth/register",
      registerBody({ email: email.toUpperCase() }),
    );
    const error = (await second.json()) as { error: { code: string; requestId: string } };
    expect(second.status).toBe(409);
    expect(error.error.code).toBe("EMAIL_TAKEN");
    expect(error.error.requestId).toBeTruthy();
  });

  it("returns field-level validation errors for weak passwords and bad emails", async () => {
    const weak = await postJson(
      "/api/auth/register",
      registerBody({ password: "short1", email: "not-an-email" }),
    );
    const error = (await weak.json()) as {
      error: { code: string; details: { fields: Record<string, string> } };
    };
    expect(weak.status).toBe(400);
    expect(error.error.code).toBe("VALIDATION_ERROR");
    expect(error.error.details.fields.password).toBeTypeOf("string");
    expect(error.error.details.fields.email).toBeTypeOf("string");

    const malformed = await postJson("/api/auth/register", {}, { raw: "{broken", contentType: "application/json" });
    expect(malformed.status).toBe(400);
    expect(((await malformed.json()) as { error: { code: string } }).error.code).toBe("INVALID_JSON");

    const wrongType = await postJson("/api/auth/register", {}, { raw: "hello", contentType: "text/plain" });
    expect(wrongType.status).toBe(400);
    expect(((await wrongType.json()) as { error: { code: string } }).error.code).toBe("UNSUPPORTED_CONTENT_TYPE");
  });

  it("ignores a client-supplied role but promotes a valid admin invite code", async () => {
    const attempted = await register({ role: "admin", adminInviteCode: "wrong-code" });
    // A wrong non-empty invite code fails closed instead of silently registering a normal user.
    expect(attempted.response.status).toBe(403);
    expect(((await attempted.response.json()) as { error: { code: string } }).error.code).toBe("INVALID_INVITE_CODE");

    const normal = await register({ role: "admin" });
    expect(normal.response.status).toBe(201);
    expect(((await normal.response.json()) as { user: { role: string } }).user.role).toBe("user");

    const admin = await register({ adminInviteCode: ADMIN_CODE });
    expect(admin.response.status).toBe(201);
    expect(((await admin.response.json()) as { user: { role: string } }).user.role).toBe("admin");
  });

  it("blocks cross-origin unsafe requests when the Origin header does not match", async () => {
    const response = await postJson("/api/auth/register", registerBody(), {
      origin: "https://evil.example",
    });
    const payload = (await response.json()) as { error: { code: string } };
    expect(response.status).toBe(403);
    expect(payload.error.code).toBe("CSRF_ORIGIN_MISMATCH");

    const sameOrigin = await postJson("/api/auth/register", registerBody(), {
      origin: "https://example.test",
    });
    expect(sameOrigin.status).toBe(201);
  });
});

describe("session lifecycle", () => {
  it("supports login, me, logout and rejects a logged-out cookie", async () => {
    const email = uniqueEmail("login");
    const password = "An0therPass!2026";
    const registered = await register({ email, password });
    expect(registered.response.status).toBe(201);

    const anonymousMe = await apiRequest("/api/auth/me");
    expect(anonymousMe.status).toBe(200);
    expect(await anonymousMe.json()).toEqual({ user: null });

    const wrongPassword = await postJson("/api/auth/login", { email, password: "WrongPass0!" });
    expect(wrongPassword.status).toBe(401);
    expect(((await wrongPassword.json()) as { error: { code: string } }).error.code).toBe(
      "INVALID_CREDENTIALS",
    );

    const unknownEmail = await postJson("/api/auth/login", {
      email: uniqueEmail("nobody"),
      password,
    });
    expect(unknownEmail.status).toBe(401);
    expect(((await unknownEmail.json()) as { error: { code: string } }).error.code).toBe(
      "INVALID_CREDENTIALS",
    );

    const login = await postJson("/api/auth/login", { email: email.toUpperCase(), password });
    expect(login.status).toBe(200);
    const cookie = getCookiePair(login, SESSION_COOKIE);
    expect(cookie).toBeTruthy();
    const loggedIn = (await login.json()) as { user: { id: string; email: string } };
    expect(loggedIn.user.email).toBe(email);

    const me = await apiRequest("/api/auth/me", { headers: { cookie: cookie! } });
    const meBody = (await me.json()) as { user: { id: string; email: string; role: string } };
    expect(me.status).toBe(200);
    expect(meBody.user).toMatchObject({ id: loggedIn.user.id, email, role: "user" });
    expect(JSON.stringify(meBody)).not.toContain("password");

    const forged = await apiRequest("/api/auth/me", {
      headers: { cookie: `${SESSION_COOKIE}=not-a-real-token` },
    });
    expect(await forged.json()).toEqual({ user: null });

    const logout = await postJson("/api/auth/logout", {}, { cookie: cookie! });
    expect(logout.status).toBe(204);
    expect(logout.headers.get("set-cookie")).toContain("Max-Age=0");

    const afterLogout = await apiRequest("/api/auth/me", { headers: { cookie: cookie! } });
    expect(await afterLogout.json()).toEqual({ user: null });

    const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM sessions WHERE token_hash = ?")
      .bind(await sha256Hex(cookie!.slice(SESSION_COOKIE.length + 1)))
      .first<{ n: number }>();
    expect(count?.n).toBe(0);
  });
});
