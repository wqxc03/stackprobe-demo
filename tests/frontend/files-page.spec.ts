import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HealthResponse } from "../../src/types/api";

const replace = vi.fn();
vi.mock("vue-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("vue-router")>();
  return {
    ...actual,
    useRouter: () => ({ replace }),
    useRoute: () => ({ fullPath: "/files", query: {} }),
  };
});

vi.mock("../../src/api/health", () => ({ fetchHealth: vi.fn() }));
vi.mock("../../src/api/files", () => ({
  listFiles: vi.fn(),
  uploadFile: vi.fn(),
  deleteFile: vi.fn(),
}));

import * as healthApi from "../../src/api/health";
import * as filesApi from "../../src/api/files";
import FilesPage from "../../src/pages/FilesPage.vue";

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
  requestId: "req-full",
  checks: { database: "ok", storage: "ok" },
  limits,
};

const degradedHealth: HealthResponse = {
  ...fullHealth,
  status: "degraded",
  mode: "degraded",
  requestId: "req-degraded",
  checks: { database: "ok", storage: "disabled" },
};

function mountPage() {
  const pinia = createPinia();
  setActivePinia(pinia);
  return mount(FilesPage, {
    global: {
      plugins: [pinia],
      stubs: {
        RouterLink: { template: "<a><slot /></a>" },
      },
    },
  });
}

function assertNoUploadSurface(wrapper: ReturnType<typeof mountPage>): void {
  expect(wrapper.find('[data-testid="file-pick-btn"]').exists()).toBe(false);
  expect(wrapper.find('[data-testid="file-input"]').exists()).toBe(false);
  expect(wrapper.find('[data-testid="dropzone"]').exists()).toBe(false);
  expect(wrapper.find(".dropzone").exists()).toBe(false);
  expect(wrapper.text()).not.toContain("Cloudflare R2");
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("FilesPage fail-closed storage UX", () => {
  it("never renders upload controls or R2-online copy while health is pending, then shows the degraded panel", async () => {
    let resolveHealth: ((value: HealthResponse) => void) | undefined;
    vi.mocked(healthApi.fetchHealth).mockReturnValue(
      new Promise<HealthResponse>((resolve) => {
        resolveHealth = resolve;
      }),
    );
    const wrapper = mountPage();
    await wrapper.vm.$nextTick();

    expect(wrapper.find('[data-testid="files-unavailable"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="files-degraded"]').exists()).toBe(false);
    expect(wrapper.text()).toContain("正在确认");
    assertNoUploadSurface(wrapper);
    expect(filesApi.listFiles).not.toHaveBeenCalled();

    resolveHealth?.(degradedHealth);
    await flushPromises();
    await wrapper.vm.$nextTick();

    expect(wrapper.find('[data-testid="files-unavailable"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="files-degraded"]').exists()).toBe(true);
    expect(wrapper.text()).toContain("R2 未开通");
    expect(wrapper.text()).toContain("文件功能");
    assertNoUploadSurface(wrapper);
    expect(filesApi.listFiles).not.toHaveBeenCalled();
  });

  it("fails closed when the health probe rejects or reports a full-mode storage error", async () => {
    vi.mocked(healthApi.fetchHealth).mockRejectedValue(new Error("无法连接到服务，请检查网络后重试"));
    const failed = mountPage();
    await flushPromises();
    await failed.vm.$nextTick();
    expect(failed.find('[data-testid="files-unavailable"]').exists()).toBe(true);
    expect(failed.find('[data-testid="files-degraded"]').exists()).toBe(false);
    expect(failed.text()).toContain("无法确认");
    assertNoUploadSurface(failed);
    expect(filesApi.listFiles).not.toHaveBeenCalled();

    vi.mocked(healthApi.fetchHealth).mockResolvedValue({
      ...fullHealth,
      status: "degraded",
      checks: { database: "ok", storage: "error" },
    });
    const broken = mountPage();
    await flushPromises();
    await broken.vm.$nextTick();
    expect(broken.find('[data-testid="files-unavailable"]').exists()).toBe(true);
    expect(broken.text()).toContain("异常");
    assertNoUploadSurface(broken);
    expect(filesApi.listFiles).not.toHaveBeenCalled();
  });

  it("renders the upload surface only after a confirmed full-mode healthy probe", async () => {
    vi.mocked(healthApi.fetchHealth).mockResolvedValue(fullHealth);
    vi.mocked(filesApi.listFiles).mockResolvedValue({ files: [] });
    const wrapper = mountPage();
    await flushPromises();
    await wrapper.vm.$nextTick();
    await flushPromises();

    expect(wrapper.find('[data-testid="files-unavailable"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="files-degraded"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="file-pick-btn"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="file-input"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="dropzone"]').exists()).toBe(true);
    expect(wrapper.text()).toContain("Cloudflare R2");
    expect(filesApi.listFiles).toHaveBeenCalledOnce();
  });
});
