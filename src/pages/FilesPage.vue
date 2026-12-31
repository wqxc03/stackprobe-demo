<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import type { FileRecord } from "../types/api";
import { ApiError } from "../api/http";
import { fileDownloadUrl, fileInlineUrl } from "../api/files";
import { useFilesStore } from "../stores/files";
import { useHealthStore } from "../stores/health";
import { useToastStore } from "../stores/toast";
import { errorMessage, formatBytes, formatDateTime, relativeTime } from "../lib/format";
import { validateUploadCandidate } from "../lib/upload";
import Icon from "../components/Icon.vue";

const filesStore = useFilesStore();
const health = useHealthStore();
const toast = useToastStore();
const router = useRouter();

const fileInput = ref<HTMLInputElement | null>(null);
const isDragging = ref(false);
const clientError = ref("");
const confirmDeleteId = ref<string | null>(null);
const deletingId = ref<string | null>(null);
const retryingHealth = ref(false);

const limits = computed(() => health.limits);
const storageAvailable = computed(() => health.isStorageAvailable);
const healthPending = computed(() => health.checkedAt === null || health.loading);
const errorText = computed(() => clientError.value || filesStore.error || "");
const maxUploadMiB = computed(() => limits.value.maxUploadBytes / (1024 * 1024));
const maxStorageMiB = computed(() => limits.value.maxStoragePerUserBytes / (1024 * 1024));
const usagePercent = computed(() =>
  Math.min(100, Math.round((filesStore.totalBytes / limits.value.maxStoragePerUserBytes) * 100)),
);
const countPercent = computed(() =>
  Math.min(100, Math.round((filesStore.files.length / limits.value.maxFilesPerUser) * 100)),
);

function isImage(file: FileRecord): boolean {
  return file.contentType.startsWith("image/");
}

function badgeFor(file: FileRecord): string {
  switch (file.contentType) {
    case "image/png":
      return "PNG";
    case "image/jpeg":
      return "JPEG";
    case "image/webp":
      return "WEBP";
    case "application/pdf":
      return "PDF";
    default:
      return "FILE";
  }
}

async function handleAuthError(cause: unknown): Promise<boolean> {
  if (cause instanceof ApiError && cause.status === 401) {
    await router.replace({ name: "login", query: { redirect: "/files" } });
    return true;
  }
  return false;
}

async function loadFiles(): Promise<void> {
  clientError.value = "";
  try {
    await filesStore.fetchFiles();
  } catch (cause) {
    if (!(await handleAuthError(cause))) {
      // The store already exposes a readable error for the inline alert.
    }
  }
}

async function retryHealth(): Promise<void> {
  if (retryingHealth.value) return;
  retryingHealth.value = true;
  try {
    await health.check();
    if (health.isStorageAvailable) {
      await loadFiles();
    }
  } finally {
    retryingHealth.value = false;
  }
}

async function uploadCandidate(file: File): Promise<void> {
  if (filesStore.uploading) return;
  clientError.value = "";
  confirmDeleteId.value = null;
  if (!health.isStorageAvailable) {
    clientError.value = "当前无法确认 R2 存储可用，文件上传入口不可用。";
    return;
  }
  const problem = validateUploadCandidate(file, limits.value);
  if (problem) {
    clientError.value = problem;
    return;
  }
  try {
    const saved = await filesStore.uploadFile(file);
    toast.success(`${saved.name} 已写入私有 R2`);
  } catch (cause) {
    if (!(await handleAuthError(cause))) {
      // filesStore.error is rendered in the alert above.
    }
  } finally {
    if (fileInput.value) {
      fileInput.value.value = "";
    }
  }
}

async function onInputChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) {
    await uploadCandidate(file);
  }
  input.value = "";
}

async function onDrop(event: DragEvent): Promise<void> {
  isDragging.value = false;
  const file = event.dataTransfer?.files?.[0];
  if (file) {
    await uploadCandidate(file);
  }
}

function openPicker(): void {
  if (!filesStore.uploading) {
    fileInput.value?.click();
  }
}

function askDelete(id: string): void {
  clientError.value = "";
  confirmDeleteId.value = id;
}

