# 栈验台 StackProbe

> Vue 3 + TypeScript + Vite 前端，Hono + TypeScript 后端，统一部署在 **Cloudflare Workers**。
> 真实使用 **Cloudflare D1** 持久化数据；完整 **Cloudflare R2** 私有文件链路已实现并通过本地 Workers Runtime 集成测试；公网当前为**用户确认的降级演示**（账号未开通 R2 订阅，公网文件功能停用）。

- 公网降级演示：<https://stackprobe-demo.stackprobe.workers.dev>
- GitHub 仓库：<https://github.com/wqxc03/stackprobe-demo>
- 可行性报告：[`docs/StackProbe-Cloudflare-可行性报告-20261231.html`](docs/StackProbe-Cloudflare-可行性报告-20261231.html)（独立单文件，离线可打开；工作区根目录另有一份同内容交付副本）
- 关键结论：技术路线对 Cloudflare Workers 免费套餐可行；**R2 需要先开通订阅（控制台要求银行卡/PayPal，页面显示 $0/月，超出免费额度后按量计费）**。本次按用户选择先发布 D1 + Workers 降级版，R2 激活并创建桶后可用 `npm run deploy:full` 切换。

---

## 1. 当前状态（2026-12-31）

| 能力 | 本地完整模式（本地绑定） | 公网 `workers.dev` |
| --- | --- | --- |
| Vue 3 页面 + 路由守卫 + Pinia | 通过，Playwright 桌面 1440 / 移动 390 | 通过，Playwright 13 步（含健康检查延迟/503 fail-closed） |
| Hono `/api/*` + 同域静态 Assets | 通过 | 通过（真实 Workers Runtime） |
| 注册、登录、登出、PBKDF2、D1 会话 | 通过 | 通过 |
| 私有笔记 CRUD + 跨账号隔离 | 通过 | 通过 |
| 管理员邀请码 Secret + RBAC 403 | 通过 | 通过（Worker Secret 已配置） |
| D1 SQL migrations | 本地 1 个 migration | 远程 1 个 migration 已应用 |
| R2 上传 / 预览 / 下载 / 删除 / 配额 / 魔数 | 通过（本地 R2 模拟绑定） | **未启用：503 `STORAGE_UNAVAILABLE`** |
| `GET /api/health` | `mode=full, status=ok, storage=ok` | `mode=degraded, status=degraded, storage=disabled` |

自动化结果：Worker 集成测试 **27/27**、前端单测 **32/32**、本地完整模式浏览器 E2E **14/14**、远程 API 冒烟 **11/11**、远程浏览器 E2E **13/13**。证据在 [`docs/evidence/`](docs/evidence/)。

> 公网演示的浏览器测试使用了本机 Clash 代理 + [`scripts/doh-tunnel.mjs`](scripts/doh-tunnel.mjs)：本机系统 DNS 将 `*.workers.dev` 污染成了无关 IP，直连 Chrome 会报 `ERR_SSL_VERSION_OR_CIPHER_MISMATCH`。该脚本只做本机验证（DoH 解析真实 Cloudflare IP，再经已有本地代理 CONNECT），不参与应用运行，也不会修改系统设置。普通公网环境或开启代理远程 DNS 的浏览器可直接访问。

---

## 2. 目录结构

