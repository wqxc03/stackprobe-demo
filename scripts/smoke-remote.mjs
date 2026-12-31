import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const baseUrl = (process.env.BASE_URL || "").replace(/\/+$/, "");
if (!baseUrl) {
  throw new Error("BASE_URL is required, for example BASE_URL=https://stackprobe-demo.<subdomain>.workers.dev");
}
const adminInviteCode = process.env.ADMIN_INVITE_CODE;
if (!adminInviteCode) {
  throw new Error("ADMIN_INVITE_CODE is required in the environment for the admin RBAC checks. It is never written to the result file.");
}

const outputPath = path.resolve(
  root,
  process.env.SMOKE_RESULT_PATH || "docs/evidence/remote/remote-smoke-result.json",
);
fs.mkdirSync(path.dirname(outputPath), { recursive: true });
// Vite's local dev server does not apply the production `public/_headers` file.
// Set EXPECT_ASSET_HEADERS=0 only for diagnostics against `npm run dev`; remote
// smoke runs always assert the production static-asset headers.
const expectAssetHeaders = process.env.EXPECT_ASSET_HEADERS !== "0";

const pngFixture = fs.readFileSync(path.join(root, "tests/fixtures/stackprobe-sample.png"));
const pdfFixture = fs.readFileSync(path.join(root, "tests/fixtures/stackprobe-sample.pdf"));
const runId = `${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 5)}`;
const accounts = {
  a: { email: `smoke-a-${runId}@example.test`, password: `Sm0ke!A-${runId}`, name: "远程冒烟甲" },
  b: { email: `smoke-b-${runId}@example.test`, password: `Sm0ke!B-${runId}`, name: "远程冒烟乙" },
  admin: { email: `smoke-admin-${runId}@example.test`, password: `Adm1n#-${runId}`, name: "远程冒烟管理员" },
};

const report = {
  startedAt: new Date().toISOString(),
  baseUrl,
  node: process.version,
  checks: [],
  health: null,
  ok: false,
};

const SESSION_COOKIE = "stackprobe_session";

function setCookiesFrom(response) {
  if (typeof response.headers.getSetCookie === "function") {
    return response.headers.getSetCookie();
  }
  const raw = response.headers.get("set-cookie") ?? "";
  return raw ? [raw] : [];
}

function sessionCookieFrom(response) {
  for (const value of setCookiesFrom(response)) {
    const pair = value.split(";", 1)[0]?.trim() ?? "";
    if (pair.startsWith(`${SESSION_COOKIE}=`) && pair.length > SESSION_COOKIE.length + 1) {
      return pair;
    }
  }
  return null;
}

function cookieFlags(response) {
  return setCookiesFrom(response).join("\n");
}

async function request(pathname, options = {}) {
  const headers = new Headers(options.headers ?? {});
  if (options.cookie) headers.set("cookie", options.cookie);
  let body;
  if (options.formData) {
    body = options.formData;
  } else if (options.rawBody !== undefined) {
    body = options.rawBody;
  } else if (options.body !== undefined) {
    headers.set("content-type", "application/json");
    body = JSON.stringify(options.body);
  }
  return fetch(`${baseUrl}${pathname}`, {
    method: options.method ?? "GET",
    headers,
    body,
    redirect: "manual",
    signal: AbortSignal.timeout(30_000),
  });
}

async function readJson(response) {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    return { _raw: text };
  }
}

function jsonRequest(pathname, method, body, cookie, options = {}) {
  return request(pathname, {
    method,
    body,
    cookie,
    headers: { origin: options.origin ?? baseUrl },
  });
}

function uploadForm(bytes, name, type) {
  const form = new FormData();
  form.append("file", new File([bytes], name, { type }));
  return form;
}

async function register(account, extra = {}, options = {}) {
  const response = await jsonRequest(
    "/api/auth/register",
    "POST",
    {
      displayName: account.name,
      email: account.email,
      password: account.password,
      ...extra,
    },
    undefined,
    options,
  );
  return response;
}

