import { ref } from "vue";
import { defineStore } from "pinia";

export type ToastKind = "success" | "error" | "info";

export interface ToastItem {
  id: string;
  message: string;
  kind: ToastKind;
}

export const useToastStore = defineStore("toast", () => {
  const items = ref<ToastItem[]>([]);

  function remove(id: string): void {
    items.value = items.value.filter((item) => item.id !== id);
  }

  function push(message: string, kind: ToastKind = "info", durationMs = 3600): void {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    items.value = [...items.value.slice(-3), { id, message, kind }];
    if (typeof window !== "undefined") {
      window.setTimeout(() => remove(id), durationMs);
    }
  }

  function success(message: string): void {
    push(message, "success");
  }

  function error(message: string): void {
    push(message, "error", 4800);
  }

  return { items, push, success, error, remove };
});