```text
cloudflare-fullstack-demo/
├─ src/                         Vue 3 前端（独立于后端）
│  ├─ api/                      http.ts 统一同源 /api/* 封装 + 各资源 API
│  ├─ stores/                   Pinia：auth / notes / files / admin / health / toast
│  ├─ pages/                    Home / Login / Register / Notes / Files / Admin / 404
│  ├─ components/               AppHeader / TopologyDiagram / Icon / Toast 等
│  ├─ router/                   路由与 requiresAuth / requiresAdmin 守卫
│  ├─ lib/                      格式化、客户端上传预检
│  ├─ styles/main.css           桌面 / 移动端响应式设计系统
│  ├─ types/api.ts              共享类型
│  ├─ App.vue / main.ts
├─ worker/                      Hono + TypeScript 后端（Workers）
│  ├─ index.ts                  默认导出 Worker handler
│  ├─ app.ts                    中间件、路由装配、404/onError
│  ├─ routes/                   health / auth / notes / files / admin（薄路由层）
│  ├─ middleware/               auth（可选/强制/管理员/文件存储开关）、csrf、request-context
│  ├─ services/                 auth / note / file / admin 业务逻辑
│  ├─ repositories/             users / sessions / notes / uploads / admin 的 D1 访问
│  ├─ lib/                      AppError、日志、校验、Web Crypto、上传策略、storage mode
│  └─ types.ts
├─ migrations/0001_init.sql     D1 SQL migration：users / sessions / notes / uploads + 索引
├─ tests/
│  ├─ worker/                   workerd 内集成测试（@cloudflare/vitest-plugin）
│  └─ frontend/                 Vitest + happy-dom 纯逻辑/Store 测试
├─ tests/fixtures/              样例 PNG/PDF（用于本地与远程 E2E）
├─ scripts/
│  ├─ e2e.mjs                   真实 Chrome 浏览器 E2E（自动识别 full/degraded 目标）
│  ├─ smoke-remote.mjs          纯 HTTP 公网/本地 API 冒烟（full/degraded 两种断言）
│  └─ doh-tunnel.mjs            可选：本机受污染 DNS 环境下的验证隧道
├─ docs/
│  ├─ spec.md                   范围变更后的验收契约
│  └─ evidence/                 本地/远程测试日志、JSON 结果、脱敏截图
├─ public/                      favicon.svg、_headers（静态资源 CSP 等安全头）
├─ wrangler.jsonc               完整模式：D1 + R2 binding + Assets + 变量
├─ wrangler.degraded.jsonc      公网降级模式：无 R2 binding，vars STORAGE_MODE=degraded
├─ worker-configuration.d.ts    wrangler types 生成的 Workers Runtime / Binding 类型
├─ vite.config.ts / vitest.*.config.ts / tsconfig.*.json
├─ package.json / package-lock.json / .npmrc
└─ .dev.vars.example            仅示例，不含真值；.dev.vars 永不提交
```

---

## 3. 技术栈与依赖兼容性

### 运行时版本

- 开发机：Windows / Node **v26.15.0**（Wrangler 要求 ≥22.19.0）/ npm 11.4.2 / Git 2.56.1 / 本机 Chrome。
- 生产：Cloudflare Workers Runtime（`GET /api/health` 真实返回 `runtime: "Cloudflare-Workers"`）。
- 生产 Worker **不依赖** Node 内置模块、`fs`、`child_process`、长驻进程或本地文件系统。

### 依赖审计

| 依赖 | 固定版本 | 用途 | Workers 兼容性 / 结论 |
| --- | --- | --- | --- |
| `vue` | 3.5.48 | 前端 UI | 浏览器侧；静态构建，兼容 |
| `vue-router` | 5.7.7 | SPA 路由 | 浏览器侧；支持 Vue 3.5 / Vite 8 |
| `pinia` | 4.1.1 | 前端状态 | 浏览器侧；peer 需要显式 `@vue/devtools-api@8.2.1` |
| `vite` | 8.4.6 | 构建/开发 | 仅开发构建；Node ^20.19 或 ≥22.12 |
| `@vitejs/plugin-vue` | 6.1.2 | Vue SFC 编译 | 支持 Vite 8 / Node 26 |
| `hono` | 5.0.7 | 后端 API 路由 | 基于 Web 标准 Request/Response，Workers 原生兼容 |
| `zod` | 4.6.7 | 输入校验 | 纯 TS，无 Node 原生模块；官方限制文档提示 Workers 使用 ≥4.5.0（内存优化） |
| Web Crypto | Workers 内置 | PBKDF2-SHA256(100k)、SHA-256、随机数 | 原生 API；不引入 bcrypt/argon2 原生模块 |
| `wrangler` | 4.177.0 | D1 migrations / secret / deploy | Node ≥22.19；`npm run deploy` 在免费账号成功部署 |
| `@cloudflare/vite-plugin` | **1.72.4**（`latest-1`） | Vite ↔ Workers 开发/构建 | **不选 latest 2.2.3**：v2 只读 `cloudflare.config.ts` 且必须 `cf deploy`，不能 `wrangler deploy`；用户要求 Wrangler，故固定 1.72.4（peer：Vite ^6.1/^7/^8 + wrangler ^4.176.1） |
| `@cloudflare/vitest-plugin` | 1.13.2 | workerd 内集成测试 | 官方新包，替代已弃用 `@cloudflare/vitest-pool-workers`；支持 Vitest ^4.1.0/^5 |
| `vitest` | 4.1.12 | 单测/集成测试 | 仅开发期；worker 测试在 workerd 内运行，前端测试在 happy-dom |
| `typescript` / `vue-tsc` | 5.9.3 / 3.4.5 | 类型检查 | 固定成熟 TS 5.9，未采用 7.x 原生预览；仅开发期 |
| `@vue/test-utils` / `happy-dom` | 2.6.0 / 21.0.4 | 前端单测环境 | 仅开发期 |
| `playwright-core` | 1.66.1 | 真实 Chrome E2E | 仅验证工具，使用已安装 Chrome，不打包进 Worker |

