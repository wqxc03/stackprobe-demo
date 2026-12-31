import { describe, expect, it } from "vitest";
import { worker } from "./helpers";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe("GET /api/health", () => {
  it("reports the Workers runtime, D1 and R2 binding health", async () => {
    const response = await worker.fetch("https://example.test/api/health");
    const body = (await response.json()) as {
      status: string;
      service: string;
      runtime: string;
      environment: string;
      timestamp: string;
      requestId: string;
      checks: { database: string; storage: string };
      limits: {
        maxUploadBytes: number;
        maxFilesPerUser: number;
        maxStoragePerUserBytes: number;
      };
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("x-request-id")).toBe(body.requestId);
    expect(body).toMatchObject({
      status: "ok",
      service: "stackprobe-api",
      runtime: "Cloudflare-Workers",
      environment: "test",
      checks: { database: "ok", storage: "ok" },
    });
    expect(body.requestId).toMatch(UUID_RE);
    expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
    expect(body.limits).toEqual({
      maxUploadBytes: 2 * 1024 * 1024,
      maxFilesPerUser: 20,
      maxStoragePerUserBytes: 25 * 1024 * 1024,
    });
  });

  it("returns a structured JSON 404 for an unknown API route", async () => {
    const response = await worker.fetch("https://example.test/api/does-not-exist");
    const body = (await response.json()) as {
      error: { code: string; message: string; requestId: string };
    };

    expect(response.status).toBe(404);
    expect(body.error.code).toBe("NOT_FOUND");
    expect(body.error.message).toBeTypeOf("string");
    expect(body.error.requestId).toMatch(UUID_RE);
  });
});
