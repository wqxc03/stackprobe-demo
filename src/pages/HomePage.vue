<script setup lang="ts">
import { computed } from "vue";
import { useRoute } from "vue-router";
import { useAuthStore } from "../stores/auth";
import { useHealthStore } from "../stores/health";
import Icon from "../components/Icon.vue";
import StatusPill from "../components/StatusPill.vue";
import TopologyDiagram from "../components/TopologyDiagram.vue";

const auth = useAuthStore();
const health = useHealthStore();
const route = useRoute();

const deniedNotice = computed(() => route.query.denied === "admin");
const maxUploadMiB = computed(() => health.limits.maxUploadBytes / (1024 * 1024));
const maxStorageMiB = computed(() => health.limits.maxStoragePerUserBytes / (1024 * 1024));

const liveLabel = computed(() => {
  if (health.isHealthy) return "D1 + R2 绑定正常";
  if (health.isDegraded) return "核心在线 · R2 未开通";
  if (health.loading || health.checkedAt === null) return "正在探测绑定";
  return "健康检查不可用";
});
const liveTone = computed(() => {
  if (health.isHealthy) return "success";
  if (health.isDegraded) return "warn";
  if (health.loading || health.checkedAt === null) return "neutral";
  return "danger";
});

// Fail closed: never claim R2/file features are online unless a full healthy
// probe has confirmed mode=full with storage=ok.
const storageBlocked = computed(() => !health.isStorageAvailable);
const storagePending = computed(() => health.checkedAt === null || health.loading);
const blockedTitle = computed(() => {
  if (health.isDegraded) return "降级演示：R2 未开通，文件功能不可用。";
  if (storagePending.value) return "正在确认 R2 存储状态，文件入口暂不显示。";
  return "R2 存储状态异常，文件功能暂时隐藏。";
});
const blockedDetail = computed(() => {
  if (health.isDegraded) {
    return "当前公网仅开放认证、D1 私有笔记与管理员 RBAC。R2 代码和本地绑定测试已就绪；激活 R2 订阅并建桶后，可切换到完整版。";
  }
  if (storagePending.value) {
    return "健康检查尚未完成。在确认 mode=full 且 storage=ok 之前，总览不会声称 R2 在线，也不会展示上传或文件柜入口。";
  }
  return "健康检查未通过或网络异常，无法确认完整 R2 可用。文件入口已隐藏；认证、D1 笔记与管理员概览不受影响，请稍后重新检测。";
});
const healthEndpointNote = computed(() => {
  if (health.isDegraded) return "D1 ok · storage disabled";
  if (health.isStorageAvailable) return "D1 + R2 绑定体检";
  return storagePending.value ? "等待健康检查确认" : "storage error · 入口隐藏";
});
const fileGroupLabel = computed(() => {
  if (health.isDegraded) return "files disabled · rbac";
  if (health.isStorageAvailable) return "rbac";
  return "files hidden · rbac";
});
const fileRowNote = computed(() => {
  if (health.isDegraded) return "降级中：503 停用";
  return "状态未确认：入口隐藏";
});

const baseCapabilities = [
  {
    index: "01",
    icon: "shield",
    tone: "accent",
    title: "认证与 RBAC 留在后端",
    text: "HttpOnly Cookie 会话、PBKDF2 密码派生、管理员邀请码只从 Worker Secret 读取；普通用户访问管理接口得到 403。",
    tag: "AUTH · SESSION · RBAC",
  },
  {
    index: "02",
    icon: "database",
    tone: "",
    title: "D1 承担关系数据",
    text: "用户、会话、私有笔记和文件元数据全部写入 SQLite；SQL migrations 管理结构，参数化查询与组合索引控制扫描范围。",
    tag: "SQL MIGRATIONS · INDEXES",
  },
  {
    index: "03",
    icon: "layers",
    tone: "gold",
    title: "R2 只做私有对象层",
    text: "图片与 PDF 不暴露公网直链。下载先经 Worker 校验会话和归属，再流式返回；元数据入库失败会补偿删除对象。",
    tag: "PRIVATE BUCKET · STREAMING",
  },
  {
    index: "04",
    icon: "lock",
    tone: "teal",
    title: "上传与输入有多层护栏",
    text: "JSON 结构与长度校验、2 MiB 单文件上限、MIME 与魔数双检，拒绝 SVG、HTML 与伪造格式；每人另设数量与容量配额。",
    tag: "ZOD · MAGIC BYTES · QUOTA",
  },
  {
    index: "05",
    icon: "server",
    tone: "accent",
    title: "一个 Worker 完成同域交付",
    text: "Vue 构建产物作为 Workers Static Assets，Hono 接管 /api/*，浏览器无需跨域；没有 Express 常驻进程或本地文件持久化。",
    tag: "ASSETS + WORKER · SAME ORIGIN",
  },
  {
    index: "06",
    icon: "sparkles",
    tone: "teal",
    title: "关键路径可重复验证",
    text: "后端集成测试直接跑在 workerd 中并绑定本地 D1/R2；前端另做真实浏览器端到端验证，部署后再跑远程冒烟检查。",
    tag: "VITEST · PLAYWRIGHT · SMOKE",
  },
] as const;

