import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const reportPath = path.resolve(
  root,
  process.env.REPORT_FILE || "../StackProbe-Cloudflare-可行性报告-20261231.html",
);
const shotDir = path.resolve(root, process.env.REPORT_SHOT_DIR || "docs/evidence/report-preview");
fs.mkdirSync(shotDir, { recursive: true });

const chromePath = [
  process.env.CHROME_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "/usr/bin/google-chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].filter(Boolean).find((candidate) => fs.existsSync(candidate));
assert.ok(chromePath, "Chrome/Edge not found for report rendering check");

const browser = await chromium.launch({ headless: true, executablePath: chromePath });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: "zh-CN" });
const page = await context.newPage();
const consoleErrors = [];
const pageErrors = [];
const externalRequests = [];
page.on("console", (message) => {
  if (message.type() === "error") consoleErrors.push(message.text());
});
page.on("pageerror", (error) => pageErrors.push(error.message));
page.on("request", (request) => {
  const url = request.url();
  if (!url.startsWith("file:") && !url.startsWith("data:")) externalRequests.push(url);
});

try {
  await page.goto(pathToFileURL(reportPath).href, { waitUntil: "load" });
  await page.waitForFunction(() => {
    const images = [...document.images];
    return images.length > 0 && images.every((image) => image.complete);
  });

  const facts = await page.evaluate(() => {
    const text = document.body.innerText;
    const brokenImages = [...document.images]
      .filter((image) => !image.complete || image.naturalWidth === 0)
      .map((image) => image.getAttribute("alt"));
    const unresolvedAnchors = [...document.querySelectorAll('a[href^="#"]')]
      .map((anchor) => anchor.getAttribute("href"))
      .filter((href) => href && !document.querySelector(href));
    const nonDataImages = [...document.images]
      .map((image) => image.getAttribute("src") || "")
      .filter((src) => !src.startsWith("data:image/"));
    const rgb = (value) => (value.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
    const luminance = (value) => {
      const channels = rgb(value).map((channel) => {
        const normalized = channel / 255;
        return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
    };
    const contrast = (foreground, background) => {
      const a = luminance(foreground);
      const b = luminance(background);
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    };
    const finalBanner = document.querySelector(".final-banner");
    const bannerBackground = getComputedStyle(finalBanner).backgroundColor;
    const bannerTextContrast = [...finalBanner.querySelectorAll("h3, p, strong, .kicker")]
      .map((element) => ({
        tag: element.tagName.toLowerCase(),
        className: typeof element.className === "string" ? element.className : "",
        text: (element.textContent || "").trim().slice(0, 36),
        color: getComputedStyle(element).color,
        contrast: Number(contrast(getComputedStyle(element).color, bannerBackground).toFixed(2)),
      }))
      .filter((item) => item.text.length > 0);
    // Any viewport-fixed element (for example a progress bar) can be baked into
    // stitched element screenshots and falsely look like an overlapping rule.
    const fixedOverlays = [...document.querySelectorAll("body *")]
      .filter((element) => {
        const style = getComputedStyle(element);
        if (style.position !== "fixed" || style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) {
          return false;
        }
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight;
      })
      .map((element) => ({ tag: element.tagName.toLowerCase(), className: element.className, id: element.id }));
    const codeBlocks = [...document.querySelectorAll("pre.code")].map((element) => ({
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
      clippedPx: Math.max(0, element.scrollWidth - element.clientWidth),
      preview: (element.textContent || "").trim().slice(0, 42),
    }));
    const costFirstColumn = [...document.querySelectorAll("#costs table tr td:first-child, #costs table tr th:first-child")].map((element) => {
      const style = getComputedStyle(element);
      return {
        text: (element.textContent || "").replace(/\s+/g, " ").trim(),
        whiteSpace: style.whiteSpace,
        overflowWrap: style.overflowWrap,
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
      };
    });
    return {
      title: document.title,
      h1: document.querySelector("h1")?.textContent?.trim(),
      images: document.images.length,
      brokenImages,
      unresolvedAnchors,
      nonDataImages,
      sections: document.querySelectorAll("article > section").length,
      placeholdersLeft: /\{\{[^}]+\}\}/.test(text),
      missingKeyPhrases: [
        "可行——完整 R2 已在公网跑通",
        "503 STORAGE_UNAVAILABLE",
        "应急降级回退",
        "27 / 27",
        "32 / 32",
        "11 / 11",
        "14 / 14",
        "本地 59 项自动化",
        "失败关闭与 R2 故障语义",
        "https://stackprobe-demo.stackprobe.workers.dev",
        "wqxc03/stackprobe-demo",
        "100,000 请求/天",
        "Class A",
      ].filter((phrase) => !text.includes(phrase)),
      externalLinks: [...document.querySelectorAll('a[href^="http"]')].map((a) => a.href),
      scrollWidth: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
      viewportWidth: window.innerWidth,
      progressElements: document.querySelectorAll(".progress").length,
      fixedOverlays,
      bannerTextContrast,
      codeBlocks,
      costFirstColumn,
    };
  });

  assert.equal(facts.brokenImages.length, 0, `broken embedded images: ${facts.brokenImages.join(", ")}`);
  assert.equal(facts.nonDataImages.length, 0, `non-embedded image sources: ${facts.nonDataImages.join(", ")}`);
  assert.equal(facts.unresolvedAnchors.length, 0, `unresolved anchors: ${facts.unresolvedAnchors.join(", ")}`);
  assert.equal(facts.placeholdersLeft, false, "unresolved placeholders remain in report");
  assert.deepEqual(facts.missingKeyPhrases, []);
  assert.equal(facts.sections, 10);
  assert.ok(facts.images >= 7, `expected 7 embedded screenshots, got ${facts.images}`);
  assert.ok(facts.scrollWidth <= facts.viewportWidth + 1, `desktop report overflows: ${facts.scrollWidth} > ${facts.viewportWidth}`);
  assert.equal(facts.progressElements, 0, "report must not contain a fixed progress bar that overlays content in element screenshots");
  assert.deepEqual(facts.fixedOverlays, [], `viewport-fixed overlays could cover report content: ${JSON.stringify(facts.fixedOverlays)}`);
  const lowContrastText = facts.bannerTextContrast.filter((item) => item.contrast < 4.5);
  assert.deepEqual(lowContrastText, [], `final banner text below WCAG AA contrast: ${JSON.stringify(lowContrastText)}`);
  const clippedCode = facts.codeBlocks.filter((block) => block.clippedPx > 1);
  assert.deepEqual(clippedCode, [], `code blocks are clipped horizontally in the preview: ${JSON.stringify(clippedCode)}`);
  const brokenCostLabels = facts.costFirstColumn.filter(
    (label) => label.whiteSpace !== "nowrap" || label.overflowWrap === "anywhere" || label.scrollWidth > label.clientWidth + 1,
  );
  assert.deepEqual(brokenCostLabels, [], `cost table first-column labels must stay intact without mid-word breaks or clipping: ${JSON.stringify(brokenCostLabels)}`);
  assert.deepEqual(consoleErrors, []);
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(externalRequests, [], `report should not fetch external resources at load: ${externalRequests.join(", ")}`);

  await page.locator("#top").screenshot({ path: path.join(shotDir, "report-cover.png") });
  await page.locator("#architecture").screenshot({ path: path.join(shotDir, "report-architecture.png") });
  await page.locator("#evidence").screenshot({ path: path.join(shotDir, "report-evidence.png") });
  await page.locator("#screens").screenshot({ path: path.join(shotDir, "report-screens.png") });
  await page.locator("#costs").screenshot({ path: path.join(shotDir, "report-costs.png") });
  await page.locator("#verdict").screenshot({ path: path.join(shotDir, "report-verdict.png") });

  // Mobile readability / no horizontal overflow of the standalone report.
  const mobile = await context.newPage();
  const mobileErrors = [];
  mobile.on("pageerror", (error) => mobileErrors.push(error.message));
  await mobile.setViewportSize({ width: 390, height: 844 });
  await mobile.goto(pathToFileURL(reportPath).href, { waitUntil: "load" });
  const mobileWidths = await mobile.evaluate(() => ({
    scrollWidth: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
    viewportWidth: window.innerWidth,
  }));
  assert.ok(mobileWidths.scrollWidth <= mobileWidths.viewportWidth + 1, `mobile report overflows: ${JSON.stringify(mobileWidths)}`);
  assert.deepEqual(mobileErrors, []);
  await mobile.screenshot({ path: path.join(shotDir, "report-mobile-top.png") });
  await mobile.close();

  console.log(JSON.stringify({
    ok: true,
    reportPath,
    title: facts.title,
    h1: facts.h1,
    embeddedImages: facts.images,
    sections: facts.sections,
    externalLinks: facts.externalLinks.length,
    externalRequestsAtLoad: externalRequests.length,
    consoleErrors: consoleErrors.length,
    pageErrors: pageErrors.length,
    htmlBytes: fs.statSync(reportPath).size,
    finalBannerMinContrast: Math.min(...facts.bannerTextContrast.map((item) => item.contrast)),
    fixedOverlays: facts.fixedOverlays.length,
    codeBlocksClipped: clippedCode.length,
    costLabelsIntact: brokenCostLabels.length === 0,
    screenshots: fs.readdirSync(shotDir).filter((name) => name.endsWith(".png")),
  }, null, 2));
} finally {
  await browser.close();
}
