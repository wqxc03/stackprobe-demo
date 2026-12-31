import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const baseUrl = (process.env.BASE_URL || "http://localhost:5173").replace(/\/+$/, "");
const screenshotDir = path.resolve(
  root,
  process.env.E2E_SCREENSHOT_DIR || "docs/evidence/screenshots",
);
const resultPath = path.resolve(
  root,
  process.env.E2E_RESULT_PATH || "docs/evidence/e2e-result.json",
);
fs.mkdirSync(screenshotDir, { recursive: true });
fs.mkdirSync(path.dirname(resultPath), { recursive: true });

function readDevVars() {
  const file = path.join(root, ".dev.vars");
  if (!fs.existsSync(file)) return {};
  const entries = {};
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const index = trimmed.indexOf("=");
    if (index > 0) entries[trimmed.slice(0, index)] = trimmed.slice(index + 1);
  }
  return entries;
}

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter(Boolean);
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) {
    throw new Error("Chrome/Edge was not found. Set CHROME_PATH to a Chromium browser executable.");
  }
  return found;
}

const adminInviteCode = process.env.ADMIN_INVITE_CODE || readDevVars().ADMIN_INVITE_CODE;
if (!adminInviteCode) {
  throw new Error("ADMIN_INVITE_CODE is required in the environment or .dev.vars for the admin E2E account.");
}

const runId = `${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 5)}`;
const normalUser = {
  name: "端到端验证员",
  email: `e2e-user-${runId}@example.test`,
  password: `Aa1!${runId}`,
};
const adminUser = {
  name: "演示管理员",
  email: `e2e-admin-${runId}@example.test`,
  password: `Bb2#${runId}`,
};
const firstTitle = `端到端验证笔记 ${runId}`;
const updatedTitle = `端到端验证笔记（已更新）${runId}`;
const updatedContent = `这条笔记在真实浏览器里被创建、编辑、刷新后重新读取。\n时间戳：${runId}`;
const secondTitle = "待删除的第二条笔记";
const pngFixture = fs.readFileSync(path.join(root, "tests/fixtures/stackprobe-sample.png"));
const pdfFixture = fs.readFileSync(path.join(root, "tests/fixtures/stackprobe-sample.pdf"));

let healthProbe;
try {
  const healthResponse = await fetch(`${baseUrl}/api/health`, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(20_000),
  });
  healthProbe = { httpStatus: healthResponse.status, body: await healthResponse.json() };
} catch (error) {
  throw new Error(
    `Cannot reach ${baseUrl}/api/health before browser tests: ${error instanceof Error ? error.message : String(error)}`,
  );
}
if (healthProbe.httpStatus !== 200) {
  throw new Error(`Health endpoint returned HTTP ${healthProbe.httpStatus}; refusing to run E2E.`);
}
const degraded = healthProbe.body.mode === "degraded";

const report = {
  startedAt: new Date().toISOString(),
  baseUrl,
  targetMode: degraded ? "degraded" : "full",
  health: {
    status: healthProbe.body.status,
    mode: healthProbe.body.mode,
    environment: healthProbe.body.environment,
    runtime: healthProbe.body.runtime,
    checks: healthProbe.body.checks,
    limits: healthProbe.body.limits,
  },
  browser: findChrome(),
  checks: [],
  browserErrors: [],
  ok: false,
};

