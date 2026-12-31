<script setup lang="ts">
import { onMounted } from "vue";
import { RouterView } from "vue-router";
import AppFooter from "./components/AppFooter.vue";
import AppHeader from "./components/AppHeader.vue";
import ToastStack from "./components/ToastStack.vue";
import { useAuthStore } from "./stores/auth";
import { useHealthStore } from "./stores/health";

const auth = useAuthStore();
const health = useHealthStore();

onMounted(async () => {
  if (!auth.initialized) {
    await auth.restore();
  }
  void health.check();
});
</script>

<template>
  <div class="app-shell">
    <AppHeader />
    <main class="app-main">
      <RouterView v-slot="{ Component }">
        <Transition name="page" mode="out-in">
          <component :is="Component" />
        </Transition>
      </RouterView>
    </main>
    <AppFooter />
    <ToastStack />
  </div>
</template>
