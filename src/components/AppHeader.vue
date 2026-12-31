<script setup lang="ts">
import { ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useAuthStore } from "../stores/auth";
import { useHealthStore } from "../stores/health";
import { useToastStore } from "../stores/toast";
import { errorMessage, initials } from "../lib/format";
import BrandMark from "./BrandMark.vue";
import Icon from "./Icon.vue";

const auth = useAuthStore();
const health = useHealthStore();
const toast = useToastStore();
const route = useRoute();
const router = useRouter();
const mobileOpen = ref(false);
const busy = ref(false);

watch(
  () => route.fullPath,
  () => {
    mobileOpen.value = false;
  },
);

async function handleLogout(): Promise<void> {
  if (busy.value) return;
  busy.value = true;
  try {
    await auth.logout();
    toast.success("已安全退出，服务端会话已撤销");
  } catch (cause) {
    toast.error(errorMessage(cause, "退出请求未完成，本地登录状态已清除"));
  } finally {
    busy.value = false;
    mobileOpen.value = false;
    if (route.meta.requiresAuth) {
      await router.push("/");
    }
  }
}
</script>

<template>
  <header class="site-header">
    <div class="container header-inner">
      <RouterLink to="/" class="brand" aria-label="栈验台首页">
        <BrandMark />
        <span class="brand-copy">
          <strong>栈验台</strong>
          <small>STACKPROBE / CF-01</small>
        </span>
      </RouterLink>

      <nav class="nav-links desktop-nav" aria-label="主导航">
        <RouterLink to="/" class="nav-link" active-class="" exact-active-class="router-link-active">总览</RouterLink>
        <RouterLink v-if="auth.isAuthenticated" to="/notes" class="nav-link">笔记</RouterLink>
        <RouterLink v-if="auth.isAuthenticated && health.isStorageAvailable" to="/files" class="nav-link">文件</RouterLink>
        <RouterLink v-if="auth.isAdmin" to="/admin" class="nav-link">
          管理概览 <i class="nav-dot" aria-hidden="true"></i>
        </RouterLink>
      </nav>

      <div class="header-actions">
        <template v-if="auth.isAuthenticated && auth.user">
          <div class="user-chip" data-testid="user-chip">
            <span class="avatar" :class="{ 'avatar-accent': auth.isAdmin }" aria-hidden="true">{{ initials(auth.user.displayName) }}</span>
            <span class="user-meta">
              <strong>{{ auth.user.displayName }}</strong>
              <small :class="{ 'is-admin': auth.isAdmin }">{{ auth.isAdmin ? "管理员 · RBAC" : "普通用户" }}</small>
            </span>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" :disabled="busy" data-testid="logout-btn" @click="handleLogout">
            <Icon name="logout" :size="17" />
            <span>退出</span>
          </button>
        </template>
        <template v-else>
          <RouterLink to="/login" class="btn btn-ghost">登录</RouterLink>
          <RouterLink to="/register" class="btn btn-primary btn-sm">
            创建账号 <Icon name="arrowRight" :size="16" />
          </RouterLink>
        </template>
        <button
          type="button"
          class="mobile-toggle"
          :aria-label="mobileOpen ? '关闭导航菜单' : '打开导航菜单'"
          :aria-expanded="mobileOpen"
          aria-controls="mobile-nav"
          @click="mobileOpen = !mobileOpen"
        >
          <Icon :name="mobileOpen ? 'close' : 'menu'" :size="21" />
        </button>
      </div>
    </div>

    <Transition name="drawer">
      <nav v-if="mobileOpen" id="mobile-nav" class="mobile-panel" aria-label="移动导航">
        <RouterLink to="/" class="nav-link">总览</RouterLink>
        <RouterLink v-if="auth.isAuthenticated" to="/notes" class="nav-link">笔记工作台</RouterLink>
        <RouterLink v-if="auth.isAuthenticated && health.isStorageAvailable" to="/files" class="nav-link">私有文件柜</RouterLink>
        <RouterLink v-if="auth.isAdmin" to="/admin" class="nav-link">管理概览</RouterLink>
        <div class="mobile-panel-actions">
          <template v-if="auth.isAuthenticated">
            <button type="button" class="btn btn-outline btn-sm" :disabled="busy" @click="handleLogout">
              <Icon name="logout" :size="16" /> 退出登录
            </button>
          </template>
          <template v-else>
            <RouterLink to="/login" class="btn btn-outline btn-sm">登录</RouterLink>
            <RouterLink to="/register" class="btn btn-primary btn-sm">创建账号</RouterLink>
          </template>
        </div>
      </nav>
    </Transition>
  </header>
</template>