### 已发现的版本坑与处理

1. **官方最新 Vite 插件 v2 与 Wrangler 部署要求冲突**：构建时插件直接报错“no longer reads Wrangler configuration files”。按 npm `latest-1` 标签回退到 **1.72.4**，保持 `wrangler deploy` + `wrangler.jsonc`，并保留 v2 迁移提示于报告中。
2. **`@cloudflare/vitest-pool-workers` 已弃用**（npm 警告），改用 `@cloudflare/vitest-plugin@1.13.2`。
3. **npm 11.4.2 的 peer 仲裁崩溃**（`Cannot read properties of null (reading 'edgesOut')`）：项目 `.npmrc` 设置 `legacy-peer-deps=true`，并在升级依赖时人工核对 peer 范围；`npm install` 可复现。
4. `create-cloudflare@3.0.0` 已退休（提示改用 `cf init`），因此按官方 Vite 插件 + Vue 指南手工搭建，而非依赖已退役模板。

---

## 4. 快速开始

前置：Node ≥ 22.19（建议 22 LTS 或 24/26）、npm、Chrome（仅 E2E 需要）。

```powershell
npm install
Copy-Item .dev.vars.example .dev.vars
# 编辑 .dev.vars，把 ADMIN_INVITE_CODE 改为随机长字符串（本地开发/测试用，不要提交）
npm run dev          # 先应用本地 D1 migration，再启动 Vite + 本地 Workers Runtime
```

打开 <http://localhost:5173>。`npm run dev` 为**完整模式**：使用本地 D1 / R2 模拟绑定（Miniflare），不会访问远端资源。

### 常用脚本

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 本地完整模式（Vite + Cloudflare Vite plugin；本地 D1 migration + 本地 R2 模拟） |
| `npm run build` | `typecheck` + `vite build`，输出 `dist/worker` 与 `dist/client` |
| `npm run preview` | 构建后预览构建产物 |
| `npm test` | Worker 集成测试（27）+ 前端单测（32） |
| `npm run test:e2e` | 真实 Chrome E2E；自动读取目标 `/api/health` 的 `mode`，适配完整/降级两种目标 |
| `npm run smoke:remote` | 远程 API 冒烟（需环境变量 `BASE_URL`、`ADMIN_INVITE_CODE`） |
| `npm run db:migrate:local` / `db:migrate:remote` | 应用 D1 SQL migrations |
| `npm run deploy` | **当前降级公网部署**：build → 远程 migration → `wrangler deploy --config wrangler.degraded.jsonc` |
| `npm run deploy:full` | **R2 激活并建桶后的完整版切换**：build → 远程 migration → `wrangler deploy`（完整 `wrangler.jsonc`） |

> E2E / 冒烟脚本需要 `ADMIN_INVITE_CODE`：本地 E2E 自动从被 `.gitignore` 排除的 `.dev.vars` 读取；**远程运行必须通过进程环境变量传入生产 Worker Secret**。本项目部署时单独生成的生产 Secret 与仓库内本地 `.dev.vars` 的值**不同**（生产值仅保存在部署者本机仓库外，不在本仓库/报告/日志中）；不要把本地 `.dev.vars` 的值当成生产邀请码。`.dev.vars` 与 `.wrangler/`、`dist/`、`node_modules/` 均已忽略。

