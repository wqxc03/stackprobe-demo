import { computed, ref } from "vue";
import { defineStore } from "pinia";
import type { LoginPayload, RegisterPayload, User } from "../types/api";
import * as authApi from "../api/auth";

export const useAuthStore = defineStore("auth", () => {
  const user = ref<User | null>(null);
  const initialized = ref(false);
  const loading = ref(false);

  const isAuthenticated = computed(() => user.value !== null);
  const isAdmin = computed(() => user.value?.role === "admin");

  async function restore(): Promise<void> {
    loading.value = true;
    try {
      const payload = await authApi.fetchMe();
      user.value = payload.user;
    } catch {
      user.value = null;
    } finally {
      initialized.value = true;
      loading.value = false;
    }
  }

  async function login(payload: LoginPayload): Promise<User> {
    loading.value = true;
    try {
      const result = await authApi.login(payload);
      user.value = result.user;
      initialized.value = true;
      return result.user;
    } finally {
      loading.value = false;
    }
  }

  async function register(payload: RegisterPayload): Promise<User> {
    loading.value = true;
    try {
      const result = await authApi.register(payload);
      user.value = result.user;
      initialized.value = true;
      return result.user;
    } finally {
      loading.value = false;
    }
  }

  async function logout(): Promise<void> {
    loading.value = true;
    try {
      await authApi.logout();
    } finally {
      user.value = null;
      initialized.value = true;
      loading.value = false;
    }
  }

  return {
    user,
    initialized,
    loading,
    isAuthenticated,
    isAdmin,
    restore,
    login,
    register,
    logout,
  };
});