let failed = false;
try {
  const step = async (name, fn) => {
    const started = Date.now();
    try {
      const details = (await fn()) ?? {};
      report.checks.push({ name, ok: true, durationMs: Date.now() - started, ...details });
      console.log(`PASS  ${name}`);
    } catch (error) {
      report.checks.push({
        name,
        ok: false,
        durationMs: Date.now() - started,
        error: error instanceof Error ? error.message : String(error),
      });
      console.error(`FAIL  ${name}: ${error instanceof Error ? error.message : error}`);
      throw error;
    }
  };

  let degraded = false;
  let cookieA = "";
  let cookieB = "";
  let cookieAdmin = "";
  let noteId = "";
  const updatedTitle = `远程冒烟笔记（已更新）${runId}`;
  const updatedContent = `由公网冒烟脚本写入并回读。\nrun=${runId}`;

  await step("GET /api/health：真实 Workers Runtime 与模式检查", async () => {
    const response = await request("/api/health");
    const body = await readJson(response);
    assert.equal(response.status, 200);
    assert.equal(body.service, "stackprobe-api");
    assert.equal(body.runtime, "Cloudflare-Workers");
    assert.equal(body.checks.database, "ok");
    assert.ok(body.mode === "full" || body.mode === "degraded", `unexpected mode: ${body.mode}`);
    degraded = body.mode === "degraded";
    if (degraded) {
      assert.equal(body.status, "degraded");
      assert.equal(body.checks.storage, "disabled");
      assert.equal(body.environment, "production");
    } else {
      assert.equal(body.status, "ok");
      assert.equal(body.checks.storage, "ok");
    }
    report.health = {
      status: body.status,
      mode: body.mode,
      runtime: body.runtime,
      environment: body.environment,
      checks: body.checks,
      limits: body.limits,
      timestamp: body.timestamp,
    };
    return { httpStatus: response.status, mode: body.mode, checks: body.checks };
  });

  await step("匿名访问受保护 API：notes / files / admin 全部 401 JSON", async () => {
    for (const [pathname, method] of [
      ["/api/notes", "GET"],
      ["/api/files", "GET"],
      ["/api/admin/overview", "GET"],
      ["/api/notes", "POST"],
    ]) {
      const response = await request(pathname, {
        method,
        ...(method === "POST" ? { body: { title: "x", content: "y" } } : {}),
      });
      assert.equal(response.status, 401, `${method} ${pathname}`);
      const body = await readJson(response);
      assert.equal(body.error.code, "UNAUTHORIZED");
      assert.equal(typeof body.error.requestId, "string");
    }
    return { protectedEndpointsChecked: 4 };
  });

  await step("注册普通用户 A：201、规范化邮箱、HttpOnly/Secure Cookie、角色不可伪造", async () => {
    const response = await register(
      { ...accounts.a, email: accounts.a.email.toUpperCase() },
      { role: "admin" },
    );
    const body = await readJson(response);
    assert.equal(response.status, 201);
    assert.equal(body.user.email, accounts.a.email);
    assert.equal(body.user.role, "user");
    assert.equal(JSON.stringify(body).includes("password"), false);
    const flags = cookieFlags(response);
    assert.ok(flags.includes(`${SESSION_COOKIE}=`));
    assert.ok(flags.includes("HttpOnly"));
    assert.ok(flags.includes("SameSite=Lax"));
    if (baseUrl.startsWith("https://")) {
      assert.ok(flags.includes("Secure"), "session cookie must be Secure on HTTPS deployments");
    }
    assert.ok(flags.includes("Path=/"));
    assert.ok(flags.includes("Max-Age=604800"));
    cookieA = sessionCookieFrom(response) ?? "";
    assert.ok(cookieA, "session cookie was not returned");
    accounts.a.id = body.user.id;
    return { httpStatus: 201, role: body.user.role };
  });

  await step("输入验证与防滥用：重复邮箱 409、弱密码 400、非法 JSON 400、跨站 Origin 403", async () => {
    const duplicate = await register({ ...accounts.a, email: accounts.a.email.toUpperCase() });
    assert.equal(duplicate.status, 409);
    assert.equal((await readJson(duplicate)).error.code, "EMAIL_TAKEN");

    const weak = await register(
      { ...accounts.a, email: `weak-${runId}@example.test`, password: "short1" },
    );
    assert.equal(weak.status, 400);
    const weakBody = await readJson(weak);
    assert.equal(weakBody.error.code, "VALIDATION_ERROR");
    assert.equal(typeof weakBody.error.details.fields.password, "string");

    const csrf = await register(
      { ...accounts.a, email: `csrf-${runId}@example.test` },
      {},
      { origin: "https://evil.example" },
    );
    assert.equal(csrf.status, 403);
    assert.equal((await readJson(csrf)).error.code, "CSRF_ORIGIN_MISMATCH");

    const invalidJson = await request("/api/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json", origin: baseUrl },
      rawBody: "{broken",
    });
    assert.equal(invalidJson.status, 400);
    assert.equal((await readJson(invalidJson)).error.code, "INVALID_JSON");

    const wrongType = await request("/api/auth/register", {
      method: "POST",
      headers: { "content-type": "text/plain", origin: baseUrl },
      rawBody: "hello",
    });
    assert.equal(wrongType.status, 400);
    assert.equal((await readJson(wrongType)).error.code, "UNSUPPORTED_CONTENT_TYPE");
    return { duplicate: 409, weakPassword: 400, csrf: 403, invalidJson: 400, wrongType: 400 };
  });

  await step("会话：/me 恢复用户；错误密码与未知邮箱统一 401；正确登录换发新 Cookie", async () => {
    const me = await request("/api/auth/me", { cookie: cookieA });
    const meBody = await readJson(me);
    assert.equal(me.status, 200);
    assert.equal(meBody.user.email, accounts.a.email);
    assert.equal(meBody.user.role, "user");
    assert.equal(JSON.stringify(meBody).includes("password"), false);

    const wrongPassword = await jsonRequest("/api/auth/login", "POST", {
      email: accounts.a.email,
      password: "Wrong-Password-1",
    });
    assert.equal(wrongPassword.status, 401);
    const wrongBody = await readJson(wrongPassword);
    assert.equal(wrongBody.error.code, "INVALID_CREDENTIALS");

    const unknownEmail = await jsonRequest("/api/auth/login", "POST", {
      email: `nobody-${runId}@example.test`,
      password: accounts.a.password,
    });
    assert.equal(unknownEmail.status, 401);
    const unknownBody = await readJson(unknownEmail);
    assert.equal(unknownBody.error.code, wrongBody.error.code);
    assert.equal(unknownBody.error.message, wrongBody.error.message);

    const login = await jsonRequest("/api/auth/login", "POST", {
      email: accounts.a.email.toUpperCase(),
      password: accounts.a.password,
    });
    assert.equal(login.status, 200);
    const freshCookie = sessionCookieFrom(login) ?? "";
    assert.ok(freshCookie && freshCookie !== cookieA);
    cookieA = freshCookie;
    return { wrongPassword: 401, unknownEmail: 401, login: 200 };
  });

  await step("D1 私有笔记：创建、列表、详情、PATCH，并在新请求中回读", async () => {
    const created = await jsonRequest(
      "/api/notes",
      "POST",
      { title: `远程冒烟笔记 ${runId}`, content: "初始内容，稍后会更新。" },
      cookieA,
    );
    const createdBody = await readJson(created);
    assert.equal(created.status, 201);
    noteId = createdBody.note.id;
    assert.ok(noteId.length > 10);

    const listed = await request("/api/notes", { cookie: cookieA });
    assert.equal(listed.status, 200);
    assert.ok((await readJson(listed)).notes.some((note) => note.id === noteId));

    const patched = await jsonRequest(
      `/api/notes/${noteId}`,
      "PATCH",
      { title: updatedTitle, content: updatedContent },
      cookieA,
    );
    assert.equal(patched.status, 200);
    const patchedBody = await readJson(patched);
    assert.equal(patchedBody.note.title, updatedTitle);
    assert.equal(patchedBody.note.content, updatedContent);
    assert.equal(patchedBody.note.createdAt, createdBody.note.createdAt);

    const readAgain = await request(`/api/notes/${noteId}`, { cookie: cookieA });
    assert.equal(readAgain.status, 200);
    assert.deepEqual((await readJson(readAgain)).note, patchedBody.note);
    return { httpStatus: 201, updated: 200 };
  });

  await step("注册普通用户 B；B 对 A 的笔记读/改/删都得到 404，A 的数据保持不变", async () => {
    const response = await register(accounts.b);
    assert.equal(response.status, 201);
    cookieB = sessionCookieFrom(response) ?? "";
    assert.ok(cookieB);

    const read = await request(`/api/notes/${noteId}`, { cookie: cookieB });
    assert.equal(read.status, 404);
    assert.equal((await readJson(read)).error.code, "NOTE_NOT_FOUND");

    const patch = await jsonRequest(
      `/api/notes/${noteId}`,
      "PATCH",
      { title: "越权修改" },
      cookieB,
    );
    assert.equal(patch.status, 404);

    const remove = await request(`/api/notes/${noteId}`, {
      method: "DELETE",
      headers: { origin: baseUrl },
      cookie: cookieB,
    });
    assert.equal(remove.status, 404);

    const bList = await request("/api/notes", { cookie: cookieB });
    assert.equal((await readJson(bList)).notes.some((note) => note.id === noteId), false);
    const aRead = await request(`/api/notes/${noteId}`, { cookie: cookieA });
    assert.equal(aRead.status, 200);
    assert.equal((await readJson(aRead)).note.title, updatedTitle);
    return { crossUserRead: 404, crossUserPatch: 404, crossUserDelete: 404 };
  });

  let uploadedFileId = "";
  await step(
    degraded
      ? "降级文件 API：登录用户 GET/POST/DELETE 全部 503 STORAGE_UNAVAILABLE，无对象写入"
      : "完整 R2 模式：PNG/PDF 上传、私有读取、跨用户 404、格式/容量/配额限制与删除",
    async () => {
      if (degraded) {
        const list = await request("/api/files", { cookie: cookieA });
        assert.equal(list.status, 503);
        const listBody = await readJson(list);
        assert.equal(listBody.error.code, "STORAGE_UNAVAILABLE");
        assert.equal(JSON.stringify(listBody).includes("stack"), false);

        const upload = await request("/api/files", {
          method: "POST",
          cookie: cookieA,
          formData: uploadForm(pngFixture, "should-not-upload.png", "image/png"),
          headers: { origin: baseUrl },
        });
        assert.equal(upload.status, 503);
        assert.equal((await readJson(upload)).error.code, "STORAGE_UNAVAILABLE");

        const anonymousList = await request("/api/files");
        assert.equal(anonymousList.status, 401);
        assert.equal((await readJson(anonymousList)).error.code, "UNAUTHORIZED");

        const remove = await request("/api/files/not-a-real-file", {
          method: "DELETE",
          cookie: cookieA,
          headers: { origin: baseUrl },
        });
        assert.equal(remove.status, 503);
        assert.equal((await readJson(remove)).error.code, "STORAGE_UNAVAILABLE");

        const health = await readJson(await request("/api/health"));
        assert.equal(health.checks.storage, "disabled");
        return { degraded: true, list: 503, upload: 503, anonymous: 401, delete: 503 };
      }

      const uploadPng = await request("/api/files", {
        method: "POST",
        cookie: cookieA,
        formData: uploadForm(pngFixture, "远程验证图片.png", "image/png"),
        headers: { origin: baseUrl },
      });
      const uploadBody = await readJson(uploadPng);
      assert.equal(uploadPng.status, 201, JSON.stringify(uploadBody));
      uploadedFileId = uploadBody.file.id;
      assert.equal(uploadBody.file.size, pngFixture.length);

      const list = await readJson(await request("/api/files", { cookie: cookieA }));
      assert.ok(list.files.some((file) => file.id === uploadedFileId));

      const download = await request(`/api/files/${uploadedFileId}`, { cookie: cookieA });
      assert.equal(download.status, 200);
      assert.equal(download.headers.get("content-type"), "image/png");
      assert.equal(download.headers.get("cache-control"), "no-store");
      assert.equal(download.headers.get("x-content-type-options"), "nosniff");
      assert.deepEqual(Buffer.from(await download.arrayBuffer()), pngFixture);

      const outsiderRead = await request(`/api/files/${uploadedFileId}`, { cookie: cookieB });
      assert.equal(outsiderRead.status, 404);
      assert.equal((await readJson(outsiderRead)).error.code, "FILE_NOT_FOUND");
      const outsiderDelete = await request(`/api/files/${uploadedFileId}`, {
        method: "DELETE",
        cookie: cookieB,
        headers: { origin: baseUrl },
      });
      assert.equal(outsiderDelete.status, 404);

      for (const [label, bytes, name, type, expectedCode] of [
        ["svg", Buffer.from("<svg onload=alert(1)></svg>"), "xss.svg", "image/svg+xml", "UNSUPPORTED_FILE_TYPE"],
        ["html", Buffer.from("<script>alert(1)</script>"), "xss.html", "text/html", "UNSUPPORTED_FILE_TYPE"],
        ["fake-png", Buffer.from("<svg></svg>"), "fake.png", "image/png", "FILE_SIGNATURE_MISMATCH"],
        ["oversize", Buffer.concat([pngFixture, Buffer.alloc(2 * 1024 * 1024)]), "big.png", "image/png", "FILE_TOO_LARGE"],
      ]) {
        const response = await request("/api/files", {
          method: "POST",
          cookie: cookieA,
          formData: uploadForm(bytes, name, type),
          headers: { origin: baseUrl },
        });
        assert.equal(response.status, label === "oversize" ? 413 : 415, label);
        assert.equal((await readJson(response)).error.code, expectedCode, label);
      }

      const uploadPdf = await request("/api/files", {
        method: "POST",
        cookie: cookieA,
        formData: uploadForm(pdfFixture, "远程验证文档.pdf", "application/pdf"),
        headers: { origin: baseUrl },
      });
      assert.equal(uploadPdf.status, 201);
      const pdfId = (await readJson(uploadPdf)).file.id;

      const deleted = await request(`/api/files/${uploadedFileId}`, {
        method: "DELETE",
        cookie: cookieA,
        headers: { origin: baseUrl },
      });
      assert.equal(deleted.status, 204);
      const gone = await request(`/api/files/${uploadedFileId}`, { cookie: cookieA });
      assert.equal(gone.status, 404);
      const cleanupPdf = await request(`/api/files/${pdfId}`, {
        method: "DELETE",
        cookie: cookieA,
        headers: { origin: baseUrl },
      });
      assert.equal(cleanupPdf.status, 204);

      // Exercise the real per-user quotas against the live R2-backed Worker.
      // Every object created here is deleted again before the step returns.
      const quotaObjects = [];
      const deleteQuotaObjects = async () => {
        while (quotaObjects.length > 0) {
          const id = quotaObjects.pop();
          const response = await request(`/api/files/${id}`, {
            method: "DELETE",
            cookie: cookieA,
            headers: { origin: baseUrl },
          });
          assert.equal(response.status, 204, `quota cleanup failed for ${id}`);
        }
      };
      try {
        const tinyPng = Buffer.concat([
          Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
          Buffer.from("stackprobe-remote-quota-probe"),
        ]);
        const pngWithSize = (bytes) => {
          const buffer = Buffer.alloc(bytes);
          tinyPng.copy(buffer);
          return buffer;
        };

        // 20-file per-user count boundary: the 21st upload must be rejected with 409.
        for (let index = 0; index < 20; index += 1) {
          const response = await request("/api/files", {
            method: "POST",
            cookie: cookieA,
            formData: uploadForm(tinyPng, `remote-count-${index + 1}.png`, "image/png"),
            headers: { origin: baseUrl },
          });
          const body = await readJson(response);
          assert.equal(response.status, 201, `count boundary upload ${index + 1}: ${JSON.stringify(body)}`);
          quotaObjects.push(body.file.id);
        }
        const overCount = await request("/api/files", {
          method: "POST",
          cookie: cookieA,
          formData: uploadForm(tinyPng, "remote-count-21.png", "image/png"),
          headers: { origin: baseUrl },
        });
        assert.equal(overCount.status, 409);
        assert.equal((await readJson(overCount)).error.code, "FILE_COUNT_LIMIT");
        const countList = await readJson(await request("/api/files", { cookie: cookieA }));
        assert.equal(countList.files.length, 20);
        await deleteQuotaObjects();

        // 25 MiB per-user storage boundary: 12 * 2 MiB + 1 MiB = 25 MiB accepted;
        // the next small upload must be rejected with 413 before touching R2.
        for (let index = 0; index < 12; index += 1) {
          const response = await request("/api/files", {
            method: "POST",
            cookie: cookieA,
            formData: uploadForm(pngWithSize(2 * 1024 * 1024), `remote-storage-${index + 1}.png`, "image/png"),
            headers: { origin: baseUrl },
          });
          const body = await readJson(response);
          assert.equal(response.status, 201, `storage boundary upload ${index + 1}: ${JSON.stringify(body)}`);
          quotaObjects.push(body.file.id);
        }
        const oneMib = await request("/api/files", {
          method: "POST",
          cookie: cookieA,
          formData: uploadForm(pngWithSize(1024 * 1024), "remote-storage-13.png", "image/png"),
          headers: { origin: baseUrl },
        });
        const oneMibBody = await readJson(oneMib);
        assert.equal(oneMib.status, 201, JSON.stringify(oneMibBody));
        quotaObjects.push(oneMibBody.file.id);
        const atBoundary = await readJson(await request("/api/files", { cookie: cookieA }));
        const usedBytes = atBoundary.files.reduce((sum, file) => sum + file.size, 0);
        assert.equal(atBoundary.files.length, 13);
        assert.equal(usedBytes, 25 * 1024 * 1024);

        const overStorage = await request("/api/files", {
          method: "POST",
          cookie: cookieA,
          formData: uploadForm(tinyPng, "remote-storage-overflow.png", "image/png"),
          headers: { origin: baseUrl },
        });
        assert.equal(overStorage.status, 413);
        assert.equal((await readJson(overStorage)).error.code, "STORAGE_QUOTA_EXCEEDED");
        const afterReject = await readJson(await request("/api/files", { cookie: cookieA }));
        assert.equal(afterReject.files.length, 13);
        await deleteQuotaObjects();
        const afterCleanup = await readJson(await request("/api/files", { cookie: cookieA }));
        assert.equal(afterCleanup.files.length, 0);

        return {
          full: true,
          upload: 201,
          download: 200,
          crossUser: 404,
          quotaFileLimit: { limit: 20, used: 20, attemptStatus: 409, code: "FILE_COUNT_LIMIT", cleaned: true },
          quotaStorageLimit: { limitBytes: 25 * 1024 * 1024, usedBytes: 25 * 1024 * 1024, attemptStatus: 413, code: "STORAGE_QUOTA_EXCEEDED", cleaned: true },
          done: true,
        };
      } catch (error) {
        while (quotaObjects.length > 0) {
          const id = quotaObjects.pop();
          try {
            await request(`/api/files/${id}`, {
              method: "DELETE",
              cookie: cookieA,
              headers: { origin: baseUrl },
            });
          } catch {
            // Best-effort cleanup; the original assertion error is rethrown below.
          }
        }
        throw error;
      }
    },
  );

  await step("管理员邀请码与 RBAC：错误邀请码 403、正确邀请码 admin、管理员概览 200、普通用户 403", async () => {
    const wrong = await register(
      { ...accounts.a, email: `wrong-invite-${runId}@example.test` },
      { adminInviteCode: `${adminInviteCode}-wrong` },
    );
    assert.equal(wrong.status, 403);
    assert.equal((await readJson(wrong)).error.code, "INVALID_INVITE_CODE");

    const adminRegister = await register(accounts.admin, { adminInviteCode });
    const adminBody = await readJson(adminRegister);
    assert.equal(adminRegister.status, 201, JSON.stringify(adminBody));
    assert.equal(adminBody.user.role, "admin");
    cookieAdmin = sessionCookieFrom(adminRegister) ?? "";
    assert.ok(cookieAdmin);

    const overviewResponse = await request("/api/admin/overview", { cookie: cookieAdmin });
    assert.equal(overviewResponse.status, 200);
    const overviewText = await overviewResponse.text();
    assert.equal(/password_hash|passwordHash|password/i.test(overviewText), false);
    const overview = JSON.parse(overviewText);
    assert.ok(overview.totals.users >= 3);
    assert.ok(overview.totals.admins >= 1);
    assert.ok(overview.totals.notes >= 1);
    assert.equal(typeof overview.totals.storageBytes, "number");
    assert.ok(overview.recentUsers.some((user) => user.email === accounts.admin.email));
    assert.ok(overview.recentUsers.some((user) => user.email === accounts.a.email));
    for (const recent of overview.recentUsers) {
      assert.deepEqual(Object.keys(recent).sort(), ["createdAt", "displayName", "email", "id", "role"].sort());
    }

    const forbidden = await request("/api/admin/overview", { cookie: cookieA });
    assert.equal(forbidden.status, 403);
    assert.equal((await readJson(forbidden)).error.code, "FORBIDDEN");

    if (degraded) {
      const adminFiles = await request("/api/files", { cookie: cookieAdmin });
      assert.equal(adminFiles.status, 503);
      assert.equal((await readJson(adminFiles)).error.code, "STORAGE_UNAVAILABLE");
    }
    return {
      adminRole: "admin",
      normalUserAdminApi: 403,
      totals: { users: overview.totals.users, admins: overview.totals.admins, notes: overview.totals.notes, files: overview.totals.files, storageBytes: overview.totals.storageBytes },
    };
  });

  await step("登出撤销服务端会话；旧 Cookie 失效；重新登录后 D1 笔记仍在并清理", async () => {
    const logout = await request("/api/auth/logout", {
      method: "POST",
      cookie: cookieA,
      headers: { origin: baseUrl },
    });
    assert.equal(logout.status, 204);
    assert.ok(cookieFlags(logout).includes("Max-Age=0"));

    const meAfter = await jsonRequest("/api/auth/me", "GET", undefined, cookieA);
    assert.deepEqual(await readJson(meAfter), { user: null });
    const notesAfter = await request("/api/notes", { cookie: cookieA });
    assert.equal(notesAfter.status, 401);

    const login = await jsonRequest("/api/auth/login", "POST", {
      email: accounts.a.email,
      password: accounts.a.password,
    });
    assert.equal(login.status, 200);
    cookieA = sessionCookieFrom(login) ?? "";
    const read = await request(`/api/notes/${noteId}`, { cookie: cookieA });
    assert.equal(read.status, 200);
    assert.equal((await readJson(read)).note.title, updatedTitle);

    const cleanup = await request(`/api/notes/${noteId}`, {
      method: "DELETE",
      cookie: cookieA,
      headers: { origin: baseUrl },
    });
    assert.equal(cleanup.status, 204);
    const gone = await request(`/api/notes/${noteId}`, { cookie: cookieA });
    assert.equal(gone.status, 404);
    return { logout: 204, oldSessionRejected: true, persistenceAfterLogin: true, cleanedUp: true };
  });

  await step("静态 Assets：SPA 深链返回 index.html，安全响应头存在，/api 未知路由为 JSON 404", async () => {
    const deep = await request("/notes");
    const html = await deep.text();
    assert.equal(deep.status, 200);
    assert.ok((deep.headers.get("content-type") ?? "").includes("text/html"));
    assert.ok(html.includes('<div id="app"></div>'));
    if (expectAssetHeaders) {
      assert.ok((deep.headers.get("content-security-policy") ?? "").includes("default-src 'self'"));
      assert.equal(deep.headers.get("x-content-type-options"), "nosniff");
      assert.equal(deep.headers.get("x-frame-options"), "DENY");
    }

    const unknown = await request("/api/does-not-exist-anywhere");
    assert.equal(unknown.status, 404);
    const unknownBody = await readJson(unknown);
    assert.equal(unknownBody.error.code, "NOT_FOUND");
    assert.equal(unknown.headers.get("x-content-type-options"), "nosniff");
    return { spaDeepLink: 200, apiUnknown: 404, staticCspChecked: expectAssetHeaders };
  });

  report.healthAfter = {
    status: (await readJson(await request("/api/health"))).status,
  };
  report.ok = true;
  console.log(`\nRemote smoke passed: ${report.checks.length} checks against ${baseUrl} (mode=${degraded ? "degraded" : "full"})`);
} catch (error) {
  failed = true;
  report.fatal = error instanceof Error ? error.message : String(error);
  console.error(report.fatal);
} finally {
  report.finishedAt = new Date().toISOString();
  fs.writeFileSync(outputPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
}

if (failed) process.exitCode = 1;
