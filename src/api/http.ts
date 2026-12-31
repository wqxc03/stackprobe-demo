import type { ApiErrorPayload } from "../types/api";

export interface ApiErrorInit {
  status: number;
  code: string;
  requestId: string;
  details?: ApiErrorPayload["error"]["details"];
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string;
  readonly details?: ApiErrorPayload["error"]["details"];

  constructor(message: string, init: ApiErrorInit) {
    super(message);
    this.name = "ApiError";
    this.status = init.status;
    this.code = init.code;
    this.requestId = init.requestId;
    this.details = init.details;
  }
}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  formData?: FormData;
  signal?: AbortSignal;
}

export async function apiFetch<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  if (!path.startsWith("/api/")) {
    throw new ApiError("前端只能通过同源 /api/* 访问后端", {
      status: 0,
      code: "INVALID_PATH",
      requestId: "",
    });
  }

  const headers = new Headers({ Accept: "application/json" });
  let body: BodyInit | undefined;
  if (options.formData) {
    body = options.formData;
  } else if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(options.body);
  }

  let response: Response;
  try {
    response = await fetch(path, {
      method: options.method ?? "GET",
      credentials: "same-origin",
      headers,
      body,
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw error;
    }
    throw new ApiError("无法连接到服务，请检查网络后重试", {
      status: 0,
      code: "NETWORK_ERROR",
      requestId: "",
    });
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = response.headers.get("content-type") ?? "";
  let payload: unknown = null;
  if (contentType.includes("application/json")) {
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const errorPayload = (payload as Partial<ApiErrorPayload> | null)?.error;
    throw new ApiError(
      typeof errorPayload?.message === "string" && errorPayload.message
        ? errorPayload.message
        : `请求失败（HTTP ${response.status}）`,
      {
        status: response.status,
        code: typeof errorPayload?.code === "string" ? errorPayload.code : "HTTP_ERROR",
        requestId:
          (typeof errorPayload?.requestId === "string" && errorPayload.requestId) ||
          response.headers.get("x-request-id") ||
          "",
        details: errorPayload?.details,
      },
    );
  }

  return payload as T;
}

export const api = {
  get<T>(path: string, signal?: AbortSignal): Promise<T> {
    return apiFetch<T>(path, { method: "GET", signal });
  },
  post<T>(path: string, body?: unknown): Promise<T> {
    return apiFetch<T>(path, { method: "POST", body });
  },
  patch<T>(path: string, body: unknown): Promise<T> {
    return apiFetch<T>(path, { method: "PATCH", body });
  },
  delete<T>(path: string): Promise<T> {
    return apiFetch<T>(path, { method: "DELETE" });
  },
  upload<T>(path: string, formData: FormData): Promise<T> {
    return apiFetch<T>(path, { method: "POST", formData });
  },
};