async function confirmDelete(file: FileRecord): Promise<void> {
  if (deletingId.value) return;
  deletingId.value = file.id;
  clientError.value = "";
  try {
    await filesStore.deleteFile(file.id);
    toast.success(`已删除 ${file.name}`);
    if (confirmDeleteId.value === file.id) {
      confirmDeleteId.value = null;
    }
  } catch (cause) {
    confirmDeleteId.value = null;
    if (!(await handleAuthError(cause))) {
      toast.error(errorMessage(cause, "删除文件失败"));
    }
  } finally {
    deletingId.value = null;
  }
}

onMounted(async () => {
  await health.ensureChecked();
  if (!health.isStorageAvailable) {
    return;
  }
  await loadFiles();
});
</script>

<template>
  <div class="page-wrap">
    <div class="container">
      <header class="page-head">
        <div class="page-head-copy">
          <span class="eyebrow">R2 · Private object storage</span>
          <h1 class="page-title">私有文件柜</h1>
          <p v-if="health.isDegraded" class="page-lead">当前公网部署处于降级模式：R2 未开通，文件上传与下载暂时停用。认证与 D1 私有笔记仍真实可用，本页不会调用上传接口。</p>
          <p v-else-if="!storageAvailable" class="page-lead">
            {{ healthPending ? "正在确认 R2 存储状态；在健康检查明确返回完整 R2 可用之前，本页不会渲染上传入口或声明云存储在线。" : "未能确认 R2 存储可用，文件入口已隐藏。请重试健康检查；只有 mode=full 且 storage=ok 时才会加载文件柜。" }}
          </p>
          <p v-else class="page-lead">图片和 PDF 直接写入私有 R2 桶，不暴露公开直链。每次预览、下载或删除，都必须先通过 Worker 的会话校验与归属校验。</p>
        </div>
        <div class="page-chips">
          <span class="meta-chip"><Icon name="layers" :size="15" /> 存储 <strong>{{ storageAvailable ? "Cloudflare R2" : health.isDegraded ? "R2 未开通（降级）" : healthPending ? "R2 状态待确认" : "R2 状态不可用" }}</strong></span>
          <span class="meta-chip">
            <Icon name="fileText" :size="15" />
            <template v-if="health.isDegraded">文件功能 <strong>已停用</strong></template>
            <template v-else-if="!storageAvailable">文件功能 <strong>{{ healthPending ? "确认中" : "已隐藏" }}</strong></template>
            <template v-else>共 <strong>{{ filesStore.files.length }}</strong> 个</template>
          </span>
          <span class="meta-chip"><Icon name="lock" :size="15" /> {{ health.isDegraded ? "/api/files/* → 503" : storageAvailable ? "Bucket 不公开" : healthPending ? "等待健康检查" : "健康检查未通过" }}</span>
        </div>
      </header>

      <section v-if="health.isDegraded" class="panel degraded-file-panel" data-testid="files-degraded">
        <span class="empty-icon"><Icon name="lock" :size="26" /></span>
        <span class="eyebrow">Degraded deployment · R2 not subscribed</span>
        <h2>当前公网部署无法使用文件柜</h2>
        <p>
          账号尚未开通 R2 订阅，本次按确认的降级方案发布：Worker 不挂载 R2 绑定，文件上传、列表、预览、下载与删除均由后端停用。已登录请求返回 <span class="mono">503 STORAGE_UNAVAILABLE</span>，匿名请求仍先返回 401，不会写入任何文件或元数据。
        </p>
        <ul class="degraded-file-facts">
          <li><Icon name="checkCircle" :size="17" /> 认证、D1 私有笔记与管理概览保持真实可用</li>
          <li><Icon name="checkCircle" :size="17" /> 完整 R2 代码、2 MiB 限制、MIME / 魔数校验与配额测试保留在仓库</li>
          <li><Icon name="alert" :size="17" /> 本地 R2 绑定测试通过不等于公网 R2 已验证；激活订阅并创建桶后才可切换完整版</li>
        </ul>
        <div class="degraded-file-actions">
          <RouterLink to="/notes" class="btn btn-primary">去写 D1 笔记 <Icon name="arrowRight" :size="17" /></RouterLink>
          <RouterLink to="/" class="btn btn-outline">返回总览</RouterLink>
        </div>
      </section>

      <section v-else-if="!storageAvailable" class="panel degraded-file-panel files-unavailable-panel" data-testid="files-unavailable">
        <span class="empty-icon"><Icon :name="healthPending ? 'refresh' : 'alert'" :size="26" /></span>
        <span class="eyebrow">{{ healthPending ? "Checking cloud storage" : "Storage status unavailable" }}</span>
        <h2>{{ healthPending ? "正在确认 R2 存储状态…" : "暂时无法确认 R2 存储状态" }}</h2>
        <p v-if="healthPending">
          健康检查尚未完成。在明确确认 <span class="mono">mode=full</span> 且 <span class="mono">storage=ok</span> 之前，本页不会渲染上传控件、文件输入，也不会显示云存储在线文案。
        </p>
        <p v-else>
          {{ health.error || "健康检查未通过或网络异常，无法确认完整 R2 可用。" }} 文件上传、预览、下载与删除入口均已隐藏；D1 私有笔记仍可正常使用。请稍后重试健康检查。
        </p>
        <ul class="degraded-file-facts">
          <li><Icon name="checkCircle" :size="17" /> 失败关闭（fail-closed）：未得到肯定健康结果时，不展示上传入口</li>
          <li><Icon name="checkCircle" :size="17" /> 认证、D1 笔记与管理概览不受影响</li>
          <li><Icon name="alert" :size="17" /> 只有 <span class="mono">status=ok · mode=full · database=ok · storage=ok</span> 才进入完整文件柜</li>
        </ul>
        <div class="degraded-file-actions">
          <button
            type="button"
            class="btn btn-primary"
            :disabled="retryingHealth"
            data-testid="files-retry-health"
            @click="retryHealth"
          >
            <span v-if="retryingHealth" class="spinner" aria-hidden="true"></span>
            {{ retryingHealth ? "正在重新检测…" : "重新检测存储状态" }}
          </button>
          <RouterLink to="/notes" class="btn btn-outline">去写 D1 笔记</RouterLink>
          <RouterLink to="/" class="btn btn-outline">返回总览</RouterLink>
        </div>
      </section>

      <template v-else>
      <div
        class="dropzone"
        :class="{ 'is-dragging': isDragging }"
        data-testid="dropzone"
        @dragover.prevent="isDragging = true"
        @dragenter.prevent="isDragging = true"
        @dragleave.prevent="isDragging = false"
        @drop.prevent="onDrop"
      >
        <span class="dropzone-icon">
          <Icon :name="filesStore.uploading ? 'refresh' : 'upload'" :size="25" />
        </span>
        <div class="dropzone-copy">
          <strong>{{ isDragging ? "松手，把文件交给 Worker" : "把文件拖到这里，或从本机选择" }}</strong>
          <p>
            支持 PNG / JPEG / WebP / PDF · 单文件 ≤ {{ maxUploadMiB }} MiB · 每账号 {{ limits.maxFilesPerUser }} 个 / {{ maxStorageMiB }} MiB。
            后端还会核对真实文件魔数。
          </p>
        </div>
        <div class="dropzone-actions">
          <span v-if="filesStore.uploading" class="upload-status" role="status">
            <span class="spinner" aria-hidden="true"></span> 校验中并写入 R2…
          </span>
          <button
            type="button"
            class="btn btn-primary"
            :disabled="filesStore.uploading"
            data-testid="file-pick-btn"
            @click="openPicker"
          >
            <Icon name="upload" :size="17" />
            {{ filesStore.uploading ? "上传中…" : "选择文件" }}
          </button>
        </div>
        <input
          ref="fileInput"
          class="sr-only"
          type="file"
          accept="image/png,image/jpeg,image/webp,application/pdf,.png,.jpg,.jpeg,.webp,.pdf"
          aria-label="选择要上传的文件"
          data-testid="file-input"
          :disabled="filesStore.uploading"
          @change="onInputChange"
        />
      </div>

      <div v-if="errorText" class="form-alert" role="alert" data-testid="files-error" style="margin-bottom: 16px">
        <Icon name="alert" :size="17" />
        <span>{{ errorText }}</span>
      </div>

      <div class="files-toolbar">
        <div class="files-toolbar-title">
          <strong>已上传文件</strong>
          <small>{{ filesStore.files.length }} / {{ limits.maxFilesPerUser }} 个对象 · {{ formatBytes(filesStore.totalBytes) }}</small>
        </div>
        <div class="usage-meter" aria-label="存储额度使用情况">
          <div class="usage-meter-label">
            <span>容量 {{ usagePercent }}% · 数量 {{ countPercent }}%</span>
            <span>{{ formatBytes(filesStore.totalBytes) }} / {{ formatBytes(limits.maxStoragePerUserBytes) }}</span>
          </div>
          <div class="usage-meter-track">
            <div class="usage-meter-fill" :class="{ 'is-high': usagePercent >= 80 || countPercent >= 80 }" :style="{ width: `${usagePercent}%` }"></div>
          </div>
        </div>
      </div>

      <div v-if="filesStore.loading && filesStore.files.length === 0" class="empty-state">
        <span class="spinner spinner-lg" aria-hidden="true"></span>
        <strong>正在读取文件元数据…</strong>
        <p>列表来自 D1，文件本体保存在 R2。</p>
      </div>

      <div v-else-if="filesStore.files.length === 0" class="empty-state">
        <span class="empty-icon"><Icon name="layers" :size="25" /></span>
        <strong>文件柜还是空的</strong>
        <p>选择一张不超过 {{ maxUploadMiB }} MiB 的 PNG、JPEG、WebP 图片，或一份 PDF 文档，走一遍 R2 私有上传与读取链路。</p>
        <button type="button" class="btn btn-outline btn-sm" style="margin-top: 8px" @click="openPicker">
          <Icon name="upload" :size="15" /> 选择第一个文件
        </button>
      </div>

      <div v-else class="file-grid">
        <article v-for="file in filesStore.files" :key="file.id" class="file-card" data-testid="file-card" :data-file-id="file.id">
          <div class="file-preview">
            <img v-if="isImage(file)" :src="fileInlineUrl(file.id)" :alt="`${file.name} 的缩略图`" loading="lazy" data-testid="file-thumb" />
            <div v-else class="file-pdf-art">
              <Icon name="fileText" :size="38" />
              <span>PDF 文档</span>
              <small>PRIVATE OBJECT</small>
            </div>
            <span class="file-type-badge" :class="{ 'is-pdf': file.contentType === 'application/pdf' }">{{ badgeFor(file) }}</span>
          </div>
          <div class="file-card-body">
            <div class="file-name" :title="file.name" data-testid="file-name">{{ file.name }}</div>
            <div class="file-meta">
              <span>{{ formatBytes(file.size) }}</span>
              <span>{{ formatDateTime(file.createdAt) }}</span>
            </div>
            <div class="file-actions">
              <a
                v-if="isImage(file)"
                class="file-action"
                :href="fileInlineUrl(file.id)"
                target="_blank"
                rel="noopener noreferrer"
                data-testid="file-preview"
              >
                <Icon name="eye" :size="15" /> 预览
              </a>
              <a
                class="file-action"
                :href="fileDownloadUrl(file.id)"
                :download="file.name"
                data-testid="file-download"
              >
                <Icon name="download" :size="15" /> 下载
              </a>
              <span style="flex: 1"></span>
              <template v-if="confirmDeleteId !== file.id">
                <button type="button" class="file-action is-danger" data-testid="file-delete" @click="askDelete(file.id)">
                  <Icon name="trash" :size="15" /> 删除
                </button>
              </template>
              <template v-else>
                <button
                  type="button"
                  class="file-action is-confirm"
                  :disabled="deletingId === file.id"
                  data-testid="file-delete-confirm"
                  @click="confirmDelete(file)"
                >
                  {{ deletingId === file.id ? "删除中…" : "确认删除" }}
                </button>
                <button type="button" class="file-action" @click="confirmDeleteId = null">取消</button>
              </template>
            </div>
            <span class="sr-only">上传于 {{ relativeTime(file.createdAt) }}</span>
          </div>
        </article>
      </div>

      <div class="limits-note">
        <Icon name="shield" :size="17" />
        <span>上传护栏：先检查 Content-Length 与文件大小，再解析 multipart 表单；只允许四种 MIME 且必须匹配 PNG / JPEG / WebP / PDF 文件签名。对象键由后端随机生成，不采用用户文件名，也不会把 R2 桶暴露为公开地址。</span>
      </div>
      </template>
    </div>
  </div>
</template>
