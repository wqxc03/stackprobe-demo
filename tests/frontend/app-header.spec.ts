import { mount, RouterLinkStub } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HealthResponse, User } from "../../src/types/api";

vi.mock("vue-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("vue-router")>();
  return {
    ...actual,
    useRouter: () => ({ push: vi.fn() }),
    useRoute: () => ({ fullPath: "/", meta: {} }),
  };
});

import AppHeader from "../../src/components/AppHeader.vue";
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
  requestId: "req-header-full",
  checks: { database: "ok", storage: "ok" },
  limits,
};
const degradedHealth: HealthResponse = {
  ...fullHealth,
  status: "degraded",
  mode: "degraded",
  requestId: "req-header-degraded",
  checks: { database: "ok", storage: "disabled" },
};
const adminUser: User = {
  id: "admin-header-test",
  email: "header-admin@example.test",
  displayName: "管理员",
  role: "admin",
  createdAt: "2026-12-31T08:00:00.000Z",
};

function mountHeader(health: HealthResponse | null, checkedAt: number | null) {
  const pinia = createPinia();
  setActivePinia(pinia);
  const auth = useAuthStore();
  auth.user = adminUser;
  auth.initialized = true;
  const healthStore = useHealthStore();
  healthStore.health = health;
  healthStore.checkedAt = checkedAt;
  healthStore.loading = false;
  return mount(AppHeader, {
    global: {
      plugins: [pinia],
      stubs: { RouterLink: RouterLinkStub },
    },
  });
}

function linkTexts(wrapper: ReturnType<typeof mountHeader>): string[] {
  return wrapper.findAll("a").map((link) => link.text().trim());
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("AppHeader file navigation follows confirmed storage availability", () => {
  it("shows 文件 / 私有文件柜 links in confirmed full R2 mode", () => {
    const wrapper = mountHeader(fullHealth, Date.now());
    const texts = linkTexts(wrapper);
    expect(texts).toContain("文件");
    expect(texts).toContain("管理概览");
  });

  it("hides file links in degraded mode and while storage health is still unknown", () => {
    const degraded = mountHeader(degradedHealth, Date.now());
    expect(linkTexts(degraded)).not.toContain("文件");
    expect(linkTexts(degraded)).toContain("笔记");
    expect(linkTexts(degraded)).toContain("管理概览");

    const pending = mountHeader(null, null);
    expect(linkTexts(pending)).not.toContain("文件");
    expect(linkTexts(pending)).toContain("笔记");
  });
});
