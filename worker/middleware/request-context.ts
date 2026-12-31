import type { Context, MiddlewareHandler } from "hono";
import type { AppEnv, ErrorPayload, ErrorStatus } from "../types";
import { AppError } from "../lib/errors";
import { logEvent } from "../lib/logger";

const API_CSP =
  "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

export const requestContext: MiddlewareHandler<AppEnv> = async (c, next) => {
  const requestId = crypto.randomUUID();
  const startedAt = performance.now();
  const method = c.req.method;
  const path = new URL(c.req.url).pathname;
  c.set("requestId", requestId);
  c.set("user", null);
  c.header("X-Request-Id", requestId);

  await next();

  c.res.headers.set("X-Request-Id", requestId);
  c.res.headers.set("Cache-Control", "no-store");
  c.res.headers.set("X-Content-Type-Options", "nosniff");
  c.res.headers.set("X-Frame-Options", "DENY");
  c.res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  c.res.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  c.res.headers.set("Content-Security-Policy", API_CSP);

  const durationMs = Math.round((performance.now() - startedAt) * 100) / 100;
  const user = c.get("user");
  logEvent(c.res.status >= 400 ? "warn" : "info", "http_request", {
    requestId,
    method,
    path,
    status: c.res.status,
    durationMs,
    userId: user?.id ?? null,
  });
};

export function errorResponse(
  c: Context<AppEnv>,
  status: ErrorStatus,
  code: string,
  message: string,
  details?: unknown,
): Response {
  const requestId = c.get("requestId") ?? "unknown";
  const payload: ErrorPayload = {
    error: {
      code,
      message,
      requestId,
      ...(details === undefined ? {} : { details }),
    },
  };
  const response = c.json(payload, status);
  response.headers.set("X-Request-Id", requestId);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("Content-Security-Policy", API_CSP);
  return response;
}

export function handleError(error: Error, c: Context<AppEnv>): Response {
  const requestId = c.get("requestId") ?? "unknown";
  const method = c.req.method;
  const path = new URL(c.req.url).pathname;
  const user = c.get("user");

  if (error instanceof AppError) {
    logEvent("warn", "api_error", {
      requestId,
      method,
      path,
      status: error.status,
      code: error.code,
      userId: user?.id ?? null,
    });
    return errorResponse(c, error.status, error.code, error.message, error.details);
  }

  logEvent("error", "unhandled_error", {
    requestId,
    method,
    path,
    status: 500,
    userId: user?.id ?? null,
    errorName: error.name,
    errorMessage: error.message,
  });
  return errorResponse(c, 500, "INTERNAL_ERROR", "服务器内部错误，请稍后重试");
}
