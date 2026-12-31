<script setup lang="ts">
import BrandMark from "./BrandMark.vue";
</script>

<template>
  <footer class="site-footer">
    <div class="container footer-inner">
      <span class="footer-brand"><BrandMark :size="22" /> 栈验台 StackProbe</span>
      <span>Cloudflare Workers 全栈可行性验证 · 仅用于演示与评估</span>
      <div class="footer-stack" aria-label="技术栈">
        <span>Vue 3</span>
        <span>Hono</span>
        <span>D1</span>
        <span>R2</span>
        <span>Wrangler</span>
      </div>
    </div>
  </footer>
</template>
