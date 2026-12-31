# StackProbe 验收契约（范围变更记录）

- 初版规格：完整 R2 公网部署；但 2026-12-31 在 Cloudflare 账号实际检查时发现 R2 未订阅，开通页要求银行卡/PayPal 并授权超出免费额度按量计费。未代填支付信息，向用户说明后，用户明确选择：**“先部署不含公网 R2 的降级演示”**。
- 目标（修订后）：公网发布 Workers + D1 降级全栈 Demo（认证、笔记、管理员 RBAC），公网 `mode=degraded`、`storage=disabled`、文件 API 503；完整 R2 私有文件模块保留在源码/配置/本地测试并在本地完整模式（本地 D1/R2 模拟绑定）验证；交付独立中文 HTML 可行性报告、GitHub 仓库与可复现证据。
- 范围：`src/` 前端、`worker/` 后端、`migrations/`、`tests/`、`scripts/`、`wrangler.jsonc`（完整）、`wrangler.degraded.jsonc`（降级公网）、`docs/evidence/`、根目录报告。
- 非目标：不代替用户添加支付方式或开通 R2；不将本地 R2 模拟结果表述为公网 R2 实测；不启用 Workers Paid；不接第三方付费服务；不做自定义域名、邮件验证、找回密码、MFA、支付。
- 验收：
  1. 本地完整模式：`npm test` 全绿（Worker 27 + 前端 32），typecheck/build 通过；`npm run dev` + `npm run test:e2e` 14/14。二次/三次复核新增：完整模式缺少 FILES 或 R2 I/O 抛错时，health 返回 503 / `mode=full` / `storage=error`（不伪装健康降级），文件上传/下载/删除返回通用 503 `STORAGE_UNAVAILABLE` 且无内部泄露、无新增孤立元数据，D1 元数据列表仍可读；前端只在确认 `status=ok && mode=full && database=ok && storage=ok` 后显示上传控件，健康检查 pending/503 时显示 `files-unavailable` 且不出现 `file-input`、`file-pick-btn`、`.dropzone` 或 “Cloudflare R2” 文案；注册页在 pending/降级时不宣称上传到 R2，顶部导航隐藏文件入口，管理概览用“已停用/未开通”占位，并由 RegisterPage/AppHeader/AdminPage 组件测试与远程 E2E 断言锁定。
  2. 公网降级：`npm run deploy` 可重复执行并产出 workers.dev URL；远程 API 冒烟 11/11；真实 Chrome 远程 E2E 13/13（额外覆盖注册页/导航/管理概览的 R2 诚实文案与健康检查延迟/503 时入口 fail-closed）；`/api/health` 返回 HTTP 200 `status=degraded, mode=degraded, database=ok, storage=disabled`；`/api/files/*`（含 `GET :id?download=1`）匿名 401、已登录 503 `STORAGE_UNAVAILABLE`，无内部信息泄露。
  3. 页面在首页/拓扑/文件柜明确展示降级状态，文件柜不渲染上传控件；认证、D1 笔记、管理员概览在公网可用。
  4. `ADMIN_INVITE_CODE` 以 Worker Secret 保存；不在前端 bundle、Git 历史、日志、报告中出现明文密码、令牌或邀请码。
  5. 仓库推送到 GitHub（wqxc03/stackprobe-demo），独立离线 HTML 报告给出诚实结论、架构、依赖兼容性、实际证据、免费额度与超限说明、复现和 R2 激活切换步骤。
- 失败模式：401/403/404、过期会话、日志脱敏、R2 补偿删除/配额/魔数等均有本地测试；降级模式误挂 R2 绑定仍禁用文件 API，有测试；公网 R2 不可用时不伪造成功；本机 DNS 污染导致直连失败时，以真实 Cloudflare IP + TLS 校验验证并如实披露。
- 优先级：诚实披露与安全正确 > 真实公网验证 > 免费套餐边界透明 > 可复现与视觉完成度。
