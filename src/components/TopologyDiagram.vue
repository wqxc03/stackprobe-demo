<script setup lang="ts">
import { computed } from "vue";
import { useHealthStore } from "../stores/health";
import { formatDateTime } from "../lib/format";
import Icon from "./Icon.vue";
import StatusPill from "./StatusPill.vue";

const health = useHealthStore();

const pillTone = computed(() => {
  if (!health.health) return health.loading || health.checkedAt === null ? "neutral" : "danger";
  if (health.isHealthy) return "success";
  if (health.isDegraded) return "warn";
  return "danger";
});

const pillLabel = computed(() => {
  if (!health.health) return health.loading || health.checkedAt === null ? "检测中" : "不可用";
  if (health.isHealthy) return "实时在线";
  if (health.isDegraded) return "降级运行 · 文件停用";
  return "绑定异常";
});

const dbStatus = computed(() => health.health?.checks.database ?? "pending");
const r2Status = computed(() => health.health?.checks.storage ?? "pending");
const r2Disabled = computed(() => r2Status.value === "disabled");
const r2NodeLabel = computed(() => {
  if (r2Status.value === "ok") return "ok";
  if (r2Status.value === "disabled") return "未开通 · 降级";
  if (r2Status.value === "error") return "error";
  return "pending";
});
const lastCheckLabel = computed(() => {
  const raw = health.health?.timestamp;
  return raw ? formatDateTime(raw).slice(-5) : "—";
});
</script>

<template>
  <div class="topology-card" aria-label="实时架构拓扑">
    <div class="topology-head">
      <div class="topology-kicker">
        <span>LIVE TOPOLOGY / 01</span>
        <strong>一次请求，四个组件</strong>
      </div>
      <StatusPill :label="pillLabel" :tone="pillTone" />
    </div>

    <div class="topology-flow">
      <div class="topo-node topo-node-client">
        <div class="topo-node-top">
          <span class="topo-index">01 · CLIENT</span>
          <span class="topo-icon"><Icon name="monitor" :size="18" /></span>
        </div>
        <div class="topo-main">
          <strong>Browser</strong>
          <small>Vue 3 SPA · Pinia</small>
          <code>fetch('/api/*')</code>
        </div>
      </div>

      <div class="topo-connector" aria-hidden="true">
        <span class="topo-connector-label">HTTPS</span>
      </div>

      <div class="topo-node topo-node-worker">
        <div class="topo-node-top">
          <span class="topo-index">02 · EDGE</span>
          <span class="topo-icon"><Icon name="server" :size="18" /></span>
        </div>
        <div class="topo-main">
          <strong>Worker · Hono</strong>
          <small>路由 · 认证 · 校验</small>
          <code>{{ health.health?.runtime ?? "Cloudflare-Workers" }}</code>
        </div>
      </div>

      <div class="topo-connector" aria-hidden="true">
        <span class="topo-connector-label">Binding</span>
      </div>

      <div class="topo-services">
        <div class="topo-node topo-node-service topo-node-d1">
          <span class="topo-icon"><Icon name="database" :size="17" /></span>
          <div class="topo-main">
            <strong>D1 · SQLite</strong>
            <small>用户 / 会话 / 笔记 / 元数据 · {{ dbStatus }}</small>
          </div>
        </div>
        <div class="topo-node topo-node-service topo-node-r2" :class="{ 'is-disabled': r2Disabled }">
          <span class="topo-icon"><Icon name="layers" :size="17" /></span>
          <div class="topo-main">
            <strong>R2 · 私有对象</strong>
            <small>仅经 Worker 鉴权读取 · {{ r2NodeLabel }}</small>
          </div>
        </div>
      </div>
    </div>

    <div class="topo-foot">
      <div class="topo-checks">
        <span class="topo-check" :class="{ 'is-bad': dbStatus === 'error' }"><i></i>D1 <b>{{ dbStatus }}</b></span>
        <span class="topo-check" :class="{ 'is-bad': r2Status === 'error', 'is-warn': r2Disabled }"><i></i>R2 <b>{{ r2Status }}</b></span>
        <span class="topo-check"><i></i>Secrets <b>bound</b></span>
      </div>
      <div class="topo-meta-right">
        <span>{{ health.isDegraded ? "DEGRADED DEMO" : "FULL CHAIN" }} · {{ lastCheckLabel }}</span>
      </div>
    </div>
    <div class="topo-scenario" aria-hidden="true">
      <span>浏览器</span><span>静态资源 /assets/*</span><span class="hot">/api/* → Worker</span><span>无 Node 长驻</span>
    </div>
  </div>
</template>