let browser;
let failed = false;
try {
  browser = await chromium.launch({
    headless: true,
    executablePath: findChrome(),
    ...(process.env.E2E_PROXY ? { proxy: { server: process.env.E2E_PROXY } } : {}),
    args: ["--disable-dev-shm-usage"],
  });

  const step = async (name, fn) => {
    const started = Date.now();
    try {
      await fn();
      report.checks.push({ name, ok: true, durationMs: Date.now() - started });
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

  const watch = (page, label) => {
    page.setDefaultTimeout(18_000);
    page.on("pageerror", (error) => {
      report.browserErrors.push(`${label} pageerror: ${error.message}`);
    });
    page.on("console", (message) => {
      if (message.type() === "error") {
        report.browserErrors.push(`${label} console.error: ${message.text()}`);
      }
    });
  };

  const checkNoHorizontalOverflow = async (page, label) => {
    const metrics = await page.evaluate(() => ({
      scrollWidth: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
      innerWidth: window.innerWidth,
    }));
    assert.ok(
      metrics.scrollWidth <= metrics.innerWidth + 1,
      `${label} overflows horizontally: scrollWidth=${metrics.scrollWidth}, viewport=${metrics.innerWidth}`,
    );
  };

  const screenshot = async (page, filename) => {
    const target = path.join(screenshotDir, filename);
    await page.waitForFunction(
      () => document.querySelectorAll('[data-testid="toast"]').length === 0,
      undefined,
      { timeout: 8_000 },
    ).catch(() => undefined);
    await page.screenshot({ path: target, fullPage: true });
  };

  const desktop = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    locale: "zh-CN",
    acceptDownloads: true,
  });
  const page = await desktop.newPage();
  watch(page, "desktop-user");

  await step("首页加载、实时健康探测与桌面布局", async () => {
    await page.goto(`${baseUrl}/`, { waitUntil: "networkidle" });
    if (degraded) {
      await page.getByText("核心在线 · R2 未开通").waitFor();
      const banner = page.getByTestId("degraded-banner");
      await banner.waitFor();
      const bannerText = await banner.innerText();
      assert.ok(bannerText.includes("降级演示") && bannerText.includes("R2 未开通"));
      assert.equal(await page.locator(".dropzone").count(), 0);
    } else {
      await page.getByText("D1 + R2 绑定正常").waitFor();
      assert.equal(await page.getByTestId("degraded-banner").count(), 0);
    }
    const hero = await page.locator("h1").innerText();
    assert.ok(hero.includes("把全栈") && hero.includes("云边上"), `unexpected hero: ${hero}`);
    assert.equal(await page.getByTestId("hero-primary").isVisible(), true);
    await checkNoHorizontalOverflow(page, "desktop home");
    await screenshot(page, "01-home-desktop.png");
  });

  await step("注册普通用户并进入笔记工作台", async () => {
    await page.getByTestId("hero-primary").click();
    await page.waitForURL((url) => url.pathname === "/register");
    await page.getByTestId("register-r2-note").waitFor();
    if (degraded) {
      const registerBody = await page.locator("body").innerText();
      assert.equal(registerBody.includes("上传的图片和 PDF 存在私有 R2 桶"), false);
      assert.equal(registerBody.includes("R2 文件经签名会话鉴权"), false);
      assert.ok(registerBody.includes("文件上传与下载暂不可用"));
      assert.ok(registerBody.includes("公网文件功能当前停用"));
    }
    await page.getByTestId("register-name").fill(normalUser.name);
    await page.getByTestId("register-email").fill(normalUser.email);
    await page.getByTestId("register-password").fill(normalUser.password);
    await page.getByTestId("register-confirm").fill(normalUser.password);
    await page.getByTestId("register-submit").click();
    await page.waitForURL((url) => url.pathname === "/notes");
    await page.getByRole("heading", { name: "笔记工作台" }).waitFor();
    await page.getByTestId("user-chip").waitFor();
    assert.ok((await page.getByTestId("user-chip").innerText()).includes("普通用户"));
  });

  let noteId = "";
  await step("在笔记工作台创建第一条笔记并写入 D1", async () => {
    await page.getByTestId("note-title-input").fill(firstTitle);
    await page.getByTestId("note-content-input").fill(`第一版内容 · ${runId}`);
    const save = page.getByTestId("note-save-btn");
    await save.waitFor();
    assert.equal(await save.isEnabled(), true, "save should be enabled for a new note");
    await save.click();
    await page.locator(".editor-head .pill").filter({ hasText: "已与 D1 同步" }).waitFor();
    const item = page.getByTestId("note-item").filter({ hasText: firstTitle });
    await item.waitFor();
    noteId = (await item.getAttribute("data-note-id")) || "";
    assert.ok(noteId.length > 10, "note id should be persisted in the list");
  });

  await step("编辑笔记、刷新页面并从 D1 重新读取", async () => {
    await page.getByTestId("note-title-input").fill(updatedTitle);
    await page.getByTestId("note-content-input").fill(updatedContent);
    await page.getByTestId("note-save-btn").click();
    await page.locator(".editor-head .pill").filter({ hasText: "已与 D1 同步" }).waitFor();
    assert.ok(
      await page.getByTestId("note-item").filter({ hasText: updatedTitle }).isVisible(),
      "updated note title should appear in the list",
    );

    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("heading", { name: "笔记工作台" }).waitFor();
    await page.waitForFunction(
      (expected) => {
        const input = document.querySelector('[data-testid="note-title-input"]');
        return input instanceof HTMLInputElement && input.value === expected;
      },
      updatedTitle,
    );
    const item = page.getByTestId("note-item").filter({ hasText: updatedTitle });
    await item.waitFor();
    assert.equal(await item.getAttribute("data-note-id"), noteId);
    assert.equal(await page.getByTestId("note-content-input").inputValue(), updatedContent);
    await screenshot(page, "03-notes-desktop.png");
  });

  await step("创建第二条笔记并通过二次确认删除", async () => {
    await page.getByTestId("new-note-btn").click();
    await page.getByTestId("note-title-input").fill(secondTitle);
    await page.getByTestId("note-content-input").fill("这条笔记稍后会被删除，用来验证 DELETE 权限与列表更新。");
    await page.getByTestId("note-save-btn").click();
    await page.getByTestId("note-item").filter({ hasText: secondTitle }).waitFor();
    assert.equal(await page.getByTestId("note-item").count(), 2);

    await page.getByTestId("note-delete-btn").click();
    await page.getByTestId("note-delete-confirm").click();
    await page.getByTestId("note-item").filter({ hasText: secondTitle }).waitFor({ state: "detached" });
    assert.equal(await page.getByTestId("note-item").count(), 1);
    await page.getByTestId("note-item").filter({ hasText: updatedTitle }).waitFor();
  });

  if (degraded) {
    await step("降级文件柜：显示 R2 未开通说明，且不渲染上传控件或文件输入", async () => {
      assert.equal(
        await page.getByRole("link", { name: "文件", exact: true }).count(),
        0,
        "degraded header must not expose an active 文件 link",
      );
      await page.goto(`${baseUrl}/files`, { waitUntil: "networkidle" });
      await page.waitForURL((url) => url.pathname === "/files");
      await page.getByRole("heading", { name: "私有文件柜" }).waitFor();
      const panel = page.getByTestId("files-degraded");
      await panel.waitFor();
      const text = await panel.innerText();
      assert.ok(text.includes("当前公网部署无法使用文件柜"));
      assert.ok(text.includes("503 STORAGE_UNAVAILABLE"));
      assert.equal(await page.getByTestId("file-input").count(), 0);
      assert.equal(await page.getByTestId("file-pick-btn").count(), 0);
      assert.equal(await page.locator(".dropzone").count(), 0);
      await checkNoHorizontalOverflow(page, "desktop degraded files");
      await screenshot(page, "04-files-desktop.png");
    });

    await step("降级文件 API：匿名 401；已登录 GET/POST/DELETE 均为 503 STORAGE_UNAVAILABLE", async () => {
      const probe = await (await fetch(`${baseUrl}/api/health`)).json();
      assert.equal(probe.mode, "degraded");
      assert.equal(probe.status, "degraded");
      assert.deepEqual(probe.checks, { database: "ok", storage: "disabled" });

      const list = await desktop.request.get(`${baseUrl}/api/files`);
      assert.equal(list.status(), 503);
      const listBody = await list.json();
      assert.equal(listBody.error.code, "STORAGE_UNAVAILABLE");
      assert.equal(JSON.stringify(listBody).includes("stack"), false);

      const uploadResponse = await desktop.request.post(`${baseUrl}/api/files`, {
        multipart: {
          file: { name: "blocked.png", mimeType: "image/png", buffer: pngFixture },
        },
      });
      assert.equal(uploadResponse.status(), 503);
      assert.equal((await uploadResponse.json()).error.code, "STORAGE_UNAVAILABLE");

      const remove = await desktop.request.delete(`${baseUrl}/api/files/not-a-real-file`);
      assert.equal(remove.status(), 503);
      assert.equal((await remove.json()).error.code, "STORAGE_UNAVAILABLE");
      const download = await desktop.request.get(`${baseUrl}/api/files/not-a-real-file?download=1`);
      assert.equal(download.status(), 503);
      assert.equal((await download.json()).error.code, "STORAGE_UNAVAILABLE");

      const anonymous = await browser.newContext();
      try {
        const anonList = await anonymous.request.get(`${baseUrl}/api/files`);
        assert.equal(anonList.status(), 401);
        const anonPost = await anonymous.request.post(`${baseUrl}/api/files`, {
          multipart: {
            file: { name: "blocked.png", mimeType: "image/png", buffer: pngFixture },
          },
        });
        assert.equal(anonPost.status(), 401);
        assert.equal((await anonPost.json()).error.code, "UNAUTHORIZED");
      } finally {
        await anonymous.close();
      }
    });

    await step("降级目标下健康检查延迟/503时，文件柜入口始终 fail-closed", async () => {
      const guardPage = await desktop.newPage();
      guardPage.setDefaultTimeout(18_000);
      try {
        let releaseHealth;
        const gate = new Promise((resolve) => {
          releaseHealth = resolve;
        });
        await guardPage.route("**/api/health", async (route) => {
          await gate;
          await route.continue();
        });

        await guardPage.goto(`${baseUrl}/files`, { waitUntil: "domcontentloaded" });
        const pendingPanel = guardPage.getByTestId("files-unavailable");
        await pendingPanel.waitFor();
        assert.ok((await pendingPanel.innerText()).includes("正在确认 R2 存储状态"));
        for (const selector of ['[data-testid="file-pick-btn"]', '[data-testid="file-input"]', '[data-testid="dropzone"]', ".dropzone"]) {
          assert.equal(await guardPage.locator(selector).count(), 0, `pending health must not render ${selector}`);
        }
        assert.equal((await guardPage.locator("body").innerText()).includes("Cloudflare R2"), false);

        releaseHealth();
        await guardPage.getByTestId("files-degraded").waitFor();
        for (const selector of ['[data-testid="file-pick-btn"]', '[data-testid="file-input"]', '[data-testid="dropzone"]', ".dropzone"]) {
          assert.equal(await guardPage.locator(selector).count(), 0, `degraded health must not render ${selector}`);
        }
        const degradedPanelText = await guardPage.getByTestId("files-degraded").innerText();
        assert.ok(degradedPanelText.includes("当前公网部署无法使用文件柜"));
        assert.ok(degradedPanelText.includes("503 STORAGE_UNAVAILABLE"));
        await guardPage.unroute("**/api/health");

        await guardPage.route("**/api/health", async (route) => {
          await route.fulfill({
            status: 503,
            contentType: "application/json",
            body: JSON.stringify({
              error: {
                code: "HEALTH_UNAVAILABLE",
                message: "模拟健康检查失败",
                requestId: "e2e-health-503",
              },
            }),
          });
        });
        await guardPage.goto(`${baseUrl}/files`, { waitUntil: "domcontentloaded" });
        await guardPage.getByTestId("files-unavailable").waitFor();
        const failedPanelText = await guardPage.getByTestId("files-unavailable").innerText();
        assert.ok(failedPanelText.includes("暂时无法确认 R2 存储状态"));
        assert.equal(await guardPage.getByTestId("files-degraded").count(), 0);
        for (const selector of ['[data-testid="file-pick-btn"]', '[data-testid="file-input"]', '[data-testid="dropzone"]', ".dropzone"]) {
          assert.equal(await guardPage.locator(selector).count(), 0, `failed health must not render ${selector}`);
        }
        const failedBodyText = await guardPage.locator("body").innerText();
        assert.equal(failedBodyText.includes("Cloudflare R2"), false);
        assert.equal(failedBodyText.includes("降级演示：R2 未开通"), false);
      } finally {
        await guardPage.close();
      }
    });
  } else {
  await step("私有文件柜：上传 PNG 与 PDF 到 R2，并显示缩略图", async () => {
    await page.getByRole("link", { name: "文件", exact: true }).click();
    await page.waitForURL((url) => url.pathname === "/files");
    await page.getByRole("heading", { name: "私有文件柜" }).waitFor();
    await page.getByText("文件柜还是空的").waitFor();

    await page.getByTestId("file-input").setInputFiles({
      name: "验证图片.png",
      mimeType: "image/png",
      buffer: pngFixture,
    });
    await page.getByTestId("file-name").filter({ hasText: "验证图片.png" }).waitFor();
    await page.waitForFunction(() => {
      const image = document.querySelector('[data-testid="file-thumb"]');
      return image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0;
    });

    await page.getByTestId("file-input").setInputFiles({
      name: "验证文档.pdf",
      mimeType: "application/pdf",
      buffer: pdfFixture,
    });
    await page.getByTestId("file-name").filter({ hasText: "验证文档.pdf" }).waitFor();
    assert.equal(await page.getByTestId("file-card").count(), 2);
    await page.locator(".file-pdf-art").getByText("PDF 文档").waitFor();
    await screenshot(page, "04-files-desktop.png");
  });

  await step("客户端预检拒绝 SVG，不发送上传请求且不改变文件列表", async () => {
    await page.getByTestId("file-input").setInputFiles({
      name: "xss.svg",
      mimeType: "image/svg+xml",
      buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
    });
    await page.getByTestId("files-error").waitFor();
    assert.ok((await page.getByTestId("files-error").innerText()).includes("仅支持 PNG"));
    assert.equal(await page.getByTestId("file-card").count(), 2);
  });

  await step("鉴权预览与下载：PNG 内容与上传文件逐字节一致", async () => {
    const pngCard = page.getByTestId("file-card").filter({ hasText: "验证图片.png" });
    const previewHref = await pngCard.getByTestId("file-preview").getAttribute("href");
    assert.equal(previewHref?.startsWith("/api/files/"), true);
    const preview = await desktop.request.get(`${baseUrl}${previewHref}`);
    assert.equal(preview.status(), 200);
    assert.equal(preview.headers()["content-type"], "image/png");
    assert.equal(preview.headers()["cache-control"], "no-store");
    assert.deepEqual(Buffer.from(await preview.body()), pngFixture);

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      pngCard.getByTestId("file-download").click(),
    ]);
    assert.equal(download.suggestedFilename(), "验证图片.png");
    const downloadPath = await download.path();
    assert.ok(downloadPath, "download should produce a local temporary file");
    assert.deepEqual(fs.readFileSync(downloadPath), pngFixture);
  });

  await step("删除 PDF 文件，并刷新确认 PNG 对象仍持久化可读", async () => {
    const pdfCard = page.getByTestId("file-card").filter({ hasText: "验证文档.pdf" });
    await pdfCard.getByTestId("file-delete").click();
    await page.getByTestId("files-error").waitFor({ state: "detached" });
    await pdfCard.getByTestId("file-delete-confirm").click();
    await pdfCard.waitFor({ state: "detached" });
    assert.equal(await page.getByTestId("file-card").count(), 1);

    await page.reload({ waitUntil: "networkidle" });
    await page.getByTestId("file-card").filter({ hasText: "验证图片.png" }).waitFor();
    await page.waitForFunction(() => {
      const image = document.querySelector('[data-testid="file-thumb"]');
      return image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0;
    });
    assert.equal(await page.getByTestId("file-card").count(), 1);
  });
  }

  await step("权限边界：普通用户调用管理员 API 得到 403，匿名调用笔记 API 得到 401", async () => {
    const forbidden = await desktop.request.get(`${baseUrl}/api/admin/overview`);
    assert.equal(forbidden.status(), 403);
    const forbiddenBody = await forbidden.json();
    assert.equal(forbiddenBody.error.code, "FORBIDDEN");

    const anonymous = await browser.newContext();
    try {
      const anonymousResponse = await anonymous.request.get(`${baseUrl}/api/notes`);
      assert.equal(anonymousResponse.status(), 401);
      assert.equal((await anonymousResponse.json()).error.code, "UNAUTHORIZED");
      const anonymousFile = await anonymous.request.get(`${baseUrl}/api/files/not-a-real-file`);
      assert.equal(anonymousFile.status(), 401);
    } finally {
      await anonymous.close();
    }
  });

  await step("前端路由守卫：普通用户直达 /admin 被送回总览并提示无权限", async () => {
    await page.goto(`${baseUrl}/admin`, { waitUntil: "networkidle" });
    await page.waitForURL((url) => url.pathname === "/" && url.searchParams.get("denied") === "admin");
    await page.getByText("没有管理员权限").waitFor();
    if (degraded) {
      await page.goto(`${baseUrl}/notes`, { waitUntil: "networkidle" });
      await page.getByTestId("note-item").filter({ hasText: updatedTitle }).waitFor();
    } else {
      await page.goto(`${baseUrl}/files`, { waitUntil: "networkidle" });
      await page.getByTestId("file-card").filter({ hasText: "验证图片.png" }).waitFor();
    }
  });

  await step("登出撤销会话，受保护路由跳转登录；重新登录后笔记仍在", async () => {
    await page.getByTestId("logout-btn").click();
    await page.waitForURL((url) => url.pathname === "/");
    await page.getByTestId("user-chip").waitFor({ state: "detached" });

    await page.goto(`${baseUrl}/notes`, { waitUntil: "networkidle" });
    await page.waitForURL((url) => url.pathname === "/login" && url.searchParams.get("redirect") === "/notes");
    await page.getByTestId("login-email").fill(normalUser.email);
    await page.getByTestId("login-password").fill(normalUser.password);
    await page.getByTestId("login-submit").click();
    await page.waitForURL((url) => url.pathname === "/notes");
    await page.getByTestId("note-item").filter({ hasText: updatedTitle }).waitFor();
    await page.waitForFunction(
      (expected) => {
        const input = document.querySelector('[data-testid="note-title-input"]');
        return input instanceof HTMLInputElement && input.value === expected;
      },
      updatedTitle,
    );
  });

  await step("移动端 390×844：首页、笔记、文件均无横向溢出且状态清晰", async () => {
    const storageState = await desktop.storageState();
    const mobile = await browser.newContext({
      storageState,
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 1,
      isMobile: true,
      hasTouch: true,
      locale: "zh-CN",
    });
    const mobilePage = await mobile.newPage();
    watch(mobilePage, "mobile");
    try {
      await mobilePage.goto(`${baseUrl}/`, { waitUntil: "networkidle" });
      await mobilePage.getByText(degraded ? "核心在线 · R2 未开通" : "D1 + R2 绑定正常").waitFor();
      if (degraded) {
        await mobilePage.getByTestId("degraded-banner").waitFor();
      }
      await checkNoHorizontalOverflow(mobilePage, "mobile home");
      assert.equal(await mobilePage.locator(".mobile-toggle").isVisible(), true);
      await screenshot(mobilePage, "05-home-mobile.png");
      await mobilePage.locator(".mobile-toggle").click();
      await mobilePage.locator("#mobile-nav").waitFor();
      await screenshot(mobilePage, "05b-home-mobile-menu.png");
      await mobilePage.locator(".mobile-toggle").click();

      await mobilePage.goto(`${baseUrl}/notes`, { waitUntil: "networkidle" });
      await mobilePage.getByTestId("note-item").filter({ hasText: updatedTitle }).waitFor();
      await mobilePage.getByTestId("note-title-input").waitFor();
      await checkNoHorizontalOverflow(mobilePage, "mobile notes");
      await screenshot(mobilePage, "06-notes-mobile.png");

      await mobilePage.goto(`${baseUrl}/files`, { waitUntil: "networkidle" });
      if (degraded) {
        await mobilePage.getByTestId("files-degraded").waitFor();
        assert.equal(await mobilePage.getByTestId("file-input").count(), 0);
        await checkNoHorizontalOverflow(mobilePage, "mobile degraded files");
        await screenshot(mobilePage, "07-files-mobile.png");
      } else {
        await mobilePage.getByTestId("file-card").filter({ hasText: "验证图片.png" }).waitFor();
        await mobilePage.waitForFunction(() => {
          const image = document.querySelector('[data-testid="file-thumb"]');
          return image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0;
        });
        await checkNoHorizontalOverflow(mobilePage, "mobile files");
        await screenshot(mobilePage, "07-files-mobile.png");
      }

      await mobilePage.goto(`${baseUrl}/admin`, { waitUntil: "networkidle" });
      await mobilePage.waitForURL((url) => url.pathname === "/" && url.searchParams.get("denied") === "admin");
      await mobilePage.getByText("没有管理员权限").waitFor();
    } finally {
      await mobile.close();
    }
  });

  await step("管理员邀请码注册、RBAC 导航、管理概览指标与最近用户", async () => {
    const adminContext = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      locale: "zh-CN",
    });
    const adminPage = await adminContext.newPage();
    watch(adminPage, "desktop-admin");
    try {
      await adminPage.goto(`${baseUrl}/register`, { waitUntil: "networkidle" });
      await adminPage.getByTestId("register-name").fill(adminUser.name);
      await adminPage.getByTestId("register-email").fill(adminUser.email);
      await adminPage.getByTestId("register-password").fill(adminUser.password);
      await adminPage.getByTestId("register-confirm").fill(adminUser.password);
      await adminPage.getByTestId("register-invite-toggle").check();
      await adminPage.getByTestId("register-invite").fill(adminInviteCode);
      await adminPage.getByTestId("register-submit").click();
      await adminPage.waitForURL((url) => url.pathname === "/notes");
      assert.ok((await adminPage.getByTestId("user-chip").innerText()).includes("管理员"));

      await adminPage.getByRole("link", { name: /管理概览/ }).click();
      await adminPage.waitForURL((url) => url.pathname === "/admin");
      await adminPage.getByRole("heading", { name: "管理概览" }).waitFor();
      if (degraded) {
        await adminPage.getByTestId("admin-storage-note").waitFor();
        const adminBody = await adminPage.locator("body").innerText();
        assert.equal(adminBody.includes("R2 对象总大小"), false);
        assert.ok(adminBody.includes("降级演示"));
        assert.ok((await adminPage.getByTestId("admin-metric-files").innerText()).includes("已停用"));
        assert.ok((await adminPage.getByTestId("admin-metric-storage").innerText()).includes("未开通"));
      }
      const usersMetric = adminPage.getByTestId("admin-metric-users");
      await usersMetric.waitFor();
      const usersText = await usersMetric.locator(".metric-value").innerText();
      const usersCount = Number.parseInt(usersText.replace(/[^\d]/g, ""), 10);
      assert.ok(usersCount >= 2, `expected at least 2 users, got ${usersText}`);
      await adminPage.getByTestId("admin-user-row").filter({ hasText: adminUser.email }).waitFor();
      await adminPage.getByTestId("admin-user-row").filter({ hasText: normalUser.email }).waitFor();
      await checkNoHorizontalOverflow(adminPage, "desktop admin");
      await screenshot(adminPage, "08-admin-desktop.png");

      const adminApi = await adminContext.request.get(`${baseUrl}/api/admin/overview`);
      assert.equal(adminApi.status(), 200);
      const overview = await adminApi.json();
      assert.ok(overview.totals.users >= 2);
      assert.ok(overview.totals.notes >= 1);
      if (degraded) {
        assert.equal(overview.totals.files, 0);
        assert.equal(overview.totals.storageBytes, 0);
        const adminFiles = await adminContext.request.get(`${baseUrl}/api/files`);
        assert.equal(adminFiles.status(), 503);
        assert.equal((await adminFiles.json()).error.code, "STORAGE_UNAVAILABLE");
      } else {
        assert.ok(overview.totals.files >= 1);
        assert.ok(overview.totals.storageBytes >= pngFixture.length);
      }
      assert.equal(JSON.stringify(overview).includes("password"), false);
    } finally {
      await adminContext.close();
    }
  });

  assert.deepEqual(report.browserErrors, [], `browser errors: ${report.browserErrors.join(" | ")}`);
  report.ok = true;
  console.log(`\nE2E passed: ${report.checks.length} checks against ${baseUrl}`);
} catch (error) {
  failed = true;
  report.fatal = error instanceof Error ? error.message : String(error);
  console.error(report.fatal);
} finally {
  report.finishedAt = new Date().toISOString();
  fs.writeFileSync(resultPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  if (browser) await browser.close();
}

if (failed) process.exitCode = 1;
