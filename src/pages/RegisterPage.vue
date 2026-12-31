<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useAuthStore } from "../stores/auth";
import { useHealthStore } from "../stores/health";
import { useToastStore } from "../stores/toast";
import { ApiError } from "../api/http";
import { errorMessage } from "../lib/format";
import Icon from "../components/Icon.vue";
import BrandMark from "../components/BrandMark.vue";

const auth = useAuthStore();
const health = useHealthStore();
const toast = useToastStore();
const router = useRouter();
const route = useRoute();

const form = reactive({
  displayName: "",
  email: "",
  password: "",
  confirmPassword: "",
  adminInviteCode: "",
});
const showInvite = ref(false);
const fieldErrors = ref<Record<string, string>>({});
const formError = ref("");
const busy = ref(false);

const storageReady = computed(() => health.isStorageAvailable);
const storagePending = computed(() => health.checkedAt === null || health.loading);
const r2Note = computed(() => {
  if (storageReady.value) {
    return "注册后你会得到独立的数据空间：笔记存在 D1，上传的图片和 PDF 存在私有 R2 桶，其他账号（包括管理员）读取时只会收到 404。";
  }
  if (health.isDegraded) {
    return "注册后你会得到独立的数据空间：私有笔记存在 D1，其他账号（包括管理员）读取时只会收到 404。当前公网为降级演示：R2 未开通，文件上传与下载暂不可用，激活订阅后才会开放。";
  }
  if (storagePending.value) {
    return "注册后你会得到独立的数据空间：私有笔记存在 D1，并按账号隔离。当前尚未确认完整 R2 存储可用，文件上传与下载入口保持隐藏；确认可用前不会展示任何文件上传能力。";
  }
  return "注册后你会得到独立的数据空间：私有笔记存在 D1，并按账号隔离。当前无法确认 R2 存储可用，文件上传与下载入口保持隐藏；请稍后重试健康检查。";
});
const r2Point = computed(() => {
  if (storageReady.value) return "R2 文件经签名会话鉴权，再由 Worker 流式返回";
  if (health.isDegraded) {
    return "公网文件功能当前停用；R2 私有实现与本地绑定测试保留在仓库，激活订阅后可切换";
  }
  return "尚未确认 R2 存储可用；健康检查确认完整 R2 之前不展示上传入口";
});

onMounted(() => {
  void health.ensureChecked();
});

function safeRedirect(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (!value.startsWith("/") || value.startsWith("//")) return null;
  if (value.startsWith("/login") || value.startsWith("/register")) return null;
  return value;
}

function validate(): boolean {
  const errors: Record<string, string> = {};
  const name = form.displayName.trim();
  if (name.length < 2) errors.displayName = "昵称至少 2 个字符";
  if (name.length > 32) errors.displayName = "昵称不能超过 32 个字符";
  if (!form.email.trim()) {
    errors.email = "请输入邮箱地址";
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) {
    errors.email = "邮箱格式不正确";
  }
  if (form.password.length < 8) {
    errors.password = "密码至少 8 位";
  } else if (!/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) {
    errors.password = "密码必须同时包含字母和数字";
  } else if (form.password.length > 128) {
    errors.password = "密码不能超过 128 位";
  }
  if (form.confirmPassword !== form.password) {
    errors.confirmPassword = "两次输入的密码不一致";
  }
  if (form.adminInviteCode.trim().length > 256) {
    errors.adminInviteCode = "邀请码过长";
  }
  fieldErrors.value = errors;
  return Object.keys(errors).length === 0;
}

