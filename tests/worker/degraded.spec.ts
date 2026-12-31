import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { createApp } from "../../worker/app";
import type { AppBindings } from "../../worker/types";
import { getCookiePair } from "./helpers";

function degradedBindings(withR2 = false): AppBindings {
  return {
    DB: env.DB,
    ...(withR2 ? { FILES: env.FILES } : {}),
    ENVIRONMENT: "production",
    STORAGE_MODE: "degraded",
    MAX_UPLOAD_BYTES: "2097152",
    MAX_FILES_PER_USER: "20",
    MAX_STORAGE_PER_USER_BYTES: "26214400",
    ADMIN_INVITE_CODE: "degraded-test-admin-code",
  } as unknown as AppBindings;
}

describe("degraded deployment mode (no R2 subscription)", () => {
  it("reports HTTP 200, mode=degraded, D1 ok and storage disabled", async () => {
    const app = createApp();
    const response = await app.request("https://example.test/api/health", undefined, degradedBindings());
    const body = (await response.json()) as {
      status: string;
      mode: string;
      checks: { database: string; storage: string };
      limits: { maxUploadBytes: number };
    };

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      status: "degraded",
      mode: "degraded",
      checks: { database: "ok", storage: "disabled" },
      limits: { maxUploadBytes: 2097152 },
    });
  });

  it("keeps file APIs disabled even when an R2 binding is present but mode is degraded", async () => {
    const app = createApp();
    const bindings = degradedBindings(true);
    const health = await app.request("https://example.test/api/health", undefined, bindings);
    expect(await health.json()).toMatchObject({
      status: "degraded",
      mode: "degraded",
      checks: { database: "ok", storage: "disabled" },
    });

    const email = `degraded-${crypto.randomUUID().slice(0, 8)}@example.test`;
    const register = await app.request(
      "https://example.test/api/auth/register",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          displayName: "降级验证员",
          email,
          password: "Passw0rd!2026",
        }),
      },
      bindings,
    );
    expect(register.status).toBe(201);
    const cookie = getCookiePair(register, "stackprobe_session");
    expect(cookie).toBeTruthy();

    const anonymousFiles = await app.request("https://example.test/api/files", undefined, bindings);
    expect(anonymousFiles.status).toBe(401);

    const anonymousUpload = await app.request(
      "https://example.test/api/files",
      {
        method: "POST",
        body: new FormData(),
      },
      bindings,
    );
    expect(anonymousUpload.status).toBe(401);

    const list = await app.request(
      "https://example.test/api/files",
      { headers: { cookie: cookie! } },
      bindings,
    );
    expect(list.status).toBe(503);
    expect(await list.json()).toMatchObject({
      error: { code: "STORAGE_UNAVAILABLE" },
    });

    const form = new FormData();
    form.append("file", new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], "a.png", { type: "image/png" }));
    const upload = await app.request(
      "https://example.test/api/files",
      { method: "POST", body: form, headers: { cookie: cookie! } },
      bindings,
    );
    expect(upload.status).toBe(503);
    expect(await upload.json()).toMatchObject({ error: { code: "STORAGE_UNAVAILABLE" } });

    const remove = await app.request(
      "https://example.test/api/files/not-a-real-file",
      { method: "DELETE", headers: { cookie: cookie! } },
      bindings,
    );
    expect(remove.status).toBe(503);

    const download = await app.request(
      "https://example.test/api/files/not-a-real-file?download=1",
      { headers: { cookie: cookie! } },
      bindings,
    );
    expect(download.status).toBe(503);
    expect(await download.json()).toMatchObject({ error: { code: "STORAGE_UNAVAILABLE" } });

    // Auth and D1-backed notes keep working while files are disabled.
    const createNote = await app.request(
      "https://example.test/api/notes",
      {
        method: "POST",
        headers: { "content-type": "application/json", cookie: cookie! },
        body: JSON.stringify({ title: "降级模式仍可写笔记", content: "数据落在 D1，不依赖 R2。" }),
      },
      bindings,
    );
    expect(createNote.status).toBe(201);

    const notes = await app.request(
      "https://example.test/api/notes",
      { headers: { cookie: cookie! } },
      bindings,
    );
    expect(notes.status).toBe(200);
    const notesBody = (await notes.json()) as { notes: Array<{ title: string }> };
    expect(notesBody.notes.map((note) => note.title)).toContain("降级模式仍可写笔记");

    const uploads = await env.DB.prepare("SELECT COUNT(*) AS n FROM uploads").first<{ n: number }>();
    expect(uploads?.n).toBe(0);
  });
});
