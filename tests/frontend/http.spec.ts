import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiFetch, api } from "../../src/api/http";

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("apiFetch / api helper", () => {
  it("sends GET requests with same-origin credentials and Accept: application/json", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ notes: [] }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await api.get<{ notes: unknown[] }>("/api/notes");
    expect(result).toEqual({ notes: [] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [path, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(path).toBe("/api/notes");
    expect(init.method).toBe("GET");
    expect(init.credentials).toBe("same-origin");
    expect(new Headers(init.headers).get("accept")).toBe("application/json");
    expect(init.body).toBeUndefined();
  });

  it("serializes JSON bodies and preserves PATCH/DELETE verbs", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ note: { id: "n1" } }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);

    await api.patch("/api/notes/n1", { title: "新标题" });
    const patchInit = fetchMock.mock.calls[0]![1] as RequestInit;
    expect(patchInit.method).toBe("PATCH");
    expect(new Headers(patchInit.headers).get("content-type")).toBe("application/json");
    expect(patchInit.body).toBe(JSON.stringify({ title: "新标题" }));

    const deleted = await api.delete<{ ignored?: boolean }>("/api/notes/n1");
    expect(deleted).toBeUndefined();
    expect((fetchMock.mock.calls[1]![1] as RequestInit).method).toBe("DELETE");
  });

  it("does not set a manual Content-Type for FormData uploads", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ file: { id: "f1" } }, 201));
    vi.stubGlobal("fetch", fetchMock);
    const form = new FormData();
    form.append("file", new File(["png"], "a.png", { type: "image/png" }));

    await api.upload("/api/files", form);
    const init = fetchMock.mock.calls[0]![1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(init.body).toBe(form);
    expect(new Headers(init.headers).has("content-type")).toBe(false);
  });

  it("turns structured API errors into ApiError with status, code, requestId and details", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "提交的数据未通过校验",
            requestId: "req-123",
            details: { fields: { password: "密码至少 8 位" } },
          },
        },
        400,
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const error = await api.post("/api/auth/register", { password: "x" }).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      name: "ApiError",
      status: 400,
      code: "VALIDATION_ERROR",
      message: "提交的数据未通过校验",
      requestId: "req-123",
      details: { fields: { password: "密码至少 8 位" } },
    });
  });

  it("wraps network failures and rejects paths that bypass /api", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    const networkError = await apiFetch("/api/health").catch((reason: unknown) => reason);
    expect(networkError).toBeInstanceOf(ApiError);
    expect(networkError).toMatchObject({ status: 0, code: "NETWORK_ERROR" });

    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(apiFetch("https://evil.example/api/health")).rejects.toMatchObject({
      code: "INVALID_PATH",
    });
    await expect(apiFetch("/other")).rejects.toMatchObject({ code: "INVALID_PATH" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("falls back to a generic message when an error response is not JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("Bad gateway", { status: 502, headers: { "content-type": "text/plain", "x-request-id": "edge-502" } })),
    );
    const error = await apiFetch("/api/health").catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 502, code: "HTTP_ERROR", requestId: "edge-502" });
  });
});
