import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { createApp } from "../../worker/app";
import type { AppBindings } from "../../worker/types";
import { authedRequest, createTestAccount } from "./fixtures";
import { getCookiePair } from "./helpers";

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x2a, 0x2a]);

function bindingsWith(overrides: Record<string, unknown>): AppBindings {
  return {
    DB: env.DB,
    ENVIRONMENT: "production",
    MAX_UPLOAD_BYTES: "2097152",
    MAX_FILES_PER_USER: "20",
    MAX_STORAGE_PER_USER_BYTES: "26214400",
    ADMIN_INVITE_CODE: "resilience-test-code",
    ...overrides,
  } as unknown as AppBindings;
}

function jsonRequest(
  path: string,
  method: string,
  body: unknown,
  cookie: string,
): RequestInit {
  return {
    method,
    headers: { "content-type": "application/json", cookie, origin: "https://example.test" },
    body: JSON.stringify(body),
  };
}

function compareAndUpload(): { form: FormData; png: Uint8Array } {
  const form = new FormData();
  form.append("file", new File([PNG_BYTES], "resilience.png", { type: "image/png" }));
  return { form, png: PNG_BYTES };
}

async function registerDirectly(
  app: ReturnType<typeof createApp>,
  bindings: AppBindings,
  emailPrefix: string,
): Promise<{ cookie: string; email: string }> {
  const email = `${emailPrefix}-${crypto.randomUUID().slice(0, 8)}@example.test`;
  const response = await app.request(
    "https://example.test/api/auth/register",
    {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://example.test" },
      body: JSON.stringify({
        displayName: "韧性测试用户",
        email,
        password: "Passw0rd!2026",
      }),
    },
    bindings,
  );
  expect(response.status).toBe(201);
  const cookie = getCookiePair(response, "stackprobe_session");
  expect(cookie).toBeTruthy();
  return { cookie: cookie!, email };
}

