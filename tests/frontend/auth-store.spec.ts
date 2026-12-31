import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/api/auth", () => ({
  fetchMe: vi.fn(),
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
}));

import * as authApi from "../../src/api/auth";
import { useAuthStore } from "../../src/stores/auth";
import type { User } from "../../src/types/api";

const normalUser: User = {
  id: "u-1",
  email: "lin@example.test",
  displayName: "林舟",
  role: "user",
  createdAt: "2026-12-31T07:00:00.000Z",
};
const adminUser: User = { ...normalUser, id: "u-admin", role: "admin", displayName: "管理员" };

beforeEach(() => {
  setActivePinia(createPinia());
  vi.clearAllMocks();
});

describe("auth store", () => {
  it("restores a session from /api/auth/me and exposes role computed properties", async () => {
    vi.mocked(authApi.fetchMe).mockResolvedValue({ user: adminUser });
    const store = useAuthStore();

    expect(store.initialized).toBe(false);
    await store.restore();
    expect(authApi.fetchMe).toHaveBeenCalledOnce();
    expect(store.user).toEqual(adminUser);
    expect(store.initialized).toBe(true);
    expect(store.isAuthenticated).toBe(true);
    expect(store.isAdmin).toBe(true);
    expect(store.loading).toBe(false);

    vi.mocked(authApi.fetchMe).mockResolvedValue({ user: null });
    const anonymous = useAuthStore();
    // setActivePinia created a single store for this test; reset through a fresh pinia to simulate a new tab.
    setActivePinia(createPinia());
    const fresh = useAuthStore();
    fresh.user = null;
    fresh.initialized = false;
    await fresh.restore();
    expect(fresh.user).toBeNull();
    expect(fresh.isAuthenticated).toBe(false);
    expect(fresh.isAdmin).toBe(false);
    expect(anonymous).toBeDefined();
  });

  it("logs in, registers, keeps user state in memory, and clears it on logout", async () => {
    vi.mocked(authApi.login).mockResolvedValue({ user: normalUser });
    vi.mocked(authApi.register).mockResolvedValue({ user: adminUser });
    vi.mocked(authApi.logout).mockResolvedValue(undefined);
    const store = useAuthStore();

    await store.login({ email: normalUser.email, password: "Passw0rd!2026" });
    expect(authApi.login).toHaveBeenCalledWith({ email: normalUser.email, password: "Passw0rd!2026" });
    expect(store.user).toEqual(normalUser);
    expect(store.isAuthenticated).toBe(true);

    await store.register({
      displayName: "管理员",
      email: "admin@example.test",
      password: "Passw0rd!2026",
      adminInviteCode: "code",
    });
    expect(store.user).toEqual(adminUser);
    expect(store.isAdmin).toBe(true);

    await store.logout();
    expect(authApi.logout).toHaveBeenCalledOnce();
    expect(store.user).toBeNull();
    expect(store.isAuthenticated).toBe(false);
  });

  it("does not retain a user when login fails, and still clears local state if logout fails", async () => {
    vi.mocked(authApi.login).mockRejectedValue(new Error("bad credentials"));
    vi.mocked(authApi.logout).mockRejectedValue(new Error("network"));
    const store = useAuthStore();
    await expect(store.login({ email: normalUser.email, password: "wrong" })).rejects.toThrow("bad credentials");
    expect(store.user).toBeNull();
    expect(store.loading).toBe(false);

    store.user = normalUser;
    await expect(store.logout()).rejects.toThrow("network");
    expect(store.user).toBeNull();
  });
});
