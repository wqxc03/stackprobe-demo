import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminOverview, HealthResponse, User } from "../../src/types/api";

vi.mock("vue-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("vue-router")>();
  return {
    ...actual,
    useRouter: () => ({ replace: vi.fn() }),
    useRoute: () => ({ fullPath: "/admin", query: {} }),
  };
});
vi.mock("../../src/api/admin", () => ({ fetchAdminOverview: vi.fn() }));

import * as adminApi from "../../src/api/admin";
import AdminPage from "../../src/pages/AdminPage.vue";
import { useAdminStore } from "../../src/stores/admin";
import { useAuthStore } from "../../src/stores/auth";
import { useHealthStore } from "../../src/stores/health";

const limits = {
  maxUploadBytes: 2 * 1024 * 1024,
  maxFilesPerUser: 20,
  maxStoragePerUserBytes: 25 * 1024 * 1024,
};
const fullHealth: HealthResponse = {
  status: "ok",
  mode: "full",
  service: "stackprobe-api",
  runtime: "Cloudflare-Workers",
  environment: "production",
  timestamp: "2026-12-31T08:00:00.000Z",
  requestId: "req-admin-full",
  checks: { database: "ok", storage: "ok" },
  limits,
};
const degradedHealth: HealthResponse = {
  ...fullHealth,
  status: "degraded",
  mode: "degraded",
  requestId: "req-admin-degraded",
  checks: { database: "ok", storage: "disabled" },
};
const adminUser: User = {
  id: "admin-page-test",
  email: "admin-page@example.test",
  displayName: "演示管理员",
  role: "admin",
  createdAt: "2026-12-31T08:00:00.000Z",
};
const overview: AdminOverview = {
  totals: { users: 5, admins: 1, notes: 3, files: 2, storageBytes: 2048 },
  recentUsers: [adminUser],
  generatedAt: "2026-12-31T08:30:00.000Z",
};

async function mountPage(health: HealthResponse) {
  const pinia = createPinia();
  setActivePinia(pinia);
  const auth = useAuthStore();
  auth.user = adminUser;
  auth.initialized = true;
  const healthStore = useHealthStore();
  healthStore.health = health;
  healthStore.checkedAt = Date.now();
  healthStore.loading = false;
  vi.mocked(adminApi.fetchAdminOverview).mockResolvedValue(overview);
  const wrapper = mount(AdminPage, { global: { plugins: [pinia] } });
  await flushPromises();
  await wrapper.vm.$nextTick();
  return { wrapper, admin: useAdminStore() };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("AdminPage storage metric wording", () => {
  it("does not claim live R2/file metrics in degraded mode; shows disabled/unactivated placeholders and an explicit note", async () => {
    const { wrapper } = await mountPage(degradedHealth);
    expect(wrapper.get('[data-testid="admin-metric-files"]').text()).toContain("已停用");
    expect(wrapper.get('[data-testid="admin-metric-storage"]').text()).toContain("未开通");
    const metricGridText = wrapper.get(".metric-grid").text();
    expect(metricGridText).not.toContain("R2 对象总大小");
    expect(metricGridText).not.toContain("私有文件");
    expect(wrapper.text()).toContain("降级演示");
  });

  it("shows real file and R2 storage metrics only in confirmed full healthy mode", async () => {
    const { wrapper } = await mountPage(fullHealth);
    expect(wrapper.text()).toContain("私有文件");
    expect(wrapper.text()).toContain("R2 对象总大小");
    expect(wrapper.get('[data-testid="admin-metric-files"]').text()).toContain("2");
    expect(wrapper.get('[data-testid="admin-metric-storage"]').text()).toContain("2.0 KiB");
    expect(wrapper.text()).not.toContain("已停用");
  });
});
