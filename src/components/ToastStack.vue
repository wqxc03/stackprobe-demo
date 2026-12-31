<script setup lang="ts">
import { useToastStore, type ToastKind } from "../stores/toast";
import Icon, { type IconName } from "./Icon.vue";

const toast = useToastStore();

function iconFor(kind: ToastKind): IconName {
  if (kind === "success") return "checkCircle";
  if (kind === "error") return "alert";
  return "info";
}
</script>

<template>
  <div class="toast-stack" aria-live="polite" aria-atomic="false">
    <TransitionGroup name="toast">
      <div
        v-for="item in toast.items"
        :key="item.id"
        class="toast"
        :class="`is-${item.kind}`"
        :role="item.kind === 'error' ? 'alert' : 'status'"
        data-testid="toast"
      >
        <Icon :name="iconFor(item.kind)" :size="18" />
        <span>{{ item.message }}</span>
        <button type="button" class="toast-close" aria-label="关闭提示" @click="toast.remove(item.id)">
          <Icon name="close" :size="14" />
        </button>
      </div>
    </TransitionGroup>
  </div>
</template>
