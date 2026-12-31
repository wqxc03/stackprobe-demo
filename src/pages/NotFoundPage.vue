<script setup lang="ts">
import Icon from "../components/Icon.vue";
</script>

<template>
  <div class="container not-found">
    <div class="not-found-code">4<span>0</span>4</div>
    <h1>这条路径不在验证计划里</h1>
    <p>它既不是前端路由，也不是 /api/* 接口。回到总览，或直接查看实时健康状态。</p>
    <div style="display: flex; flex-wrap: wrap; gap: 9px; justify-content: center; margin-top: 8px">
      <RouterLink to="/" class="btn btn-primary">回到总览 <Icon name="arrowRight" :size="17" /></RouterLink>
      <a href="/api/health" class="btn btn-outline" target="_blank" rel="noopener">查看 /api/health</a>
    </div>
  </div>
</template>