describe("full-mode storage configuration and R2 outage resilience", () => {
  it("reports a missing FILES binding in full mode as a 503 storage error instead of healthy degraded mode, while blocking files and keeping notes", async () => {
    const app = createApp();
    const bindingsWithoutR2 = bindingsWith({});
    expect("FILES" in bindingsWithoutR2).toBe(false);

    for (const storageMode of [undefined, "full"]) {
      const bindings =
        storageMode === undefined
          ? bindingsWithoutR2
          : bindingsWith({ STORAGE_MODE: storageMode });
      const health = await app.request("https://example.test/api/health", undefined, bindings);
      const healthText = await health.text();
      expect(health.status).toBe(503);
      expect(JSON.parse(healthText)).toMatchObject({
        status: "degraded",
        mode: "full",
        checks: { database: "ok", storage: "error" },
      });
      expect(healthText).not.toMatch(/FILES|TypeError|stackprobe-demo-files|internal secret detail/);
    }

    const account = await registerDirectly(app, bindingsWithoutR2, "missing-r2");
    const anonymousList = await app.request("https://example.test/api/files", undefined, bindingsWithoutR2);
    expect(anonymousList.status).toBe(401);

    const uploadsBefore = await env.DB.prepare("SELECT COUNT(*) AS n FROM uploads").first<{ n: number }>();
    const { form } = compareAndUpload();

    const list = await app.request(
      "https://example.test/api/files",
      { headers: { cookie: account.cookie } },
      bindingsWithoutR2,
    );
    expect(list.status).toBe(503);
    expect(await list.json()).toMatchObject({ error: { code: "STORAGE_UNAVAILABLE" } });

    const upload = await app.request(
      "https://example.test/api/files",
      { method: "POST", body: form, headers: { cookie: account.cookie, origin: "https://example.test" } },
      bindingsWithoutR2,
    );
    expect(upload.status).toBe(503);
    const uploadText = await upload.text();
    expect(JSON.parse(uploadText)).toMatchObject({ error: { code: "STORAGE_UNAVAILABLE" } });
    expect(uploadText).not.toMatch(/FILES|TypeError|internal secret detail/);

    for (const init of [
      { headers: { cookie: account.cookie } },
      { method: "DELETE", headers: { cookie: account.cookie, origin: "https://example.test" } },
    ] as RequestInit[]) {
      const response = await app.request("https://example.test/api/files/any-id?download=1", init, bindingsWithoutR2);
      expect(response.status).toBe(503);
      expect(await response.json()).toMatchObject({ error: { code: "STORAGE_UNAVAILABLE" } });
    }

    const uploadsAfter = await env.DB.prepare("SELECT COUNT(*) AS n FROM uploads").first<{ n: number }>();
    expect(uploadsAfter?.n).toBe(uploadsBefore?.n);

    const createNote = await app.request(
      "https://example.test/api/notes",
      jsonRequest("/api/notes", "POST", { title: "缺少 R2 时仍能写笔记", content: "D1 正常工作" }, account.cookie),
      bindingsWithoutR2,
    );
    expect(createNote.status).toBe(201);
    const notes = await app.request(
      "https://example.test/api/notes",
      { headers: { cookie: account.cookie } },
      bindingsWithoutR2,
    );
    expect(notes.status).toBe(200);
    expect((await notes.json()) as { notes: unknown[] }).toMatchObject({
      notes: [{ title: "缺少 R2 时仍能写笔记" }],
    });
  });

  it("maps R2 outages to structured 503 responses without leaking internals or leaving orphan rows, while D1 metadata listing remains readable", async () => {
    const app = createApp();
    const account = await createTestAccount("user", "r2-outage");
    const upload = new FormData();
    upload.append("file", new File([PNG_BYTES], "existing.png", { type: "image/png" }));
    const created = await authedRequest("/api/files", account.cookie, { method: "POST", body: upload });
    expect(created.status).toBe(201);
    const file = ((await created.json()) as { file: { id: string } }).file;
    const row = await env.DB.prepare("SELECT object_key FROM uploads WHERE id = ?")
      .bind(file.id)
      .first<{ object_key: string }>();
    expect(row?.object_key).toBeTruthy();
    const countBefore = await env.DB.prepare("SELECT COUNT(*) AS n FROM uploads WHERE owner_id = ?")
      .bind(account.id)
      .first<{ n: number }>();

    const internalMessage = "R2_DOWN internal secret detail";
    const failingR2 = {
      head: async () => {
        throw new Error(internalMessage);
      },
      put: async () => {
        throw new Error(internalMessage);
      },
      get: async () => {
        throw new Error(internalMessage);
      },
      delete: async () => {
        throw new Error(internalMessage);
      },
    } as unknown as R2Bucket;
    const bindings = bindingsWith({ FILES: failingR2 });

    const health = await app.request("https://example.test/api/health", undefined, bindings);
    const healthText = await health.text();
    expect(health.status).toBe(503);
    expect(JSON.parse(healthText)).toMatchObject({
      status: "degraded",
      mode: "full",
      checks: { database: "ok", storage: "error" },
    });
    expect(healthText).not.toContain(internalMessage);
    expect(healthText).not.toMatch(/TypeError|R2_DOWN|internal secret detail/);

    const list = await app.request(
      "https://example.test/api/files",
      { headers: { cookie: account.cookie } },
      bindings,
    );
    expect(list.status).toBe(200);
    expect(((await list.json()) as { files: Array<{ id: string }> }).files.map((item) => item.id)).toContain(file.id);

    const failedUpload = new FormData();
    failedUpload.append("file", new File([PNG_BYTES], "new.png", { type: "image/png" }));
    const uploadResponse = await app.request(
      "https://example.test/api/files",
      { method: "POST", body: failedUpload, headers: { cookie: account.cookie, origin: "https://example.test" } },
      bindings,
    );
    expect(uploadResponse.status).toBe(503);
    const uploadText = await uploadResponse.text();
    expect(JSON.parse(uploadText)).toMatchObject({ error: { code: "STORAGE_UNAVAILABLE" } });
    expect(uploadText).not.toContain(internalMessage);
    expect(uploadText).not.toMatch(/R2_DOWN|TypeError|internal secret detail/);
    const countAfterUpload = await env.DB.prepare("SELECT COUNT(*) AS n FROM uploads WHERE owner_id = ?")
      .bind(account.id)
      .first<{ n: number }>();
    expect(countAfterUpload?.n).toBe(countBefore?.n);

    for (const init of [
      { headers: { cookie: account.cookie } },
      { headers: { cookie: account.cookie }, method: "DELETE", body: undefined },
    ] as RequestInit[]) {
      const response = await app.request(
        `https://example.test/api/files/${file.id}${init.method === "DELETE" ? "" : "?download=1"}`,
        { ...init, headers: { ...(init.headers as Record<string, string>), origin: "https://example.test" } },
        bindings,
      );
      expect(response.status).toBe(503);
      const text = await response.text();
      expect(JSON.parse(text)).toMatchObject({ error: { code: "STORAGE_UNAVAILABLE" } });
      expect(text).not.toContain(internalMessage);
      expect(text).not.toMatch(/R2_DOWN|TypeError|internal secret detail/);
    }

    const rowStillThere = await env.DB.prepare("SELECT id FROM uploads WHERE id = ?").bind(file.id).first();
    expect(rowStillThere).not.toBeNull();
    expect(await env.FILES.get(row!.object_key)).not.toBeNull();
    expect(await env.FILES.head(row!.object_key)).not.toBeNull();
  });
});
