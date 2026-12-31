import { ref } from "vue";
import { defineStore } from "pinia";
import type { AdminOverview } from "../types/api";
import { errorMessage } from "../lib/format";
import * as adminApi from "../api/admin";

export const useAdminStore = defineStore("admin", () => {
  const overview = ref<AdminOverview | null>(null);
  const loading = ref(false);
  const error = ref<string | null>(null);

  async function fetchOverview(): Promise<void> {
    loading.value = true;
    error.value = null;
    try {
      overview.value = await adminApi.fetchAdminOverview();
    } catch (cause) {
      error.value = errorMessage(cause, "加载管理概览失败");
      throw cause;
    } finally {
      loading.value = false;
    }
  }

  return { overview, loading, error, fetchOverview };
});
