import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HealthResponse } from "../../src/types/api";

vi.mock("../../src/api/health", () => ({
  fetchHealth: vi.fn(),
}));

import * as healthApi from "../../src/api/health";
import { useHealthStore } from "../../src/stores/health";

const limits = {
  maxUploadBytes: 2 * 1024 * 1024,
  maxFilesPerUser: 20,
  maxStoragePerUserBytes: 25 * 1024 * 1024,
};

const fullResponse: HealthResponse = {
  status: "ok",
  mode: "full",
  service: "stackprobe-api",
  runtime: "Cloudflare-Workers",
  environment: "production",
  timestamp: "2026-12-31T08:00:00.000Z",
  requestId: "req-1",
  checks: { database: "ok", storage: "ok" },
  limits,
};

const degradedResponse: HealthResponse = {
  ...fullResponse,
  status: "degraded",
  mode: "degraded",
  checks: { database: "ok", storage: "disabled" },
  requestId: "req-2",
};

beforeEach(() => {
  setActivePinia(createPinia());
  vi.clearAllMocks();
});

describe("health store modes", () => {
  it("marks a full-mode response with D1 and R2 ok as healthy and operational", async () => {
    vi.mocked(healthApi.fetchHealth).mockResolvedValue(fullResponse);
    const store = useHealthStore();
    await store.check();
    expect(store.health).toEqual(fullResponse);
    expect(store.isHealthy).toBe(true);
    expect(store.isDegraded).toBe(false);
    expect(store.isOperational).toBe(true);
    expect(store.isStorageAvailable).toBe(true);
    expect(store.error).toBeNull();
    expect(store.loading).toBe(false);
  });

  it("treats mode=degraded with D1 ok and storage disabled as an expected degraded state, not an error", async () => {
    vi.mocked(healthApi.fetchHealth).mockResolvedValue(degradedResponse);
    const store = useHealthStore();
    await store.check();
    expect(store.health).toEqual(degradedResponse);
    expect(store.isHealthy).toBe(false);
    expect(store.isDegraded).toBe(true);
    expect(store.isOperational).toBe(true);
    expect(store.isStorageAvailable).toBe(false);
    expect(store.error).toBeNull();
  });

  it("does not treat full mode with a broken storage check as expected degraded mode", async () => {
    vi.mocked(healthApi.fetchHealth).mockResolvedValue({
      ...fullResponse,
      status: "degraded",
      checks: { database: "ok", storage: "error" },
    });
    const store = useHealthStore();
    await store.check();
    expect(store.isHealthy).toBe(false);
    expect(store.isDegraded).toBe(false);
    expect(store.isOperational).toBe(false);
    expect(store.isStorageAvailable).toBe(false);
    expect(store.error).toContain("异常");
  });

  it("surfaces a network/503 failure and clears the previous health snapshot", async () => {
    vi.mocked(healthApi.fetchHealth).mockRejectedValue(new Error("无法连接到服务"));
    const store = useHealthStore();
    store.health = fullResponse;
    await store.check();
    expect(store.health).toBeNull();
    expect(store.isOperational).toBe(false);
    expect(store.isStorageAvailable).toBe(false);
    expect(store.error).toBe("无法连接到服务");
  });

  it("keeps storage unavailable before the first probe resolves and whenever the probe is not a confirmed full healthy response", async () => {
    let resolveProbe: ((value: HealthResponse) => void) | undefined;
    const pending = new Promise<HealthResponse>((resolve) => {
      resolveProbe = resolve;
    });
    vi.mocked(healthApi.fetchHealth).mockReturnValue(pending);
    const store = useHealthStore();
    expect(store.isStorageAvailable).toBe(false);
    expect(store.isOperational).toBe(false);
    const checking = store.check();
    expect(store.isStorageAvailable).toBe(false);
    expect(store.isOperational).toBe(false);
    resolveProbe?.(fullResponse);
    await checking;
    expect(store.isStorageAvailable).toBe(true);
    expect(store.isOperational).toBe(true);
  });
});
