<script setup lang="ts">
import { computed, onMounted } from "vue";
import { useRouter } from "vue-router";
import { ApiError } from "../api/http";
import { useAdminStore } from "../stores/admin";
import { useAuthStore } from "../stores/auth";
import { useHealthStore } from "../stores/health";
import { formatBytes, formatDateTime, initials } from "../lib/format";
import Icon from "../components/Icon.vue";
import StatusPill from "../components/StatusPill.vue";

const admin = useAdminStore();
const auth = useAuthStore();
const health = useHealthStore();
const router = useRouter();

const storageAvailable = computed(() => health.isStorageAvailable);
const storagePending = computed(() => health.checkedAt === null || health.loading);
const metrics = computed(() => {
  const totals = admin.overview?.totals;
  const fileMetric = storageAvailable.value
    ? { label: "私有文件", value: totals ? String(totals.files) : "—", unit: "个" }
    : health.isDegraded
      ? { label: "文件功能", value: "已停用", unit: "" }
      : { label: "文件功能", value: storagePending.value ? "确认中" : "已隐藏", unit: "" };
  const storageMetric = storageAvailable.value
    ? { label: "R2 对象总大小", value: totals ? formatBytes(totals.storageBytes) : "—", unit: "" }
    : health.isDegraded
      ? { label: "R2 存储订阅", value: "未开通", unit: "" }
      : { label: "R2 存储状态", value: storagePending.value ? "待确认" : "不可用", unit: "" };
  return [
    { key: "users", label: "注册用户", value: totals ? String(totals.users) : "—", unit: "人", icon: "users", tone: "" },
    { key: "admins", label: "管理员", value: totals ? String(totals.admins) : "—", unit: "人", icon: "shield", tone: "accent" },
    { key: "notes", label: "私有笔记", value: totals ? String(totals.notes) : "—", unit: "条", icon: "note", tone: "gold" },
    { key: "files", icon: "layers", tone: "blue", ...fileMetric },
    { key: "storage", icon: "hardDrive", tone: "", ...storageMetric },
  ] as const;
});

async function loadOverview(): Promise<void> {
  try {
    await admin.fetchOverview();
  } catch (cause) {
    if (cause instanceof ApiError && cause.status === 401) {
      await router.replace({ name: "login", query: { redirect: "/admin" } });
    } else if (cause instanceof ApiError && cause.status === 403) {
      await router.replace({ name: "home", query: { denied: "admin" } });
    }
  }
}

onMounted(loadOverview);
</script>

<template>
  <div class="page-wrap">
    <div class="container">
      <header class="page-head">
        <div class="page-head-copy">
          <span class="eyebrow">RBAC · Admin overview</span>
          <h1 class="page-title">管理概览</h1>
          <p class="page-lead">这一页只对管理员角色开放。数据来自受保护的 <span class="mono">/api/admin/overview</span>；普通用户即使直接在地址栏输入路径，也会被后端返回 403。</p>
        </div>
        <div class="page-chips">
          <StatusPill label="已通过 adminOnly 中间件" tone="teal" />
          <button type="button" class="btn btn-outline btn-sm" :disabled="admin.loading" data-testid="admin-refresh" @click="loadOverview">
            <span v-if="admin.loading" class="spinner" aria-hidden="true"></span>
            <Icon v-else name="refresh" :size="15" /> 刷新
          </button>
        </div>
      </header>

      <div v-if="!storageAvailable" class="degraded-inline-note" data-testid="admin-storage-note">
        <Icon name="info" :size="16" />
        <span v-if="health.isDegraded">当前为降级演示：R2 未开通，文件功能停用；文件与对象存储指标以“已停用 / 未开通”占位，不代表真实 R2 用量。</span>
        <span v-else>尚未确认完整 R2 可用；文件与对象存储指标仅为占位，健康检查确认 mode=full 且 storage=ok 后才显示实际 R2 指标。</span>
      </div>

      <div v-if="admin.error" class="form-alert" role="alert" data-testid="admin-error" style="margin-bottom: 16px">
        <Icon name="alert" :size="17" />
        <span>{{ admin.error }}</span>
        <button type="button" class="btn btn-ghost btn-sm" style="margin-left: auto" @click="loadOverview">重试</button>
      </div>

      <div v-if="admin.loading && !admin.overview" class="empty-state">
        <span class="spinner spinner-lg" aria-hidden="true"></span>
        <strong>正在汇总 D1 指标…</strong>
        <p>只读取聚合结果与公开用户字段。</p>
      </div>

      <template v-else-if="admin.overview">
        <div class="metric-grid">
          <article v-for="(metric, index) in metrics" :key="metric.key" class="metric-card" :data-testid="`admin-metric-${metric.key}`">
            <div class="metric-top">
              <span class="metric-icon" :class="metric.tone"><Icon :name="metric.icon" :size="19" /></span>
              <span class="metric-index">0{{ index + 1 }}</span>
            </div>
            <div>
              <div class="metric-value">{{ metric.value }}<small v-if="metric.unit">{{ metric.unit }}</small></div>
              <div class="metric-label">{{ metric.label }}</div>
            </div>
          </article>
        </div>

        <section class="panel table-panel" aria-label="最近注册用户">
          <div class="table-head">
            <div>
              <h2>最近注册的用户</h2>
              <p>最多展示 8 位，按创建时间倒序；只包含公开字段。</p>
            </div>
            <span class="meta-chip"><Icon name="clock" :size="15" /> 生成于 <strong>{{ formatDateTime(admin.overview.generatedAt) }}</strong></span>
          </div>
          <div class="table-scroll">
            <table class="data-table">
              <thead>
                <tr>
                  <th scope="col">用户</th>
                  <th scope="col">登录邮箱</th>
                  <th scope="col">角色</th>
                  <th scope="col">注册时间</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="user in admin.overview.recentUsers" :key="user.id" data-testid="admin-user-row">
                  <td>
                    <span class="table-user">
                      <span class="avatar" :class="{ 'avatar-accent': user.role === 'admin' }" aria-hidden="true">{{ initials(user.displayName) }}</span>
                      <span class="table-user-copy">
                        <strong>{{ user.displayName }}</strong>
                        <small>ID {{ user.id.slice(0, 8) }}…</small>
                      </span>
                    </span>
                  </td>
                  <td><span class="table-email">{{ user.email }}</span></td>
                  <td>
                    <StatusPill :label="user.role === 'admin' ? '管理员' : '普通用户'" :tone="user.role === 'admin' ? 'accent' : 'neutral'" />
                  </td>
                  <td><span class="table-date">{{ formatDateTime(user.createdAt) }}</span></td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </template>

      <div class="admin-note">
        <Icon name="shield" :size="17" />
        <span>最小权限说明：当前角色 <b>{{ auth.user?.displayName }}</b>（admin）只获得聚合指标的读取能力；管理员不能读取或修改其他用户的私人笔记，访问他人私有文件同样返回 404。响应中不包含密码哈希、密码盐值或会话令牌。</span>
      </div>
    </div>
  </div>
</template>