---

## 5. 两种部署模式

### 5.1 降级公网模式（本次实际部署）

- 配置：[`wrangler.degraded.jsonc`](wrangler.degraded.jsonc)
- 构建：`vite build` 生成 `dist/worker/index.js` 和 `dist/client/`；降级配置用 `no_bundle: true` 直接上传预构建 Worker + Assets。
- 绑定：只有 D1（`DB`）与非敏感 vars；**没有 `r2_buckets`**，`STORAGE_MODE="degraded"`。
- 行为：
  - `GET /api/health` → HTTP 200，`status: "degraded"`，`mode: "degraded"`，`checks.database: "ok"`，`checks.storage: "disabled"`。
  - `/api/files/*`：`requireAuth` 先执行 → 匿名 401；已登录（含管理员）503 `STORAGE_UNAVAILABLE`，不会解析/写入对象。
  - 首页 hero、实时拓扑、验证矩阵 R2 卡片、端点列表、护栏区、CTA 与文件柜都显示“降级演示 / R2 未开通”；文件柜不渲染上传控件。
  - 认证、D1 笔记、管理员 RBAC 概览正常工作。
- 为什么这样设计：即使配置里误留了 R2 绑定，只要 `STORAGE_MODE=degraded` 也会强制禁用文件 API（有 Worker 集成测试）。
- **失败关闭（fail-closed）语义**：
  - 完整模式（未设置 `STORAGE_MODE=degraded`）如果缺少 `FILES` 绑定或 R2 `head` 抛错，`/api/health` 返回 HTTP 503、`mode: "full"`、`status: "degraded"`、`checks.storage: "error"`——不会把配置错误/故障伪装成“健康降级”；已登录文件上传/读取/删除返回结构化 503 `STORAGE_UNAVAILABLE`，不泄露内部错误，也不新增孤立元数据。
  - R2 I/O 故障期间，`GET /api/files` 的 D1 元数据列表仍返回 200（便于排查/恢复与保持数据可见），但上传、下载、删除均 503，原元数据与对象保持不变等待重试；这是有测试锁定的显式取舍。
  - 前端只有在健康检查明确确认 `status=ok && mode=full && checks.database=ok && checks.storage=ok` 后才渲染上传控件、文件输入与文件拖放区；健康检查进行中、失败、完整模式存储异常时显示 `files-unavailable` 说明面板，不出现上传入口或“Cloudflare R2 在线/正常”文案。
  - 注册页、顶部导航、管理概览同样按存储状态降级：注册页在未确认或降级时明确说明文件上传/下载不可用（不宣称上传到 R2），顶部导航隐藏“文件/私有文件柜”入口，管理概览的文件与对象存储指标显示“已停用 / 未开通”占位而非真实 R2 用量。这些表面均有组件测试与公网 E2E 断言。

### 5.2 激活 R2 后的完整模式

1. 登录 Cloudflare → **存储和数据库 → R2 对象存储 → 激活 R2**，按页面填写付款方式并确认订阅条款（R2 免费额度为每月 10 GB-month 标准存储、100 万次 Class A、1000 万次 Class B，外网流量免费；超出后按量计费，详见官方定价）。
2. 创建桶（仅需一次）：
   ```powershell
   npx wrangler r2 bucket create stackprobe-demo-files
   ```
3. 部署完整配置（先确认已 `npx wrangler login`）：
   ```powershell
   npm run deploy:full
   ```
   该命令使用 `wrangler.jsonc`，为同一个 Worker `stackprobe-demo` 挂载 D1 + R2 + Assets，移除 `STORAGE_MODE` 降级变量；D1 中已有用户/笔记数据不会丢。
