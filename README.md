# 栈验台 StackProbe

> Vue 3 + TypeScript + Vite 前端，Hono + TypeScript 后端，统一部署在 **Cloudflare Workers**；**Cloudflare D1** 持久化关系数据；**Cloudflare R2** 存储私有文件。公网完整模式已上线并通过真实 R2 验收。

- **公网完整演示（当前）**：<https://stackprobe-demo.stackprobe.workers.dev>
- **GitHub 仓库**：<https://github.com/wqxc03/stackprobe-demo>
- **可行性报告（独立离线 HTML）**：[`docs/StackProbe-Cloudflare-可行性报告-20261231.html`](docs/StackProbe-Cloudflare-可行性报告-20261231.html)；工作区根目录另有一份同内容交付副本
- 当前部署：`mode=full`、`status=ok`、`checks.database=ok`、`checks.storage=ok`；配置 `wrangler.jsonc`（D1 `DB` + R2 `FILES` + Assets），私有桶 `stackprobe-demo-files`；`npm run deploy` 默认发布此完整模式。

### 过程说明（保留诚实记录）

1. 项目初次部署时账号尚未开通 R2，控制台要求付款方式与超额授权；经用户确认先发布过**降级演示**（无 R2 绑定，文件 API 503，前端隐藏文件入口）。对应 `wrangler.degraded.jsonc`、`STORAGE_MODE=degraded` 逻辑保留为故障/应急回退路径。**历史证据位置说明**：早期降级阶段的远程 JSON/日志/截图已被最终 full 模式结果覆盖，完整保留在 Git 历史（提交 `1be0393` 及更早）；当前工作区 `docs/evidence/remote` 只含最终完整模式证据；本地降级与红绿测试日志仍保留在工作区 `docs/evidence` 根目录。
2. 2026-12-31 18:35 左右用户自行完成 R2 订阅激活（订单摘要 $0/月；每月免费 10 GB R2 存储、100 万 Class A、1000 万 Class B；超额费率以结账页为准）。
3. 随后创建私有桶 `stackprobe-demo-files`，使用 `npm run deploy`（完整 `wrangler.jsonc`）重新部署；真实公网 API 冒烟 **11/11**、真实 Chrome 公网 E2E **14/14** 通过，真实 R2 上传/读取/跨用户隔离/格式与容量限制/删除全部实测。

---

## 1. 当前状态（2026-12-31 最终）

| 能力 | 本地完整模式（本地模拟绑定） | 公网 `workers.dev`（真实 Cloudflare） |
| --- | --- | --- |
| Vue 3 页面 + 路由守卫 + Pinia | 通过，Playwright 桌面 1440 / 移动 390 | 通过，真实 Chrome E2E，桌面 1440 / 移动 390 |
| Hono `/api/*` + 同域静态 Assets | 通过 | 通过（`runtime=Cloudflare-Workers`） |
| 注册、登录、登出、PBKDF2、D1 会话 | 通过 | 通过 |
| 私有笔记 CRUD + 跨账号隔离 | 通过 | 通过（刷新/重新登录后 D1 数据仍在） |
| 管理员邀请码 Secret + RBAC 403 | 通过 | 通过（Worker Secret 已配置） |
| D1 SQL migrations | 1 个 migration | 远程 `0001_init.sql` 已应用 |
| R2 真实上传 / 预览 / 下载 / 删除 | 通过，本地 R2 模拟绑定 | **通过，真实 R2 私有桶**；PNG/PDF 上传、逐字节回读、跨用户 404、SVG/HTML/伪造类型/超限拒绝、删除清理 |
| `GET /api/health` | `status=ok, mode=full, database=ok, storage=ok` | `status=ok, mode=full, database=ok, storage=ok` |

自动化结果（最终）：Worker 集成测试 **27/27**、前端单测 **32/32**、本地完整模式浏览器 E2E **14/14**、远程 API 冒烟 **11/11**（full 分支）、远程 Chrome E2E **14/14**（full 分支，0 浏览器错误）。完整证据在 [`docs/evidence/`](docs/evidence/)。

