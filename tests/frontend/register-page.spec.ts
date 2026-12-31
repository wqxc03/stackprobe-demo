import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HealthResponse } from "../../src/types/api";

vi.mock("vue-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("vue-router")>();
  return {
    ...actual,
    useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
    useRoute: () => ({ query: {}, fullPath: "/register" }),
  };
});
vi.mock("../../src/api/health", () => ({ fetchHealth: vi.fn() }));

import * as healthApi from "../../src/api/health";
import RegisterPage from "../../src/pages/RegisterPage.vue";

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
  requestId: "req-register-full",
  checks: { database: "ok", storage: "ok" },
  limits,
};

const degradedHealth: HealthResponse = {
  ...fullHealth,
  status: "degraded",
  mode: "degraded",
  requestId: "req-register-degraded",
  checks: { database: "ok", storage: "disabled" },
};

function mountPage() {
  const pinia = createPinia();
  setActivePinia(pinia);
  return mount(RegisterPage, {
    global: {
      plugins: [pinia],
      stubs: { RouterLink: { template: "<a><slot /></a>" } },
    },
  });
}

function expectNoOnlineR2Claim(text: string): void {
  expect(text).not.toContain("上传的图片和 PDF 存在私有 R2 桶");
  expect(text).not.toContain("R2 文件经签名会话鉴权");
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("RegisterPage degraded-mode honesty", () => {
  it("makes no R2-online claim while health is pending, then explains the degraded deployment after the probe resolves", async () => {
    let resolveHealth: ((value: HealthResponse) => void) | undefined;
    vi.mocked(healthApi.fetchHealth).mockReturnValue(
      new Promise<HealthResponse>((resolve) => {
        resolveHealth = resolve;
      }),
    );
    const wrapper = mountPage();
    await wrapper.vm.$nextTick();

    const pendingNote = wrapper.get('[data-testid="register-r2-note"]').text();
    expect(pendingNote).toContain("尚未确认");
    expect(pendingNote).toContain("保持隐藏");
    expectNoOnlineR2Claim(wrapper.text());

    resolveHealth?.(degradedHealth);
    await flushPromises();
    await wrapper.vm.$nextTick();

    const degradedNote = wrapper.get('[data-testid="register-r2-note"]').text();
    expect(degradedNote).toContain("R2 未开通");
    expect(degradedNote).toContain("文件上传与下载暂不可用");
    expect(wrapper.text()).toContain("公网文件功能当前停用");
    expectNoOnlineR2Claim(wrapper.text());
  });

  it("shows the full R2 explanation only after a confirmed full healthy response", async () => {
    vi.mocked(healthApi.fetchHealth).mockResolvedValue(fullHealth);
    const wrapper = mountPage();
    await flushPromises();
    await wrapper.vm.$nextTick();
    expect(wrapper.get('[data-testid="register-r2-note"]').text()).toContain(
      "上传的图片和 PDF 存在私有 R2 桶",
    );
    expect(wrapper.text()).toContain("R2 文件经签名会话鉴权");
  });
});
