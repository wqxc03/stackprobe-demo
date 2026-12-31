# StackProbe 验收契约（最终版）

## 范围变更记录

1. **初版**：完整 R2 公网部署；2026-12-31 实际检查发现 Cloudflare 账号未订阅 R2，激活需有效付款方式与超额计费授权。未代填支付信息，用户明确选择“先部署不含公网 R2 的降级演示”，项目按降级范围完成验收（Worker 27 + 前端 32 的本地测试体系逐步形成；公网降级 smoke 11、E2E 13 通过；`doublecheck_report` 最终 proven）。
2. **最终版（2026-12-31 18:35）**：用户自行完成 R2 订阅激活（订单摘要 $0/月，含 10 GB-month R2 存储、100 万 Class A、1000 万 Class B；页面显示超额费率 $0.015/GB-month、$4.50/M A、$0.36/M B），明确告知“已经激活了”。按此前承诺，将项目切换为真实完整模式并重新完成公网验收。

## 最终目标

在 `D:\AIWork\cloudflare-fullstack-demo` 的 StackProbe 项目上，将 Cloudflare Workers + D1 + R2 完整模式真实部署到 `https://stackprobe-demo.stackprobe.workers.dev`，并使代码、测试证据、README、独立 HTML 报告与 GitHub 仓库和公网实际状态一致。

## 最终范围

- 云资源：复用 D1 `stackprobe-db`（远程 migration 已应用）；创建私有 R2 桶 `stackprobe-demo-files`；Worker `stackprobe-demo` 通过 `wrangler.jsonc` 绑定 D1 `DB` + R2 `FILES` + Assets；保留 Worker Secret `ADMIN_INVITE_CODE`（生产值独立于本地 `.dev.vars`，只在仓库外备份与进程环境变量中使用）。
- 部署脚本：`npm run deploy` 与 `npm run deploy:full` 为完整模式部署（build → 远程 migration → `wrangler deploy`）；`npm run deploy:degraded` 保留为应急降级回退。
- 代码：Vue 3 + TS + Vite + Pinia + Vue Router 前端；Hono + TS 后端（路由/服务/D1 仓储/认证中间件分离）；Web Crypto PBKDF2、D1 会话、私有笔记、管理员 RBAC、真实 R2 上传/预览/下载/删除/配额/魔数校验/补偿清理；降级与存储故障 fail-closed 语义继续保留。
- 文档：README、`docs/spec.md`、`docs/report.template.html`、根目录与仓库内 HTML 报告、`docs/evidence`（含当前完整模式远程 smoke/E2E JSON、日志、截图、deploy-summary、报告预览）。历史降级阶段从未从 Git 删除：其远程 JSON/日志/截图已被最终 full 结果覆盖在当前工作区，完整版本保留在 Git 历史（提交 `1be0393` 及更早）；工作区 `docs/evidence` 根目录仍保留本地降级/红绿测试日志，README/报告已明确这一位置区别。
- 安全与成本：不启用 Workers Paid，不接第三方付费服务；真实 R2 仅在用户已激活订阅与免费额度内使用；不打印/提交密码、OAuth Token、生产邀请码、Cookie；不写入真实用户隐私数据（测试账号为合成 `@example.test`）。

## 验收标准