async function submit(): Promise<void> {
  if (busy.value || !validate()) return;
  busy.value = true;
  formError.value = "";
  try {
    const invite = form.adminInviteCode.trim();
    const user = await auth.register({
      displayName: form.displayName.trim(),
      email: form.email.trim(),
      password: form.password,
      ...(invite ? { adminInviteCode: invite } : {}),
    });
    toast.success(`账号已创建，欢迎 ${user.displayName}`);
    await router.replace(safeRedirect(route.query.redirect) ?? "/notes");
  } catch (cause) {
    if (cause instanceof ApiError) {
      formError.value = cause.message;
      if (cause.details?.fields) {
        fieldErrors.value = { ...fieldErrors.value, ...cause.details.fields };
      }
    } else {
      formError.value = errorMessage(cause, "注册失败，请稍后重试");
    }
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="auth-page">
    <aside class="auth-aside">
      <div>
        <BrandMark :size="42" />
        <span class="eyebrow" style="margin-top: 28px">Register · Private by default</span>
        <h1>从一条笔记开始，<br />验证整套栈。</h1>
        <p data-testid="register-r2-note">{{ r2Note }}</p>
        <div class="auth-points">
          <div class="auth-point"><Icon name="database" :size="17" /><span>D1 外键与 owner_id 隔离每一条业务数据</span></div>
          <div class="auth-point"><Icon name="layers" :size="17" /><span>{{ r2Point }}</span></div>
          <div class="auth-point"><Icon name="key" :size="17" /><span>管理员邀请码只存在于 Worker Secret，不在前端构建产物中</span></div>
        </div>
      </div>
      <div class="auth-aside-foot"><i></i> STACKPROBE / NEW OPERATOR</div>
    </aside>

    <section class="auth-form-panel">
      <div class="auth-form-head">
        <h2>创建验证账号</h2>
        <p>只需要一个没注册过的邮箱。已有账号？<RouterLink to="/login" class="link">直接登录</RouterLink>。</p>
      </div>

      <form class="form-stack" novalidate @submit.prevent="submit">
        <div v-if="formError" class="form-alert" role="alert" data-testid="register-error">
          <Icon name="alert" :size="17" />
          <span>{{ formError }}</span>
        </div>

        <div class="field">
          <label class="field-label" for="register-name">昵称 <small>2–32 个字符</small></label>
          <input
            id="register-name"
            v-model="form.displayName"
            class="input"
            type="text"
            name="nickname"
            maxlength="32"
            autocomplete="nickname"
            placeholder="例如：林舟"
            :aria-invalid="Boolean(fieldErrors.displayName)"
            data-testid="register-name"
          />
          <span v-if="fieldErrors.displayName" class="field-error">{{ fieldErrors.displayName }}</span>
        </div>

        <div class="field">
          <label class="field-label" for="register-email">邮箱</label>
          <input
            id="register-email"
            v-model="form.email"
            class="input"
            type="email"
            name="email"
            autocomplete="email"
            placeholder="you@example.com"
            :aria-invalid="Boolean(fieldErrors.email)"
            data-testid="register-email"
          />
          <span v-if="fieldErrors.email" class="field-error">{{ fieldErrors.email }}</span>
        </div>

        <div class="field">
          <label class="field-label" for="register-password">密码 <small>至少 8 位，含字母与数字</small></label>
          <input
            id="register-password"
            v-model="form.password"
            class="input"
            type="password"
            name="new-password"
            autocomplete="new-password"
            placeholder="设置一个未被公开过的密码"
            :aria-invalid="Boolean(fieldErrors.password)"
            data-testid="register-password"
          />
          <span v-if="fieldErrors.password" class="field-error">{{ fieldErrors.password }}</span>
        </div>

        <div class="field">
          <label class="field-label" for="register-confirm">确认密码</label>
          <input
            id="register-confirm"
            v-model="form.confirmPassword"
            class="input"
            type="password"
            name="confirm-password"
            autocomplete="new-password"
            placeholder="再输入一次"
            :aria-invalid="Boolean(fieldErrors.confirmPassword)"
            data-testid="register-confirm"
          />
          <span v-if="fieldErrors.confirmPassword" class="field-error">{{ fieldErrors.confirmPassword }}</span>
        </div>

        <label class="checkbox-line">
          <input v-model="showInvite" type="checkbox" data-testid="register-invite-toggle" />
          我有管理员邀请码（仅演示 RBAC）
        </label>

        <div v-if="showInvite" class="field">
          <label class="field-label" for="register-invite">管理员邀请码 <small>可选 · 普通用户无需填写</small></label>
          <input
            id="register-invite"
            v-model="form.adminInviteCode"
            class="input mono"
            type="password"
            name="admin-invite-code"
            autocomplete="off"
            placeholder="输入由部署者提供的邀请码"
            :aria-invalid="Boolean(fieldErrors.adminInviteCode)"
            data-testid="register-invite"
          />
          <span class="field-hint">只随本次请求提交到后端比对；错误邀请码会直接拒绝注册。不会在浏览器里保存或校验真值。</span>
          <span v-if="fieldErrors.adminInviteCode" class="field-error">{{ fieldErrors.adminInviteCode }}</span>
        </div>

        <button class="btn btn-primary btn-lg btn-block" type="submit" :disabled="busy" data-testid="register-submit">
          <span v-if="busy" class="spinner" aria-hidden="true"></span>
          {{ busy ? "正在创建账号…" : "创建账号并进入工作台" }}
          <Icon v-if="!busy" name="arrowRight" :size="18" />
        </button>
      </form>

      <div class="auth-switch">
        已有账号？<RouterLink to="/login" class="link">返回登录</RouterLink>
      </div>
    </section>
  </div>
</template>
