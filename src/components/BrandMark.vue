<script setup lang="ts">
withDefaults(defineProps<{ size?: number }>(), { size: 38 });
</script>

<template>
  <svg
    class="brand-mark"
    :width="size"
    :height="size"
    viewBox="0 0 64 64"
    fill="none"
    role="img"
    aria-label="栈验台标志"
  >
    <rect width="64" height="64" rx="17" fill="#14201e" />
    <rect x="13" y="43" width="38" height="6" rx="3" fill="#ea6a2f" />
    <rect x="18" y="33" width="28" height="6" rx="3" fill="#f58a50" />
    <rect x="24" y="23" width="16" height="6" rx="3" fill="#ffc59f" />
    <circle cx="46" cy="18" r="6" fill="#f5f0e5" />
    <path d="M43.5 18.2 45.4 20l3.1-3.5" stroke="#14201e" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
</template>