4. 验证：
   ```powershell
   $env:BASE_URL="https://stackprobe-demo.stackprobe.workers.dev"
   $env:ADMIN_INVITE_CODE="<生产 Worker Secret，仅在当前进程设置；不是本地 .dev.vars 的值>"
   # 如本机 DNS 污染，先启动 scripts/doh-tunnel.mjs 并设置代理环境变量
   npm run smoke:remote
   ```
   期望 `/api/health`：`status=ok, mode=full, checks.storage=ok`；冒烟脚本会自动走“完整 R2”断言（上传、下载、跨用户 404、格式/容量限制、删除等）。
5. 若要回退：重新运行 `npm run deploy` 即可回到降级模式（D1 数据保留，R2 中已上传对象不会被删除，但公网 /api/files 不再可用）。

> 本次未激活 R2、未创建桶，因此 `deploy:full` 的公网链路**尚未实际执行**；完整 R2 实现仅在本地 Workers Runtime + 本地 R2 模拟绑定中验证。不要把它表述成“公网 R2 已验证”。

### 5.3 迁移到你自己的另一个 Cloudflare 账号/另一个仓库

- `wrangler.jsonc` 与 `wrangler.degraded.jsonc` 中的 `database_id` 指向本项目已创建的 D1；换账号时要 `npx wrangler d1 create <名称>` 并替换 ID。
- 需要更新 `name`、`r2_buckets[].bucket_name`（若要完整模式）与 `workers.dev` 子域；重新用 `wrangler secret put ADMIN_INVITE_CODE` 设置自己的邀请码。
- 当前配置不含任何 API Key、数据库密码或 OAuth Token；鉴权由 Wrangler 本地登录态完成。

---

## 6. API 一览

| Method | Path | 鉴权 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/health` | 公开 | D1 + R2/降级模式体检；返回 limits |
| POST | `/api/auth/register` | 公开 + Origin 校验 | `{displayName,email,password,adminInviteCode?}`；201 + HttpOnly Cookie |
| POST | `/api/auth/login` | 公开 + Origin 校验 | 统一 `INVALID_CREDENTIALS`，不泄露邮箱是否存在 |
| GET | `/api/auth/me` | 可选 | 返回 `{user}` 或 `{user:null}` |
| POST | `/api/auth/logout` | 可选 | 撤销服务端会话，清 Cookie，204 |
| GET / POST | `/api/notes` | 登录 | 列表 / 新建（Zod：标题 1–100、正文 1–5000） |
| GET / PATCH / DELETE | `/api/notes/:id` | 登录 + owner | 仅本人；他人/不存在均 404 `NOTE_NOT_FOUND` |
| GET / POST | `/api/files` | 登录 + owner（+ 完整 R2 模式） | 列表 / multipart 上传；降级模式 503 |
| GET | `/api/files/:id` | 登录 + owner | 流式返回；`?download=1` 强制附件；PDF 也强制附件；降级模式 503 |
| DELETE | `/api/files/:id` | 登录 + owner | 删除 R2 对象 + D1 元数据；降级模式 503 |
| GET | `/api/admin/overview` | 登录 + admin | 汇总指标 + 最近 8 位注册用户（仅公开字段） |

统一错误体：

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "提交的数据未通过校验", "requestId": "…", "details": { "fields": { "password": "…" } } } }
```

请求 ID 同时出现在响应体与 `X-Request-Id` 响应头；API 响应统一 `Cache-Control: no-store`、`X-Content-Type-Options: nosniff`、`X-Frame-Options: DENY`、严格 CSP。静态资源安全响应头由 `public/_headers` 下发。

---

## 7. 安全设计与边界

