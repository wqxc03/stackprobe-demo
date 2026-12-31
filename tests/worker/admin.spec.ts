import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { apiRequest } from "./helpers";
import { authedRequest, createTestAccount, jsonRequest } from "./fixtures";

interface AdminOverview {
  totals: {
    users: number;
    admins: number;
    notes: number;
    files: number;
    storageBytes: number;
  };
  recentUsers: Array<{
    id: string;
    email: string;
    displayName: string;
    role: string;
    createdAt: string;
  }>;
  generatedAt: string;
}

describe("GET /api/admin/overview", () => {
  it("returns 401 anonymously and 403 for a normal authenticated user", async () => {
    const anonymous = await apiRequest("/api/admin/overview");
    expect(anonymous.status).toBe(401);
    expect(((await anonymous.json()) as { error: { code: string } }).error.code).toBe("UNAUTHORIZED");

    const normal = await createTestAccount("user", "admin-denied");
    const denied = await authedRequest("/api/admin/overview", normal.cookie);
    expect(denied.status).toBe(403);
    const error = (await denied.json()) as { error: { code: string; message: string; requestId: string } };
    expect(error.error.code).toBe("FORBIDDEN");
    expect(error.error.message).toContain("管理员");
    expect(error.error.requestId).toBeTruthy();
  });

  it("returns aggregate metrics and public recent-user fields only for an admin", async () => {
    const admin = await createTestAccount("admin", "admin-allowed");
    const userA = await createTestAccount("user", "overview-a");
    const userB = await createTestAccount("user", "overview-b");

    const note = await jsonRequest(
      "/api/notes",
      "POST",
      { title: "管理员可见的汇总", content: "仅用于计数测试" },
      userA.cookie,
    );
    expect(note.status).toBe(201);

    const overviewRow = await env.DB.prepare(
      `SELECT
         (SELECT COUNT(*) FROM users) AS users,
         (SELECT COUNT(*) FROM users WHERE role = 'admin') AS admins,
         (SELECT COUNT(*) FROM notes) AS notes,
         (SELECT COUNT(*) FROM uploads) AS files,
         (SELECT COALESCE(SUM(size), 0) FROM uploads) AS storage_bytes`,
    ).first<{
      users: number;
      admins: number;
      notes: number;
      files: number;
      storage_bytes: number;
    }>();

    const response = await authedRequest("/api/admin/overview", admin.cookie);
    expect(response.status).toBe(200);
    const rawText = await response.text();
    expect(rawText).not.toMatch(/password_hash|passwordHash|password/i);
    const body = JSON.parse(rawText) as AdminOverview;

    expect(body.totals).toEqual({
      users: overviewRow?.users,
      admins: overviewRow?.admins,
      notes: overviewRow?.notes,
      files: overviewRow?.files,
      storageBytes: overviewRow?.storage_bytes,
    });
    expect(body.totals.users).toBeGreaterThanOrEqual(3);
    expect(body.totals.admins).toBeGreaterThanOrEqual(1);
    expect(body.totals.notes).toBeGreaterThanOrEqual(1);
    expect(Number.isNaN(Date.parse(body.generatedAt))).toBe(false);

    const recentIds = body.recentUsers.map((user) => user.id);
    for (const created of [admin, userA, userB]) {
      expect(recentIds).toContain(created.id);
    }
    for (const recent of body.recentUsers) {
      expect(Object.keys(recent).sort()).toEqual(
        ["createdAt", "displayName", "email", "id", "role"].sort(),
      );
    }
    expect(body.recentUsers.length).toBeLessThanOrEqual(8);
  });
});
