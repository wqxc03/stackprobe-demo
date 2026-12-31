<script setup lang="ts">
import { reactive, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useAuthStore } from "../stores/auth";
import { useToastStore } from "../stores/toast";
import { ApiError } from "../api/http";
import { errorMessage } from "../lib/format";
import Icon from "../components/Icon.vue";
import BrandMark from "../components/BrandMark.vue";

const auth = useAuthStore();
const toast = useToastStore();
const router = useRouter();
const route = useRoute();

const form = reactive({ email: "", password: "" });
const fieldErrors = ref<Record<string, string>>({});
const formError = ref("");
const busy = ref(false);

function safeRedirect(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (!value.startsWith("/") || value.startsWith("//")) return null;
  if (value.startsWith("/login") || value.startsWith("/register")) return null;
  return value;
}

function validate(): boolean {
  const errors: Record<string, string> = {};
  if (!form.email.trim()) {
    errors.email = "请输入邮箱地址";
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) {
    errors.email = "邮箱格式不正确";
  }
  if (!form.password) {
    errors.password = "请输入密码";
  }
  fieldErrors.value = errors;
  return Object.keys(errors).length === 0;
}

async function submit(): Promise<void> {
  if (busy.value || !validate()) return;
  busy.value = true;
  formError.value = "";
  try {
    const user = await auth.login({ email: form.email.trim(), password: form.password });
    toast.success(`欢迎回来，${user.displayName}`);
    await router.replace(safeRedirect(route.query.redirect) ?? "/notes");
  } catch (cause) {
    if (cause instanceof ApiError) {
      formError.value = cause.message;
      if (cause.details?.fields) {
        fieldErrors.value = { ...fieldErrors.value, ...cause.details.fields };
      }
    } else {
      formError.value = errorMessage(cause, "登录失败，请稍后重试");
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
        <span class="eyebrow" style="margin-top: 28px">Session · D1 backed</span>
        <h1>欢迎回来，<br />继续验证。</h1>
        <p>登录凭据只通过同源 /api/auth/login 提交。后端用 PBKDF2 派生校验密码，再签发一个只存哈希的服务端会话。</p>
        <div class="auth-points">
          <div class="auth-point"><Icon name="shield" :size="17" /><span>HttpOnly Cookie，前端脚本读不到会话令牌</span></div>
          <div class="auth-point"><Icon name="database" :size="17" /><span>会话持久化在 D1，退出时立即撤销</span></div>
          <div class="auth-point"><Icon name="lock" :size="17" /><span>登录失败统一返回相同提示，不泄露邮箱是否存在</span></div>
        </div>
      </div>
      <div class="auth-aside-foot"><i></i> STACKPROBE / RETURNING OPERATOR</div>
    </aside>

    <section class="auth-form-panel">
      <div class="auth-form-head">
        <h2>登录验证台</h2>
        <p>还没有账号？<RouterLink to="/register" class="link">先创建一个</RouterLink>，只需邮箱和密码。</p>
      </div>

      <form class="form-stack" novalidate @submit.prevent="submit">
        <div v-if="formError" class="form-alert" role="alert" data-testid="login-error">
          <Icon name="alert" :size="17" />
          <span>{{ formError }}</span>
        </div>

        <div class="field">
          <label class="field-label" for="login-email">邮箱</label>
          <input
            id="login-email"
            v-model="form.email"
            class="input"
            type="email"
            name="email"
            autocomplete="email"
            placeholder="you@example.com"
            :aria-invalid="Boolean(fieldErrors.email)"
            data-testid="login-email"
          />
          <span v-if="fieldErrors.email" class="field-error">{{ fieldErrors.email }}</span>
        </div>

        <div class="field">
          <label class="field-label" for="login-password">密码</label>
          <input
            id="login-password"
            v-model="form.password"
            class="input"
            type="password"
            name="password"
            autocomplete="current-password"
            placeholder="输入你的密码"
            :aria-invalid="Boolean(fieldErrors.password)"
            data-testid="login-password"
          />
          <span v-if="fieldErrors.password" class="field-error">{{ fieldErrors.password }}</span>
        </div>

        <button class="btn btn-primary btn-lg btn-block" type="submit" :disabled="busy" data-testid="login-submit">
          <span v-if="busy" class="spinner" aria-hidden="true"></span>
          {{ busy ? "正在建立会话…" : "登录" }}
          <Icon v-if="!busy" name="arrowRight" :size="18" />
        </button>
      </form>

      <div class="auth-meta-badges">
        <span>POST /api/auth/login</span>
        <span>HttpOnly + SameSite=Lax</span>
        <span>7 天会话</span>
      </div>
      <div class="auth-switch">
        还没有账号？<RouterLink to="/register" class="link">创建一个验证账号</RouterLink>
      </div>
    </section>
  </div>
</template>