> 公网测试从本机执行时使用了 Clash 代理 + [`scripts/doh-tunnel.mjs`](scripts/doh-tunnel.mjs)：本机系统 DNS 将 `*.workers.dev` 污染为无关 IP，直连 Chrome 会报 `ERR_SSL_VERSION_OR_CIPHER_MISMATCH`。脚本仅在本机用 DoH 解析真实 Cloudflare 边缘 IP，再经已有代理 CONNECT 并验证 TLS 证书；不参与应用运行，不修改系统设置。普通公网环境或开启代理远程 DNS 的浏览器可直接访问。
>
> 远程运行的 `ADMIN_INVITE_CODE` 是**生产 Worker Secret**，在部署时单独随机生成并仅保存在部署者本机仓库外；它与本地 `.dev.vars` 的值**不同**。远程冒烟/E2E 通过进程环境变量传入生产值（不写入仓库/报告/日志）；本地 `.dev.vars` 只用于本地开发。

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
│  └─ types/api.ts, App.vue, main.ts
├─ worker/                      Hono + TypeScript 后端（Workers）
│  ├─ index.ts, app.ts          默认导出 Worker handler；中间件、路由装配、onError
│  ├─ routes/                   health / auth / notes / files / admin（薄路由层）
│  ├─ middleware/               auth（可选/强制/管理员/存储开关）、csrf、request-context
│  ├─ services/                 auth / note / file / admin 业务逻辑
│  ├─ repositories/             users / sessions / notes / uploads / admin 的 D1 访问
│  ├─ lib/                      AppError、日志、校验、Web Crypto、上传策略、storage mode
│  └─ types.ts
├─ migrations/0001_init.sql     D1 SQL migration：users / sessions / notes / uploads + 索引
├─ tests/worker/                workerd 内集成测试（@cloudflare/vitest-plugin；D1/R2 模拟）
├─ tests/frontend/              Vitest + happy-dom 组件/Store 测试
├─ tests/fixtures/              样例 PNG/PDF（本地与远程 E2E）
├─ scripts/
│  ├─ e2e.mjs                   真实 Chrome E2E（自动识别 full/degraded 目标）
│  ├─ smoke-remote.mjs          API 冒烟（full 断言真实 R2；degraded 断言 503）
│  ├─ doh-tunnel.mjs            可选：本机受污染 DNS 环境下的验证隧道
│  ├─ build-report.mjs          从证据 JSON 与压缩截图生成独立 HTML 报告
│  └─ verify-report.mjs         用 Chrome 校验报告（图片内嵌、锚点、链接、移动端）
├─ docs/
│  ├─ spec.md                   最终验收契约与范围变更记录
│  ├─ report.template.html      报告模板（占位符由 build-report 注入）
│  ├─ StackProbe-Cloudflare-可行性报告-20261231.html
│  └─ evidence/                 本地/远程测试日志、JSON 结果、脱敏截图、报告预览
├─ public/                      favicon.svg、_headers（静态资源 CSP 等安全头）
├─ wrangler.jsonc               **当前完整模式**：D1 DB + R2 FILES + Assets + 限额 vars
├─ wrangler.degraded.jsonc      应急降级回退：无 R2 binding，STORAGE_MODE=degraded
├─ worker-configuration.d.ts    Wrangler 生成的 Workers Runtime / Binding 类型
├─ vite.config.ts / vitest.*.config.ts / tsconfig.*.json
├─ package.json / package-lock.json / .npmrc
└─ .dev.vars.example            仅示例；.dev.vars 永不提交
```

---

## 3. 技术栈与依赖兼容性

### 运行时版本

- 开发机：Windows / Node **v26.15.0**（Wrangler 要求 ≥22.19.0）/ npm 11.4.2 / Git 2.56.1 / 本机 Chrome。
- 生产：Cloudflare Workers Runtime（`/api/health` 真实返回 `runtime: "Cloudflare-Workers"`）。
- 生产 Worker 不依赖 Node 内置模块、`fs`、`child_process`、长驻进程或本地文件系统。

### 依赖审计

| 依赖 | 固定版本 | 用途 | Workers 兼容性 / 结论 |
| --- | --- | --- | --- |
| `vue` | 3.5.48 | 前端 UI | 浏览器侧；静态构建，兼容 |
| `vue-router` | 5.7.7 | SPA 路由 | 浏览器侧；支持 Vue 3.5 / Vite 8 |
| `pinia` | 4.1.1 + `@vue/devtools-api` 8.2.1 | 前端状态 | 浏览器侧；Pinia 4 需要显式 devtools-api peer |
| `vite` | 8.4.6 | 构建/开发 | 仅开发构建；Node ^20.19 或 ≥22.12 |
| `@vitejs/plugin-vue` | 6.1.2 | Vue SFC 编译 | 支持 Vite 8 / Node 26 |
| `hono` | 5.0.7 | 后端 API 路由 | Web 标准 Request/Response，Workers 原生兼容 |
| `zod` | 4.6.7 | 输入校验 | 纯 TS，无 Node 原生模块；Cloudflare 限制文档提示 Workers 用 ≥4.5.0（内存优化） |
| Web Crypto | Workers 内置 | PBKDF2-SHA256(100k)、SHA-256、CSPRNG | 原生 API；不引入 bcrypt/argon2 原生模块 |
| `wrangler` | 4.177.0 | D1 migrations / secret / deploy | Node ≥22.19；`npm run deploy` 在免费账号成功部署完整模式 |
| `@cloudflare/vite-plugin` | **1.72.4**（`latest-1`） | Vite ↔ Workers 开发/构建 | **不选 latest 2.2.3**：v2 只读 `cloudflare.config.ts` 且必须 `cf deploy`，不能 `wrangler deploy`；用户要求 Wrangler，故固定 1.72.4（peer：Vite ^6.1/^7/^8 + wrangler ^4.176.1） |
| `@cloudflare/vitest-plugin` | 1.13.2 | workerd 内集成测试 | 官方新包，替代已弃用 `@cloudflare/vitest-pool-workers`；支持 Vitest ^4.1.0/^5 |
| `vitest` / `happy-dom` / Vue Test Utils | 4.1.12 / 21.0.4 / 2.6.0 | 单测/集成测试 | 仅开发期；worker 测试在 workerd 内运行，前端组件测试在 happy-dom |
| `typescript` / `vue-tsc` | 5.9.3 / 3.4.5 | 类型检查 | 固定成熟 TS 5.9，未采用 7.x 原生重写；仅开发期 |
| `playwright-core` | 1.66.1 | 真实 Chrome E2E / 报告渲染校验 | 仅验证工具，使用已安装 Chrome，不打包进 Worker |

### 已发现的版本坑与处理

1. **官方最新 Vite 插件 v2 与 Wrangler 部署要求冲突**：安装 `@cloudflare/vite-plugin@2.2.3` 时构建报错“Found wrangler.jsonc but no cloudflare.config.ts…”。官方 v2 迁移文档明确 v2 用 `cloudflare.config.ts` + `cf deploy`，Wrangler 不能部署 v2 产物。按 npm `latest-1` 固定 1.72.4，保留 `wrangler deploy` + `wrangler.jsonc` 工作流。
2. **`@cloudflare/vitest-pool-workers` 已弃用**（npm 警告），改用 `@cloudflare/vitest-plugin@1.13.2`。
3. **npm 11.4.2 的 peer 仲裁崩溃**（`Cannot read properties of null (reading 'edgesOut')`）：项目 `.npmrc` 设置 `legacy-peer-deps=true`，所有 peer 范围已人工核对；`npm install` 可复现。
4. `create-cloudflare@3.0.0` 已退休（提示改用 `cf init`），因此按官方 Vite 插件 + Vue 指南手工搭建。

---

## 4. 快速开始

前置：Node ≥ 22.19、npm、Chrome（仅 E2E 需要）。

```powershell
npm install
Copy-Item .dev.vars.example .dev.vars
# 编辑 .dev.vars，把 ADMIN_INVITE_CODE 改为随机长字符串（仅本地开发/测试使用，不要提交）
npm run dev          # 应用本地 D1 migration，启动 Vite + 本地 Workers Runtime（本地 R2 模拟）
```

打开 <http://localhost:5173>。`npm run dev` 使用本地 D1/R2 模拟绑定，不访问远端资源。

### 常用脚本

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 本地完整模式（Vite + Cloudflare Vite plugin；本地 D1 migration + 本地 R2 模拟） |
| `npm run build` | `typecheck` + `vite build`，输出 `dist/worker` 与 `dist/client` |
| `npm run preview` | 构建后预览构建产物 |
| `npm test` | Worker 集成测试（27）+ 前端单测（32） |
| `npm run test:e2e` | 真实 Chrome E2E；自动读取目标 `/api/health` 的 `mode`，适配完整/降级两种目标 |
| `npm run smoke:remote` | 远程 API 冒烟（需环境变量 `BASE_URL`、生产 `ADMIN_INVITE_CODE`） |
| `npm run db:migrate:local` / `db:migrate:remote` | 应用 D1 SQL migrations |
| `npm run deploy` | **当前默认完整部署**：build → 远程 migration → `wrangler deploy`（完整 `wrangler.jsonc`，D1 + R2 + Assets） |
| `npm run deploy:full` | `npm run deploy` 的别名（完整模式） |
| `npm run deploy:degraded` | **应急降级回退**：部署 `wrangler.degraded.jsonc`（无 R2 绑定，`STORAGE_MODE=degraded`，文件 API 503） |
| `npm run build-report` / `verify-report` | 生成独立 HTML 报告并用真实 Chrome 校验数字资源内嵌、锚点、链接、控制台错误与移动端无横向溢出 |

> E2E / 冒烟脚本需要 `ADMIN_INVITE_CODE`：本地 E2E 自动从被 `.gitignore` 排除的 `.dev.vars` 读取；**远程运行必须通过进程环境变量传入生产 Worker Secret**。本项目部署时单独生成的生产 Secret 与仓库内本地 `.dev.vars` 的值不同（生产值仅保存在部署者本机仓库外）；不要把本地 `.dev.vars` 的值当成生产邀请码。`.dev.vars`、`.wrangler/`、`dist/`、`node_modules/` 均已忽略。

---

## 5. 两种部署模式

### 5.1 完整公网模式（当前部署，已实测）

- 配置：[`wrangler.jsonc`](wrangler.jsonc)
- 绑定：D1（`DB` → `stackprobe-db`，远程 migration 已应用）、R2（`FILES` → 私有桶 `stackprobe-demo-files`，Standard 存储类，创建于 2026-12-31T10:36:12Z）、Workers Static Assets（Vue 构建产物）、非敏感 vars、Worker Secret `ADMIN_INVITE_CODE`。
- Worker：`stackprobe-demo`；公网 URL：<https://stackprobe-demo.stackprobe.workers.dev>。
- `npm run deploy` 为默认完整部署（构建 → 远程 D1 migration → `wrangler deploy` 读取完整配置）；`npm run deploy:full` 等价。
- 健康检查：`GET /api/health` → `status: "ok"`、`mode: "full"`、`database: "ok"`、`storage: "ok"`。
- `/api/files/*`：已登录用户可上传（PNG/JPEG/WebP/PDF ≤2 MiB，MIME+魔数校验）、列表、鉴权预览/下载与删除；R2 对象私有，仅经 Worker 鉴权流式返回。管理员不能读取他人私有文件（404）。
- 降级发布初期用户完成的 R2 激活：订单摘要 **$0 / 月**，包含每月 10 GB-month R2 存储（Standard）、100 万 Class A、1000 万 Class B；外网出口免费。用户结账页显示超额费率 **$0.015/GB-month 存储、$4.50/百万 Class A、$0.36/百万 Class B**；官方定价页同时提示 2027-01-01 起新订阅 Standard 存储单价调整为 $0.0185/GB-month、既有订阅有过渡条款，最终以官方页面/账单为准。
- **当前费用与用量**：处于免费额度内，当前无额外用量费用（$0 用量）；R2 中仅保留少量 E2E 测试样例 PNG（约几十 KiB），D1 中为合成 `@example.test` 演示账号/笔记。R2 超额会按量自动计费、不会自动停止——请设置账单/用量告警并保留应用配额。

### 5.2 应急降级回退（脚本保留，当前未部署）

- 配置：[`wrangler.degraded.jsonc`](wrangler.degraded.jsonc)，命令 `npm run deploy:degraded`。
- 无 `r2_buckets` 绑定；`STORAGE_MODE="degraded"`；使用预构建 `dist/worker/index.js` + `dist/client`。
- 行为：`/api/health` HTTP 200 `status=degraded, mode=degraded, checks.storage=disabled`；`/api/files/*` 匿名 401、已登录 503 `STORAGE_UNAVAILABLE`；首页/拓扑/文件柜/注册页/导航/管理概览明确提示 R2 停用并隐藏文件入口；认证、D1 笔记、管理员概览继续可用。早期降级版的远程 JSON/日志/截图已被最终 full 结果覆盖，完整保留在 Git 历史（提交 `1be0393` 及更早）；当前工作区 `docs/evidence/remote` 仅含最终完整模式 `remote/e2e-result.json`（14/14）等结果；本地降级与红绿日志仍在 `docs/evidence` 根目录。
- 恢复完整模式：`npm run deploy`。D1 数据与 R2 已上传对象均保留。
- 注意：生产 `ADMIN_INVITE_CODE` Secret 在降级/完整切换间保持；两种部署共用同一 Worker 名。

### 5.3 部署流程与换账号

1. 确保已 `npx wrangler login`；账号已开通 R2（需已验证邮箱 + 有效付款方式/账单资料；R2 订阅为 $0/月基础 + 超额按量计费）。
2. 创建私有桶（当前账号已完成一次）：`npx wrangler r2 bucket create stackprobe-demo-files`。
3. 设置/更新 Secret：`npx wrangler secret put ADMIN_INVITE_CODE`（当前账号已配置生产值；换账号时重新设置）。
4. 部署：`npm run deploy`；验证 `/api/health` 为 `status=ok, mode=full, storage=ok`。
5. 换账号：更新 `wrangler.jsonc` 与 `wrangler.degraded.jsonc` 的 D1 `database_id`、Worker `name`、R2 `bucket_name`、workers.dev 子域。

---

## 6. API 一览

| Method | Path | 鉴权 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/health` | 公开 | D1 + R2 健康探测（完整模式只读 `R2.head`）；返回 limits、mode、checks |
| POST | `/api/auth/register` | 公开 + Origin | `{displayName,email,password,adminInviteCode?}`；201 + HttpOnly Cookie |
| POST | `/api/auth/login` | 公开 + Origin | 统一 `INVALID_CREDENTIALS`，不泄露邮箱是否存在 |
| GET | `/api/auth/me` | 可选 | `{user}` 或 `{user:null}` |
| POST | `/api/auth/logout` | 可选 | 撤销服务端会话，清 Cookie，204 |
| GET / POST | `/api/notes` | 登录 | 列表 / 新建（Zod：标题 1–100、正文 1–5000） |
| GET / PATCH / DELETE | `/api/notes/:id` | 登录 + owner | 仅本人；他人/不存在均 404 `NOTE_NOT_FOUND` |
| GET / POST | `/api/files` | 登录 + owner（+ full 存储可用） | 列表（D1 元数据）/ multipart 上传至真实 R2 |
| GET | `/api/files/:id` | 登录 + owner | R2 私有对象经 Worker 流式返回；`?download=1` 强制附件；PDF 也强制附件 |
| DELETE | `/api/files/:id` | 登录 + owner | 删除 R2 对象 + D1 元数据 |
| GET | `/api/admin/overview` | 登录 + admin | 汇总指标 + 最近 8 位注册用户（仅公开字段） |

统一错误体：

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "提交的数据未通过校验", "requestId": "…", "details": { "fields": { "password": "…" } } } }
```

请求 ID 同时出现在响应体与 `X-Request-Id`；API 响应统一 `Cache-Control: no-store`、`X-Content-Type-Options: nosniff`、`X-Frame-Options: DENY`、严格 CSP。静态资源安全响应头由 `public/_headers` 下发。

---

## 7. 安全设计与边界

- **密码**：PBKDF2-HMAC-SHA256，100,000 次迭代，16 字节随机盐，256-bit 派生值，恒定时间比较；数据库不存明文。100k 是 Workers Web Crypto PBKDF2 上限，生产建议评估更强方案或外部 IdP。
- **会话**：32 字节随机 token 只放 `HttpOnly; SameSite=Lax; Path=/; Max-Age=604800` Cookie（HTTPS 自动 `Secure`）；D1 只存 SHA-256 哈希；登出删除服务端记录；7 天过期。
- **RBAC**：`role` 仅服务端设置；注册可选 `adminInviteCode` 与 Worker Secret 恒定时间比较；普通用户管理接口 403；管理员只读概览，不能读取/修改他人私人笔记或文件（404）。
- **资源归属**：笔记/文件 SQL 同时匹配 `id` 与 `owner_id`；越权统一 404，避免存在性泄露。
- **CSRF**：非安全方法校验 Origin 与请求源一致；Cookie SameSite=Lax 双保险。
- **上传护栏（完整模式，真实 R2 已验证）**：`multipart/form-data` 限定；Content-Length 预检 + 2 MiB 上限；仅 PNG/JPEG/WebP/PDF；MIME 与魔数一致；拒绝 SVG/HTML/可执行/伪造类型；每账号 20 文件 / 25 MiB；对象键随机生成，不采用用户文件名；R2 桶私有且仅由 Worker 鉴权读取；D1 写入失败补偿删除 R2 对象。
- **失败关闭（fail-closed）与故障语义**：
  - 降级回退配置 `STORAGE_MODE=degraded` → health 200 degraded / storage disabled；已登录文件 API 503；即使误留 R2 绑定也强制禁用。
  - 完整模式缺少 `FILES` 绑定或 R2 `head` 抛错 → health **503**、`mode=full`、`status=degraded`、`storage=error`（不伪装成健康降级）；上传/下载/删除把 R2 I/O 异常映射为通用 **503 `STORAGE_UNAVAILABLE`**（不泄露内部信息、不新增孤立元数据、既有数据不丢）；R2 故障期间 D1 元数据列表保持 200 可读。
  - 前端只有健康检查确认 `status=ok && mode=full && database=ok && storage=ok` 后才渲染上传控件/文件输入/拖放区与“Cloudflare R2”指标；健康检查进行中、失败、存储异常时显示 `files-unavailable` 说明并隐藏所有上传入口。注册页、顶部导航、管理概览也按存储状态降级（不宣称上传到 R2、隐藏文件入口、显示“已停用/未开通”占位）。均有组件/Store/Worker 集成测试；公网远程 E2E 在完整模式实测真实 R2 全流程。
- **敏感配置**：`ADMIN_INVITE_CODE` 只在 Worker Secret（及本地 `.dev.vars`）中；不在前端 bundle、Git 历史、报告或日志；生产环境变量仅 `ENVIRONMENT` 与限额 vars。
- **日志**：JSON 行日志只包含 requestId、method、path、status、durationMs、userId（及非敏感错误码）；测试确认不含密码、token、Cookie、邀请码；内部异常不返回堆栈。
- **演示局限（上线生产前必须补）**：注册/登录无验证码与速率限制；无邮箱验证/找回密码/MFA；无审计日志检索与持久告警；PDF 只验魔数不杀毒；开放注册可能累积垃圾账号/笔记；无全局存储总量硬上限。不要在演示站写入真实敏感数据。
- **R2 费用边界**：已激活 R2 订阅，当前在免费额度内；超出 10 GB-month / 100 万 Class A / 1000 万 Class B 后按量计费，不会自动停机。请在 Cloudflare 设置账单/用量告警并保留/增强应用配额。

---

## 8. 免费额度速览（2026-12-31 查阅官方文档）

| 服务 | 免费额度 | 超出时 | 当前实际状态 / 提醒 |
| --- | --- | --- | --- |
| Workers Free | 100,000 请求/天；10 ms CPU/次；128 MB 内存；50 子请求/次；静态资源请求免费不限量；静态资源文件 20,000 个/版本、单文件 ≤25 MiB | 每日请求耗尽 1027；CPU 超限通常 1102；免费套餐不会自动转付费 | 当前请求远低于额度；PBKDF2 100k 与 multipart 解析是最重 CPU 路径，公网注册/登录/上传已实际通过；高并发需观测 CPU；需要更高额度时 Workers Paid $5/月起。 |
| D1 Free | 5,000,000 行读取/天；100,000 行写入/天；5 GB 总存储；10 个库；单库 ≤500 MB；7 天 Time Travel | 日读写或存储超限：D1 查询失败，需等 UTC 重置、清理或升级 | 当前仅合成测试数据；每次笔记/会话/上传元数据写入消耗行写；垃圾注册/重复登录会消耗写入，需限流与定期清理。 |
| R2 Standard | 已开通：10 GB-month/月；Class A 1,000,000/月；Class B 10,000,000/月；外网出口免费（仅 Standard 适用） | **按量计费，不会自动停止**：用户结账页超额费率 $0.015/GB-month 存储、$4.50/百万 Class A、$0.36/百万 Class B；官方定价页提示 2027-01-01 起新订阅 Standard 存储单价 $0.0185/GB-month、既有订阅有过渡条款 | 当前 R2 仅保存少量 E2E 样例 PNG（几十 KiB），用量/费用远在免费额度内；**必须设置账单/用量提醒**。完整模式应用护栏：单文件 2 MiB、每账号 20 文件/25 MiB、四种格式；开放注册前建议增加全局总量与反滥用。 |
| Secrets / 环境变量 | 每 Worker 最多 64 个变量+Secret，单个 ≤5 KB | 超 64 个需合并 | 生产 Secret：`ADMIN_INVITE_CODE` 1 个；vars：ENVIRONMENT 与三个限额。 |

主要来源：<https://developers.cloudflare.com/workers/platform/limits/>、<https://developers.cloudflare.com/workers/platform/pricing/>、<https://developers.cloudflare.com/d1/platform/pricing/>、<https://developers.cloudflare.com/d1/platform/limits/>、<https://developers.cloudflare.com/r2/pricing/>、<https://developers.cloudflare.com/r2/platform/limits/>、<https://developers.cloudflare.com/r2/get-started/>。Cloudflare 可能调整价格/免费额度，以控制台与官方页面为准；未启用 Workers Paid，未使用第三方付费服务。

---

## 9. 测试与复现

```powershell
# 1) 本地完整模式自动化（59 项）
npm test                  # Worker 27 + 前端 32
npm run typecheck
npm run build
npm run dev               # 另一个终端
npm run test:e2e          # 完整模式：14 项真实浏览器验证（本地 D1/R2 模拟绑定）

# 2) 本地完整模式 API 冒烟（可选；读取 .dev.vars 的本地邀请码，不输出）
$env:ADMIN_INVITE_CODE = ((Get-Content .dev.vars | Where-Object { $_ -match '^ADMIN_INVITE_CODE=' }) -split '=',2)[1]
$env:BASE_URL = "http://localhost:5173"
$env:EXPECT_ASSET_HEADERS = "0"   # Vite dev 不下发 public/_headers；远程运行不要设置
npm run smoke:remote

# 3) 公网完整部署（当前账号 R2 已激活、桶已创建、生产 Secret 已配置）
npm run deploy
# 应急降级回退：npm run deploy:degraded；恢复完整：npm run deploy
```

远程验证（本机 DNS 污染环境先另开终端运行 `scripts/doh-tunnel.mjs`；详见脚本头部注释）：

```powershell
$env:BASE_URL="https://stackprobe-demo.stackprobe.workers.dev"
$env:ADMIN_INVITE_CODE="<仅通过环境变量传入的生产 Worker Secret；不是本地 .dev.vars 的值>"
$env:NODE_USE_ENV_PROXY="1"; $env:HTTPS_PROXY="http://127.0.0.1:8788"; $env:HTTP_PROXY="http://127.0.0.1:8788"
$env:SMOKE_RESULT_PATH="docs/evidence/remote/remote-smoke-result.json"
npm run smoke:remote        # 当前应输出 (mode=full) 11/11，真实 R2 上传/回读/删除
$env:E2E_PROXY="http://127.0.0.1:8788"
$env:E2E_SCREENSHOT_DIR="docs/evidence/remote/screenshots"
$env:E2E_RESULT_PATH="docs/evidence/remote/e2e-result.json"
npm run test:e2e            # 当前应输出 14/14 against workers.dev，mode=full
```

测试覆盖（最终）：

- Worker 27：health 2、认证 6、笔记 4、管理员 2、文件 7、安全 2、降级 2、存储韧性与故障语义 2。
- 前端 32：http 6、format 4、upload 2、auth store 3、notes store 3、health store 5、FilesPage fail-closed 3、AppHeader 导航 2、RegisterPage 文案 2、AdminPage 指标 2。
- 本地 E2E 14：本地完整 R2 模拟文件上传/预览/下载/删除、D1 笔记、RBAC、路由守卫、移动端、0 浏览器错误。
- 远程 smoke 11（full 分支）+ 远程 E2E 14（full 分支）：真实公网 Worker + 真实 D1 + **真实 R2** 的注册/登录/Cookie/CSRF/校验、笔记 CRUD 与跨用户 404、PNG/PDF 上传并逐字节回读、跨用户文件读/删 404、SVG/HTML/伪造类型与 2MiB+1 拒绝、**真实 R2 每账号配额边界实测**（20 个文件后第 21 个 → 409 `FILE_COUNT_LIMIT`；12×2MiB+1MiB=25MiB 接受后再传 → 413 `STORAGE_QUOTA_EXCEEDED`；测试对象全部清理）、管理员概览真实文件/对象指标（`files>=1`、`storageBytes>=样例 PNG 大小`）、公网 SPA 深链/安全头、390px 移动端无横向溢出、0 浏览器错误。
- 历史降级证据（早期远程 11/13 等）完整保留在 Git 历史（提交 `1be0393` 及更早）；工作区当前 `docs/evidence/remote/*.json`、日志与截图均为完整模式 full 结果，本地红绿/降级测试日志仍保留在 `docs/evidence` 根目录。

---

## 10. 可复现与已知限制

- **当前公网为完整模式**：`/api/health` 返回 `status=ok, mode=full, storage=ok`；真实 R2 桶 `stackprobe-demo-files` 已创建并挂载。此前降级版仅作为历史/应急回退保留。
- R2 订阅由用户于 2026-12-31 激活（$0/月基础，免费额度见第 8 节）；当前仍处于免费额度内，但 R2 超额按量自动计费，请设置账单告警。
- D1 中保留了若干合成 `@example.test` 测试账号、测试笔记与 E2E 上传的样例 PNG 元数据；R2 桶中保留少量 E2E 样例 PNG（约几十 KiB）。它们是演示数据，不包含真实用户信息；上线前可清理。
- 本地完整模式结果来自 Miniflare/workerd 对 D1/R2 的本地模拟；**公网完整模式结果来自真实 Cloudflare Workers + 真实 D1 + 真实 R2**（2026-12-31 远程 full 冒烟 11/11、E2E 14/14）。
- 在本机网络，`*.workers.dev` 系统 DNS 被污染；远程验证通过 DoH 得到真实 Cloudflare 边缘 IP，经本机已有代理连接并校验证书（CF-RAY HKG）。用户如打不开链接，请开启代理/远程 DNS 或换正常网络；这不是 Worker 故障。
- 无自动 CI/CD、自定义域名、邮件验证、找回密码、MFA、验证码/限流、恶意文件扫描、全局配额与持久审计告警；这些是生产化清单，不在 Demo 范围内。
- 用户已在对话中提供账号密码，建议立即轮换相关密码，并检查 Cloudflare/GitHub 已连接应用与 OAuth 授权；Wrangler 本地 OAuth 凭据位于用户目录，不在仓库内。

更完整分析、官方来源、实际费用与生产化建议见独立 HTML 报告。
