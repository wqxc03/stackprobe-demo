import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const evidenceDir = path.join(root, "docs", "evidence");
const templatePath = path.join(root, "docs", "report.template.html");
const outputPath = path.resolve(
  root,
  process.env.REPORT_OUTPUT || "../StackProbe-Cloudflare-可行性报告-20261231.html",
);
const repoCopyPath = path.join(root, "docs", "StackProbe-Cloudflare-可行性报告-20261231.html");

function readJson(relativePath) {
  return JSON.parse(fs.readFileSync(path.join(evidenceDir, relativePath), "utf8"));
}

function utcTime(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) throw new Error(`Invalid ISO timestamp: ${iso}`);
  return date.toISOString().slice(11, 19);
}

function dataUri(relativePath) {
  const target = path.join(evidenceDir, "report-assets", relativePath);
  const bytes = fs.readFileSync(target);
  return `data:image/jpeg;base64,${bytes.toString("base64")}`;
}

const deploy = readJson("deploy-summary.json");
const localE2e = readJson("e2e-result.json");
const localSmoke = readJson("local-smoke-result.json");
const remoteE2e = readJson(path.join("remote", "e2e-result.json"));
const remoteSmoke = readJson(path.join("remote", "remote-smoke-result.json"));

for (const [name, data] of Object.entries({ localE2e, localSmoke, remoteE2e, remoteSmoke })) {
  if (!data.ok) throw new Error(`Refusing to build report: evidence ${name} is not ok`);
}

const values = {
  DATE: "2026-12-31",
  URL: deploy.url,
  URL_SHORT: deploy.url.replace(/^https?:\/\//, ""),
  REPO: deploy.repo,
  REPO_SHORT: deploy.repo.replace(/^https?:\/\//, ""),
  DEPLOY_VERSION: deploy.versionId,
  DEPLOY_VERSION_SHORT: deploy.versionId.slice(0, 8),
  DEPLOY_STARTUP: String(deploy.workerStartupMs),
  WORKER_UPLOAD: deploy.workerUpload,
  WORKER_GZIP: deploy.workerUploadGzip,
  SMOKE_LOCAL_START: utcTime(localSmoke.startedAt),
  SMOKE_LOCAL_END: utcTime(localSmoke.finishedAt),
  E2E_LOCAL_START: utcTime(localE2e.startedAt),
  E2E_LOCAL_END: utcTime(localE2e.finishedAt),
  SMOKE_REMOTE_START: utcTime(remoteSmoke.startedAt),
  SMOKE_REMOTE_END: utcTime(remoteSmoke.finishedAt),
  E2E_REMOTE_START: utcTime(remoteE2e.startedAt),
  E2E_REMOTE_END: utcTime(remoteE2e.finishedAt),
  IMG_REMOTE_HOME: dataUri("remote-home.jpg"),
  IMG_REMOTE_FILES: dataUri("remote-files.jpg"),
  IMG_LOCAL_FILES: dataUri("local-files.jpg"),
  IMG_REMOTE_ADMIN: dataUri("remote-admin.jpg"),
  IMG_REMOTE_NOTES: dataUri("remote-notes.jpg"),
  IMG_REMOTE_HOME_MOBILE: dataUri("remote-home-mobile.jpg"),
  IMG_REMOTE_FILES_MOBILE: dataUri("remote-files-mobile.jpg"),
};

let html = fs.readFileSync(templatePath, "utf8");
html = html.replace(/\{\{([A-Z0-9_]+)\}\}/g, (_match, key) => {
  if (!(key in values)) {
    throw new Error(`Unknown report placeholder: ${key}`);
  }
  return values[key];
});
const leftover = html.match(/\{\{[^}]+\}\}/);
if (leftover) throw new Error(`Unresolved report placeholder: ${leftover[0]}`);

fs.writeFileSync(outputPath, html, "utf8");
fs.mkdirSync(path.dirname(repoCopyPath), { recursive: true });
fs.writeFileSync(repoCopyPath, html, "utf8");
console.log(`Report written: ${outputPath}`);
console.log(`Repo copy:      ${repoCopyPath}`);
console.log(`HTML bytes:     ${Buffer.byteLength(html, "utf8")}`);
console.log(`Evidence: localE2E=${localE2e.checks.length}, localSmoke=${localSmoke.checks.length}, remoteSmoke=${remoteSmoke.checks.length}, remoteE2E=${remoteE2e.checks.length}`);