- **密码**：PBKDF2-HMAC-SHA256，100,000 次迭代，16 字节随机盐，256-bit 派生值，恒定时间比较；数据库中不存明文。Cloudflare Web Crypto PBKDF2 上限为 100,000 次，弱于 OWASP 600k 建议，生产请评估更强方案或外部 IdP。
- **会话**：32 字节随机 token 仅放 `HttpOnly; SameSite=Lax; Path=/; Max-Age=604800` Cookie（HTTPS 下自动 `Secure`）；D1 只存 SHA-256 哈希；登出删除服务端记录；7 天过期。
- **RBAC**：`role` 仅由服务端设置；注册时可选 `adminInviteCode` 与 Worker Secret `ADMIN_INVITE_CODE` 恒定时间比较；普通用户访问管理接口 403；管理员只读概览，不能读取他人笔记/文件。
- **资源归属**：笔记/文件 SQL 均同时匹配 `id` 与 `owner_id`；越权统一 404，避免存在性泄露。
- **CSRF**：非安全方法校验 `Origin` 与请求源一致；Cookie SameSite=Lax 双保险。
- **上传护栏（完整模式）**：`multipart/form-data` 限定；Content-Length 预检 + 2 MiB 上限；仅 PNG/JPEG/WebP/PDF；MIME 与魔数一致；拒绝 SVG/HTML/可执行/伪造类型；每账号 20 个文件、25 MiB 存储；R2 对象键随机生成，不采用用户文件名；对象私有且仅由 Worker 鉴权后读取；D1 元数据失败时补偿删除 R2 对象。
- **敏感配置**：`ADMIN_INVITE_CODE` 只在 Worker Secret（与本地 `.dev.vars`）中；不在前端 bundle、Git 历史、报告或日志；生产环境变量仅非敏感限额/模式。
- **日志**：JSON 行日志仅包含 requestId、method、path、status、durationMs、userId（及非敏感错误码）；测试确认不含密码、token、Cookie、邀请码。
- **演示局限（上线生产前必须补）**：注册/登录无验证码与速率限制；无邮箱验证/找回密码/MFA；无 CAPTCHA/Turnstile；PDF 只验魔数不杀毒；无审计日志持久化与告警；开放注册可能累积垃圾账号/笔记；未实现全局存储总量硬上限。不要在演示站写入真实敏感数据。

---

## 8. 免费额度速览（2026-12-31 查阅官方文档）

| 服务 | 免费额度 | 超出时 | 对本项目的影响 |
| --- | --- | --- | --- |
| Workers Free | 100,000 请求/天；10 ms CPU/次；128 MB 内存；50 子请求；静态资源请求免费且不限量；静态资源文件 20,000/版本、单文件 ≤25 MiB | 当天 1027 错误；CPU 超限通常 1102 | 每日重置 UTC；注册/登录 PBKDF2 与 multipart 解析是 CPU 较重路径，公网降级版已真实跑通，但高并发需观测 CPU；如长期不够需 Workers Paid（$5/月起）或优化 |
| D1 Free | 5,000,000 rows read/天；100,000 rows written/天；5 GB 总存储；10 个库；单库 ≤500 MB；7 天 Time Travel | 免费额度耗尽后查询报错，等到重置或升级 | 笔记/会话写入与后台 COUNT 概览会消耗行读写；小流量演示远低于上限；垃圾账号/笔记会消耗写入配额 |
| R2 Standard Free | 10 GB-month/月；Class A 1,000,000/月；Class B 10,000,000/月；外网流量免费 | **R2 需订阅；超出免费额度按量计费，不会自动停止** | 当前未开通，R2 用量为 0、费用 $0；激活后基础月费 $0/月但需付款方式并授权超额扣费；2027-01-01 起新订阅 Standard 存储单价调整为 $0.0185/GB-month（官方定价页 2026-12-30 更新），其余 Class A $4.50/百万、Class B $0.36/百万；以官方为准 |
| Secrets / 环境变量 | 每 Worker 最多 64 个（vars+secrets 合计），每个 ≤5 KB | 无单独免费产品费用 | 当前仅 `ADMIN_INVITE_CODE` 为 Secret，其余为非敏感 vars |

其他：未启用 Workers Paid，未使用任何第三方付费服务，未启用 Workers Logs 计费型观测；请求日志通过 `wrangler tail` 查看。上线前请在控制台设置 Workers/D1/R2 用量告警与预算，并保留本应用护栏。

---

## 9. 测试与复现