1. **R2 资源与完整部署**：`wrangler r2 bucket list` 可见 `stackprobe-demo-files`（Standard，创建于 2026-12-31T10:36:12Z 左右）；`npm run deploy` 成功，最终版本 ID / 启动时间 / 上传体积记录在 `docs/evidence/deploy-summary.json`；Wrangler 绑定列表含 `DB` 与 `FILES`，不含 `STORAGE_MODE`。
2. **公网健康**：`GET /api/health` 返回 HTTP 200 `status=ok, mode=full, service=stackprobe-api, runtime=Cloudflare-Workers, environment=production, database=ok, storage=ok`。
3. **公网 API 冒烟（full 分支）11/11**：健康；匿名 401；普通用户注册/Cookie/Secure/HttpOnly/角色不可伪造；重复邮箱 409、弱密码 400、非法 JSON 400、错误 Content-Type 400、跨站 Origin 403；登录/错误凭据统一 401/会话恢复/换 Cookie；D1 笔记创建/列表/PATCH/回读；用户 B 对用户 A 笔记读/改/删 404 且 A 数据不变；真实 R2 PNG 上传 201 → 私有下载 200 且逐字节一致 → 用户 B 读/删 404 → SVG/HTML 415、伪造 PNG 魔数 415、2 MiB+1 413 → PDF 上传 201 → 删除 204 与 404；**真实 R2 每账号配额实测**：连续上传 20 个小 PNG 均 201，第 21 个 409 `FILE_COUNT_LIMIT`，清理 20 个；12×2 MiB + 1 MiB = 25 MiB 接受（13 个文件，usedBytes=26214400），再传小 PNG 413 `STORAGE_QUOTA_EXCEEDED`，之后列表仍为 13，清理后回 0；管理员邀请码/错误邀请码/RBAC 200 vs 403/概览无敏感字段；登出失效/重新登录笔记仍在/清理；SPA 深链 200、CSP 等安全头、未知 API JSON 404。
4. **公网真实 Chrome E2E（full 分支）14/14**，0 浏览器错误：首页健康显示 D1+R2 正常；注册并进入笔记；D1 创建/编辑/刷新回读；第二条笔记二次确认删除；R2 上传测试 PNG+PDF 并加载缩略图；客户端拒绝 SVG 不改变列表；鉴权预览与下载逐字节一致；删除 PDF 后刷新确认 PNG 仍可读；普通用户管理 API 403、匿名 401；普通用户 `/admin` 被路由守卫送回并提示；登出→受保护路由跳转登录→重登录笔记仍在；移动端 390×844 三页无横向溢出且文件缩略图可读；管理员邀请码注册、RBAC 导航、概览真实指标（用户、笔记、文件数 ≥1、对象字节 ≥ 样例 PNG）与最近用户。
5. **本地验证**：`npm test` 27 Worker + 32 前端全部通过；typecheck/build 通过；本地完整模式 E2E 14/14 通过（`docs/evidence/e2e-result.json`）。存储韧性/降级 fail-closed 测试继续通过。
6. **报告与文档**：独立 HTML 报告（根目录 `D:\AIWork\StackProbe-Cloudflare-可行性报告-20261231.html` 与仓库内 `docs/…` 同内容）必须明确结论为“完整 R2 公网已实测通过 / 路线可行”，包含 R2 激活前后经过、架构图（R2 公网实测实线）、实测数据（27/32/14、11/14、0 错误）、真实 R2 公网截图（明确标注本地完整模式与本地模拟区别）、依赖兼容审计、免费额度与超额费用边界（含用户开通时订单摘要与官方费率差异提示）、安全与生产化清单、复现/回退命令、来源。报告需通过 `scripts/verify-report.mjs` 的 Chrome 渲染校验（10 节、7+ 内嵌截图、无外链加载、无控制台/页面错误、锚点有效、桌面与移动无横向溢出）。
7. **仓库与交付**：GitHub main 与本地 HEAD 一致且工作区干净；无 `.dev.vars`/`.wrangler`/`dist`/`node_modules` 入库；扫描所有受跟踪文本无真实邀请码、GitHub token、JWT、私钥、真实个人邮箱；README 说明生产 Secret 与本地 `.dev.vars` 的区别及远程测试环境变量传值方式。
8. **交付记录与最终回复**：完成最终 `doublecheck_report`（verify=true）并保存交付记录；最终回复先给可点击公网链接、HTML 报告入口、GitHub 仓库，说明真实 R2 已验证的能力与当前模式、费用边界（当前免费额度内，超额自动计费）、降级回退仍保留、密码/OAuth 轮换与凭据卫生提醒。

## 失败模式

- 若真实 R2 操作失败：保留失败日志与原始响应，检查 Cloudflare 账户/桶/绑定/权限/版本传播，修复后重新部署并重跑公网 smoke/E2E；不把本地模拟或旧版本证据写成当前成功。
- 若远程测试脚本断言与新版全文/时序不符：修正测试断言并先验证失败原因真实，再重跑；不通过篡改应用结果来制造绿色。
- 若报告/README 仍出现过时降级表述（如“公网 R2 未开通/未启用”“公网 E2E 13/13”等）：视为交付缺陷，必须更新为最终完整模式状态；历史降级证据可保留但明确标注为历史/回退。
- 成本边界：激活 R2 后超额按量自动计费，不自动停；必须如实告知并建议账单告警。当前测试用量为几十 KiB，处于免费额度内。
- 凭据：不输出/不提交密码、OAuth Token、生产邀请码、Cookie。生产邀请码仍只在仓库外备份和进程环境变量中使用。

## 非目标

不替用户修改 R2 订阅/付款方式；不启用 Workers Paid；不接入第三方付费服务；不做自定义域名、邮件验证、MFA、支付、病毒扫描、全局反滥用；不承诺永远 $0（取决于用量与官方价格）；不把本地 Miniflare 结果说成生产实测。