const capabilities = computed(() =>
  baseCapabilities.map((item) => {
    if (storageBlocked.value && item.index === "03") {
      if (!health.isDegraded) {
        return {
          ...item,
          title: "R2 私有对象层（状态未确认）",
          text: "尚未确认当前部署的完整 R2 可用（健康检查进行中或失败）。页面已失败关闭，不展示上传控件或云存储在线文案；完整 R2 代码与本地绑定测试保留在仓库中。",
          tag: "LOCAL VERIFIED · STORAGE UNCONFIRMED",
        };
      }
      return {
        ...item,
        title: "R2 私有对象层（本地已验证）",
        text: "私有 R2 上传、魔数校验、所有权隔离与补偿删除均已实现，并在本地 Workers + R2 绑定测试中通过；因账号尚未开通 R2 订阅，本次公网部署停用文件功能。",
        tag: "LOCAL VERIFIED · PUBLIC DISABLED",
      };
    }
    return item;
  }),
);
</script>

<template>
  <div class="home-page">
    <section class="container hero">
      <div class="hero-copy">
        <div class="hero-badge-row">
          <span class="eyebrow">Cloudflare Workers · Full-stack probe</span>
          <StatusPill :label="liveLabel" :tone="liveTone" />
        </div>

        <div v-if="deniedNotice" class="form-alert is-info" role="status" style="margin-bottom: 18px">
          <Icon name="shield" :size="18" />
          <span>当前账号没有管理员权限，已返回总览。管理概览接口对普通用户返回 <b>403 FORBIDDEN</b>。</span>
        </div>

        <div
          v-if="storageBlocked"
          class="degraded-banner"
          role="status"
          data-testid="degraded-banner"
        >
          <span class="degraded-banner-icon"><Icon name="alert" :size="19" /></span>
          <div>
            <strong>{{ blockedTitle }}</strong>
            <p>{{ blockedDetail }}</p>
          </div>
        </div>

        <h1>把全栈，<br />放到<em>云边上</em>。</h1>
        <p v-if="health.isDegraded" class="hero-lead">
          这是一座可登录、可写笔记的<strong>降级全栈验证台</strong>：Vue 3 在浏览器，Hono 运行在 Cloudflare Workers，数据落在 D1。完整 R2 文件模块已通过本地绑定测试，但当前账号尚未开通 R2 订阅，公网文件上传与下载暂时停用。
        </p>
        <p v-else-if="storageBlocked" class="hero-lead">
          正在确认或暂时无法确认 R2 存储可用。在健康检查给出肯定结果之前，本页<strong>不会声称 R2 在线</strong>，也不会展示文件柜入口；认证、D1 私有笔记等核心能力仍可使用。
        </p>
        <p v-else class="hero-lead">
          这是一座可登录、可写笔记、可上传私有文件的<strong>全栈验证台</strong>：Vue 3 在浏览器，Hono 运行在 Cloudflare Workers，数据落在 D1，文件交给 R2。没有自己的服务器，也没有常驻 Node 进程。
        </p>

        <div class="hero-actions">
          <RouterLink
            :to="auth.isAuthenticated ? '/notes' : '/register'"
            class="btn btn-primary btn-lg"
            data-testid="hero-primary"
          >
            {{ auth.isAuthenticated ? "打开笔记工作台" : "创建验证账号" }}
            <Icon name="arrowRight" :size="18" />
          </RouterLink>
          <a href="#capabilities" class="btn btn-outline btn-lg">看看验证了什么</a>
        </div>

        <div class="hero-facts">
          <span class="hero-fact"><Icon name="checkCircle" :size="16" /> 前后端同域，统一 /api/*</span>
          <span class="hero-fact"><Icon name="checkCircle" :size="16" /> 后端认证 · 数据归账号私有</span>
          <span v-if="storageBlocked" class="hero-fact"><Icon name="alert" :size="16" /> {{ health.isDegraded ? "当前公网：D1 在线 · R2 停用" : "云存储未确认 · 文件入口已隐藏" }}</span>
          <span v-else class="hero-fact"><Icon name="checkCircle" :size="16" /> 不接付费第三方</span>
        </div>

        <div v-if="health.error" class="health-alert" role="alert">
          <Icon name="alert" :size="17" />
          <span>{{ health.error }}</span>
          <button type="button" class="btn btn-ghost btn-sm" :disabled="health.loading" @click="health.check()">重新检测</button>
        </div>
      </div>

      <div class="hero-visual">
        <span class="sticker"><Icon name="sparkles" :size="13" /> ONE WORKER, FULL STACK</span>
        <TopologyDiagram />
        <div class="hero-caption">
          <span><Icon name="activity" :size="15" /> 节点状态来自真实 /api/health 探测</span>
          <span class="mono">edge · d1 · r2</span>
        </div>
      </div>
    </section>

    <section id="capabilities" class="container home-section">
      <div class="section-head">
        <div>
          <span class="eyebrow">Verification matrix</span>
          <h2 class="section-title">不是静态样板，是能走通的一条业务链。</h2>
        </div>
        <p class="section-desc">
          <template v-if="health.isDegraded">本次公网部署真实验证注册、会话、D1 笔记与管理员 RBAC；R2 私有文件链路的自动化与浏览器测试仅在本地绑定运行，公网入口已停用并明确标注。</template>
          <template v-else-if="storageBlocked">正在确认或暂时无法确认 R2 存储状态；只有健康检查明确返回 mode=full 且 storage=ok 时，文件链路才会作为在线能力展示。</template>
          <template v-else>从注册会话到私有文件，每一层都在真实 Workers Runtime 与绑定上验证，再交由自动化测试和公网冒烟检查逐项确认。</template>
        </p>
      </div>
      <div class="cap-grid">
        <article v-for="item in capabilities" :key="item.index" class="cap-card">
          <div class="cap-card-top">
            <span class="cap-icon" :class="item.tone"><Icon :name="item.icon" :size="21" /></span>
            <span class="cap-index">{{ item.index }} / 06</span>
          </div>
          <h3>{{ item.title }}</h3>
          <p>{{ item.text }}</p>
          <span class="cap-tag">{{ item.tag }}</span>
        </article>
      </div>
    </section>

    <section class="container home-section">
      <div class="section-head">
        <div>
          <span class="eyebrow">Request path</span>
          <h2 class="section-title">一个入口，两个绑定，零跨域。</h2>
        </div>
        <p class="section-desc">浏览器只认同源的 /api/*。静态页面由 Workers Assets 直接返回，API 请求交给 Worker 内的 Hono 应用。</p>
      </div>

      <div v-if="storageBlocked" class="degraded-inline-note">
        <Icon name="info" :size="16" />
        <span v-if="health.isDegraded">当前为降级部署：<span class="mono">/api/files/*</span> 对已登录请求返回 <span class="mono">503 STORAGE_UNAVAILABLE</span>，对匿名请求仍先返回 401。</span>
        <span v-else>云存储状态尚未确认或不可用：文件入口已隐藏；只有健康检查确认 <span class="mono">mode=full</span> 且 <span class="mono">storage=ok</span> 才展示文件 UI。</span>
      </div>

      <div class="blueprint-grid">
        <div class="code-panel">
          <div class="code-bar">
            <span><span class="code-dots"><i></i><i></i><i></i></span>worker/auth-flow.ts</span>
            <span>TypeScript · Workers Runtime</span>
          </div>
<pre class="code-body"><span class="c-dim">// 1. 前端只调用同源 /api/*，会话在 HttpOnly Cookie</span>
<span class="c-key">const</span> result = <span class="c-key">await</span> <span class="c-fn">fetch</span>(<span class="c-str">"/api/notes"</span>, {
  credentials: <span class="c-str">"same-origin"</span>,
});

<span class="c-dim">// 2. Hono 在 Worker 里完成认证、校验与授权</span>
app.<span class="c-fn">use</span>(<span class="c-str">"/api/notes/*"</span>, requireAuth);
notes.<span class="c-fn">get</span>(<span class="c-str">"/"</span>, <span class="c-key">async</span> (c) =&gt; {
  <span class="c-key">const</span> user = c.<span class="c-fn">get</span>(<span class="c-str">"user"</span>);
  <span class="c-key">const</span> notes = <span class="c-key">await</span> <span class="c-fn">listOwnNotes</span>(
    c.env.DB, user.id,
  );
  <span class="c-key">return</span> c.<span class="c-fn">json</span>({ notes });
});</pre>
          <div class="code-foot">
            <span>D1 binding → env.DB</span>
            <span>R2 binding → env.FILES（降级部署不挂载）</span>
            <span>Secret → env.ADMIN_INVITE_CODE</span>
            <span>Assets → 自动匹配 /api/* 以外路径</span>
          </div>
        </div>

        <div class="panel endpoint-panel">
          <div class="endpoint-group">
            <div class="endpoint-group-title"><b>公开探测</b><span>public</span></div>
            <div class="endpoint-row"><span class="http-method get">GET</span><span class="endpoint-path">/api/health</span><span class="endpoint-note">{{ healthEndpointNote }}</span></div>
          </div>
          <div class="endpoint-group">
            <div class="endpoint-group-title"><b>身份与会话</b><span>session</span></div>
            <div class="endpoint-row"><span class="http-method post">POST</span><span class="endpoint-path">/api/auth/register</span><span class="endpoint-note">PBKDF2 · Cookie</span></div>
            <div class="endpoint-row"><span class="http-method post">POST</span><span class="endpoint-path">/api/auth/login</span><span class="endpoint-note">统一错误，防枚举</span></div>
            <div class="endpoint-row"><span class="http-method get">GET</span><span class="endpoint-path">/api/auth/me</span><span class="endpoint-note">恢复登录态</span></div>
            <div class="endpoint-row"><span class="http-method post">POST</span><span class="endpoint-path">/api/auth/logout</span><span class="endpoint-note">撤销服务端会话</span></div>
          </div>
          <div class="endpoint-group">
            <div class="endpoint-group-title"><b>私有业务数据</b><span>auth required</span></div>
            <div class="endpoint-row"><span class="http-method get">GET</span><span class="endpoint-path">/api/notes</span><span class="endpoint-note">按 owner_id 隔离</span></div>
            <div class="endpoint-row"><span class="http-method post">POST</span><span class="endpoint-path">/api/notes</span><span class="endpoint-note">写入 D1</span></div>
            <div class="endpoint-row"><span class="http-method patch">PATCH</span><span class="endpoint-path">/api/notes/:id</span><span class="endpoint-note">部分更新</span></div>
            <div class="endpoint-row"><span class="http-method delete">DELETE</span><span class="endpoint-path">/api/notes/:id</span><span class="endpoint-note">仅本人可删</span></div>
          </div>
          <div class="endpoint-group">
            <div class="endpoint-group-title"><b>私有文件与管理员</b><span>{{ fileGroupLabel }}</span></div>
            <div class="endpoint-row" :class="{ 'is-disabled': storageBlocked }"><span class="http-method post">POST</span><span class="endpoint-path">/api/files</span><span class="endpoint-note">{{ storageBlocked ? fileRowNote : "multipart · 2 MiB" }}</span></div>
            <div class="endpoint-row" :class="{ 'is-disabled': storageBlocked }"><span class="http-method get">GET</span><span class="endpoint-path">/api/files/:id</span><span class="endpoint-note">{{ storageBlocked ? fileRowNote : "鉴权后流式读取" }}</span></div>
            <div class="endpoint-row"><span class="http-method get">GET</span><span class="endpoint-path">/api/admin/overview</span><span class="endpoint-note">仅 admin · 否则 403</span></div>
          </div>
        </div>
      </div>
    </section>

    <section class="container home-section">
      <div class="section-head">
        <div>
          <span class="eyebrow">Guardrails before scale</span>
          <h2 class="section-title">先给免费额度装上护栏。</h2>
        </div>
        <p class="section-desc">
          <template v-if="storageBlocked">以下应用级护栏保留在完整 R2 代码中；在健康检查确认完整 R2 可用之前，文件入口保持隐藏，不会产生 R2 用量。</template>
          <template v-else>公开注册的演示站不能假设用户都友善。以下限制由当前健康检查返回，也同时在服务端强制执行。</template>
        </p>
      </div>
      <div class="limits-band">
        <div class="limit-tile">
          <div class="limit-number">{{ maxUploadMiB }}<small>MiB / FILE</small></div>
          <div class="limit-label">单文件上限</div>
          <div class="limit-hint">请求体提前限流，Worker 内存内只处理小对象。</div>
        </div>
        <div class="limit-tile">
          <div class="limit-number">{{ health.limits.maxFilesPerUser }}<small>FILES / USER</small></div>
          <div class="limit-label">每账号文件数</div>
          <div class="limit-hint">删除成功后释放额度，防止无限占用 R2。</div>
        </div>
        <div class="limit-tile">
          <div class="limit-number">{{ maxStorageMiB }}<small>MiB / USER</small></div>
          <div class="limit-label">每账号存储空间</div>
          <div class="limit-hint">按 D1 元数据求和，超限在写入 R2 前拒绝。</div>
        </div>
        <div class="limit-tile">
          <div class="limit-number">4<small>TYPES ONLY</small></div>
          <div class="limit-label">允许的文件格式</div>
          <div class="limit-hint">PNG · JPEG · WebP · PDF，MIME 与魔数必须一致。</div>
        </div>
      </div>
      <div class="limits-note">
        <Icon name="info" :size="17" />
        <span>这些护栏只约束本演示应用，不能替代 Cloudflare 套餐限额。Workers、D1、R2 的免费额度与超限计费规则会随官方政策调整，生产上线前应在控制台设置用量告警与预算，详见交付的可行性报告。</span>
      </div>
    </section>

    <section class="container home-section" style="padding-bottom: 0">
      <div class="cta-banner">
        <div class="cta-copy">
          <span class="eyebrow">Try the real flow</span>
          <h2>{{ auth.isAuthenticated ? (health.isDegraded ? "你的降级验证工作台已经就绪。" : storageBlocked ? "验证工作台已就绪，文件入口等待存储确认。" : "你的验证工作台已经就绪。") : "别只看拓扑，亲手走一遍请求。" }}</h2>
          <p v-if="auth.isAuthenticated && health.isDegraded">继续写入私有笔记，刷新或重新登录确认数据仍在 D1。文件功能将在 R2 订阅激活后开放。</p>
          <p v-else-if="auth.isAuthenticated && storageBlocked">继续写入私有笔记并确认 D1 持久化。R2 文件入口只有在健康检查确认完整可用后才会显示。</p>
          <p v-else-if="auth.isAuthenticated">继续写入私有笔记，或上传一张图片，随后在公网入口重新打开确认数据仍然存在。</p>
          <p v-else-if="health.isDegraded">注册一个演示账号，写下第一条笔记并重新登录确认它仍在 D1。全程只经过同源 /api/*，不涉及任何付费服务。</p>
          <p v-else-if="storageBlocked">注册一个演示账号，写下第一条笔记并重新登录确认它仍在 D1。文件入口会在存储状态确认后显示。</p>
          <p v-else>注册一个演示账号，写下第一条笔记，再上传一张私有图片。全程只经过同源 /api/*。</p>
        </div>
        <div class="cta-actions">
          <template v-if="auth.isAuthenticated">
            <RouterLink to="/notes" class="btn btn-primary btn-lg">进入笔记 <Icon name="arrowRight" :size="18" /></RouterLink>
            <RouterLink v-if="health.isStorageAvailable" to="/files" class="btn btn-outline btn-lg">私有文件柜</RouterLink>
            <span v-else class="btn btn-outline btn-lg" aria-disabled="true" style="opacity: 0.62; cursor: not-allowed">{{ health.isDegraded ? "文件柜 · 待 R2 激活" : storagePending ? "文件柜 · 等待存储确认" : "文件柜 · 暂时不可用" }}</span>
          </template>
          <template v-else>
            <RouterLink to="/register" class="btn btn-primary btn-lg">创建验证账号 <Icon name="arrowRight" :size="18" /></RouterLink>
            <RouterLink to="/login" class="btn btn-outline btn-lg">我已有账号</RouterLink>
          </template>
        </div>
      </div>
    </section>
  </div>
</template>