```powershell
# 1) 本地完整模式自动化
npm test                  # Worker 27 + 前端 32
npm run typecheck
npm run build
npm run dev               # 另一个终端
npm run test:e2e          # 完整模式：14 项真实浏览器验证

# 2) 本地完整模式 API 冒烟（可选；读取 .dev.vars 的邀请码，不输出）
$env:ADMIN_INVITE_CODE = ((Get-Content .dev.vars | Where-Object { $_ -match '^ADMIN_INVITE_CODE=' }) -split '=',2)[1]
$env:BASE_URL = "http://localhost:5173"
$env:EXPECT_ASSET_HEADERS = "0"   # Vite dev 不下发 public/_headers；远程运行不要设置此项
npm run smoke:remote

# 3) 公网降级部署
npm run deploy
# 设置生产 Secret（只需一次）
Get-Content .dev.vars | Where-Object { $_ -match '^ADMIN_INVITE_CODE=' } | ForEach-Object { ($_ -split '=',2)[1] } | npx wrangler secret put ADMIN_INVITE_CODE
```

> 上面是全新环境设置 Secret 的示例。本项目当前已部署的 Worker 的生产 `ADMIN_INVITE_CODE` 是在部署时另行随机生成并存放在仓库外备份的独立值，**不等于**本地 `.dev.vars`；远程冒烟/E2E 已用该生产值通过环境变量验证（本地 `.dev.vars` 值只对本地环境有效）。

远程验证（在 DNS 污染网络本机，先另开终端运行 `scripts/doh-tunnel.mjs`，详见脚本头部注释）：

```powershell
$env:BASE_URL="https://stackprobe-demo.stackprobe.workers.dev"
$env:ADMIN_INVITE_CODE="<仅通过环境变量传入的生产 Worker Secret；不是本地 .dev.vars 的值>"
$env:NODE_USE_ENV_PROXY="1"; $env:HTTPS_PROXY="http://127.0.0.1:8788"; $env:HTTP_PROXY="http://127.0.0.1:8788"
$env:SMOKE_RESULT_PATH="docs/evidence/remote/remote-smoke-result.json"
npm run smoke:remote
$env:E2E_PROXY="http://127.0.0.1:8788"
$env:E2E_SCREENSHOT_DIR="docs/evidence/remote/screenshots"
$env:E2E_RESULT_PATH="docs/evidence/remote/e2e-result.json"
npm run test:e2e
```

测试覆盖：

- Worker 27：health 2、认证 6、笔记 4、管理员 2、文件 7、安全 2、降级 2、存储韧性与故障语义 2。
- 前端 32：http 6、format 4、upload 2、auth store 3、notes store 3、health store 5、FilesPage fail-closed 3、AppHeader 导航 2、RegisterPage 文案 2、AdminPage 指标 2。
- 本地 E2E 14：完整 R2 上传预览下载删除、笔记、RBAC、路由守卫、移动端。
- 远程 smoke 11 + E2E 13：真实部署的认证、D1 持久化、越权 404、RBAC 403、降级 401/503、注册页不宣称 R2 可用、顶部导航隐藏文件入口、健康检查延迟/503 时文件入口 fail-closed（不渲染 file-input / file-pick-btn / dropzone，也不显示 Cloudflare R2 文案）、管理概览文件/存储占位、静态 SPA 深链与安全头、移动端无横向溢出。

---

## 10. 可复现与已知限制

- 当前公网是**诚实的降级演示**，不是完整 R2 实测；报告与页面均已明示。
- 本地完整模式结果来自 Miniflare/workerd 对 D1/R2 的本地模拟，并非真实 R2 网络存储；两者 API 一致但不能替代线上 R2 验证。
- 在本机网络，`*.workers.dev` 系统 DNS 被污染；远程验证通过 DoH 得到真实 Cloudflare 边缘 IP，经本机已有代理连接并校验证书（CF-RAY HKG）。用户如打不开链接，请开启代理/远程 DNS 或换正常网络；这不是 Worker 故障。
- 无自动 CI/CD、自定义域名、邮件、支付、反垃圾/限流；这些是生产化清单，不在 Demo 范围内。
- 用户已在对话中提供账号密码，建议立即轮换相关密码，并检查 Cloudflare/GitHub 已连接应用与 OAuth 授权；Wrangler 本地 OAuth 凭据位于用户目录，不在仓库内。

更完整分析、官方来源、成本与生产化建议见独立 HTML 报告。
