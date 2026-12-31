<script setup lang="ts">
type PillTone = "success" | "accent" | "teal" | "warn" | "danger" | "neutral" | "dark";

withDefaults(defineProps<{ label: string; tone?: PillTone }>(), {
  tone: "neutral",
});
</script>

<template>
  <span :class="`pill pill-${tone}`"><slot>{{ label }}</slot></span>
</template>
