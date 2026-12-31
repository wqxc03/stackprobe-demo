import { computed, ref } from "vue";
import { defineStore } from "pinia";
import type { HealthResponse } from "../types/api";
import { errorMessage } from "../lib/format";
import { DEFAULT_UPLOAD_LIMITS } from "../lib/upload";
import * as healthApi from "../api/health";

export const useHealthStore = defineStore("health", () => {
  const health = ref<HealthResponse | null>(null);
  const loading = ref(false);
  const error = ref<string | null>(null);
  const checkedAt = ref<number | null>(null);

  const isHealthy = computed(() => health.value?.status === "ok");
  // Fail closed: UI may show upload/file surfaces only after a positive health
  // response proving full mode with both D1 and R2 healthy.
  const isStorageAvailable = computed(
    () =>
      health.value?.status === "ok" &&
      health.value.mode === "full" &&
      health.value.checks.database === "ok" &&
      health.value.checks.storage === "ok",
  );
  const isDegraded = computed(
    () =>
      health.value?.mode === "degraded" &&
      health.value?.status === "degraded" &&
      health.value.checks.database === "ok" &&
      health.value.checks.storage === "disabled",
  );
  const isOperational = computed(() => isHealthy.value || isDegraded.value);
  const limits = computed(() => health.value?.limits ?? DEFAULT_UPLOAD_LIMITS);
  let inflight: Promise<void> | null = null;

  async function performCheck(): Promise<void> {
    loading.value = true;
    error.value = null;
    try {
      health.value = await healthApi.fetchHealth();
      if (
        health.value.status !== "ok" &&
        !(
          health.value.mode === "degraded" &&
          health.value.checks.database === "ok" &&
          health.value.checks.storage === "disabled"
        )
      ) {
        error.value = "D1 或 R2 绑定状态异常，请稍后重试。";
      }
    } catch (cause) {
      health.value = null;
      error.value = errorMessage(cause, "无法获取实时健康状态");
    } finally {
      checkedAt.value = Date.now();
      loading.value = false;
    }
  }

  function check(): Promise<void> {
    if (!inflight) {
      inflight = performCheck().finally(() => {
        inflight = null;
      });
    }
    return inflight;
  }

  async function ensureChecked(): Promise<void> {
    if (!health.value) {
      await check();
    } else if (inflight) {
      await inflight;
    }
  }

  return {
    health,
    loading,
    error,
    checkedAt,
    isHealthy,
    isStorageAvailable,
    isDegraded,
    isOperational,
    limits,
    check,
    ensureChecked,
  };
});
